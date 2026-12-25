import {
  BEATS_PER_PHRASE,
  COUNTIN_BEATS,
  STEPS_PER_BEAT,
  STEPS_PER_PHRASE,
  beatDurationSec,
} from './rules';
import breakerLineUrl from './breaker-line.mp3';
import jettyShuffleUrl from './jetty-shuffle.mp3';
import mangoReefUrl from './mango-reef.mp3';
import monsoonUrl from './monsoon-lanterns.mp3';
import { getTrack, midiToFreq } from './tracks';
import type { TrackDefinition, TrackId, TrackStep } from './types';

export interface ScheduledRoundTiming {
  countInStartSec: number;
  phraseStartSec: number;
  beatDur: number;
  startPhraseIndex: number;
}

interface RecordedTrackConfig {
  url: string;
  bpm: number;
  phrases: number;
  hasBakedCue: boolean;
}

const LOOKAHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 25;

const RECORDED_TRACKS: Partial<Record<TrackId, RecordedTrackConfig>> = {
  'monsoon-lanterns': {
    url: monsoonUrl,
    bpm: 90,
    phrases: 8,
    hasBakedCue: true,
  },
  'mango-reef': {
    url: mangoReefUrl,
    bpm: 80,
    phrases: 8,
    hasBakedCue: false,
  },
  'jetty-shuffle': {
    url: jettyShuffleUrl,
    bpm: 98,
    phrases: 8,
    hasBakedCue: false,
  },
  'breaker-line': {
    url: breakerLineUrl,
    bpm: 120,
    phrases: 8,
    hasBakedCue: false,
  },
};

/**
 * Self-contained Web Audio synthesizer and lookahead scheduler.
 * - Lazily initializes AudioContext strictly on user gesture (unlock).
 * - Exposes a single monotonic clock (getNowSec) locked directly to
 *   AudioContext.currentTime whenever running, with a seamless monotonic
 *   fallback only if AudioContext is suspended/unavailable (e.g. ?autostart=1
 *   before gesture or audio-less sandbox), so audio, visuals, and tap scoring
 *   never diverge and never freeze.
 */
export class BeatHiveAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private recordedBuffers = new Map<TrackId, AudioBuffer>();
  private recordedDecodeStarted = new Set<TrackId>();
  private recordedSource: AudioBufferSourceNode | null = null;
  private recordedSourceTrackId: TrackId | null = null;

  private muted = false;
  private track: TrackDefinition = getTrack('driftwood-lullaby');
  private bpm = 70;

  // Single monotonic clock: locked directly to AudioContext.currentTime once running,
  // falling back seamlessly to performance.now() only while suspended/uncreated.
  private initialized = false;
  private lastNowSec = 0;
  private wallOffset = 0;
  private ctxOffset = 0;
  private usingCtx = false;

  // Scheduler state
  private mode: 'stopped' | 'preview' | 'round' = 'stopped';
  private timerId: number | null = null;
  private nextStepIndex = 0;
  private nextStepTimeSec = 0;
  private previewStartSec = 0;
  private roundPhraseOffset = 0;
  private roundTotalSteps = Infinity;
  private countInSteps = 0;
  private activeCountInStep = 0;

  private getWallSec(): number {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  }

  public getNowSec(): number {
    const ctx = this.ctx;
    if (ctx && ctx.state === 'running' && ctx.currentTime > 0) {
      if (!this.usingCtx) {
        this.ctxOffset = this.lastNowSec - ctx.currentTime;
        this.usingCtx = true;
      }
      const candidate = ctx.currentTime + this.ctxOffset;
      if (candidate > this.lastNowSec) {
        this.lastNowSec = candidate;
      }
      return this.lastNowSec;
    }

    const wallSec = this.getWallSec();
    if (!this.initialized || this.usingCtx) {
      this.initialized = true;
      this.usingCtx = false;
      this.wallOffset = this.lastNowSec - wallSec;
    }
    const wallNow = wallSec + this.wallOffset;
    if (wallNow > this.lastNowSec) {
      this.lastNowSec = wallNow;
    }
    return this.lastNowSec;
  }

  public isAudioReady(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public getClockSource(): 'webaudio' | 'fallback' {
    return this.usingCtx ? 'webaudio' : 'fallback';
  }

  /**
   * Call strictly inside a direct user gesture (Play, Preview, Resume, or cell tap).
   */
  public unlock(): boolean {
    try {
      if (typeof window === 'undefined') return false;
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return false;

      if (!this.ctx) {
        this.ctx = new AudioCtor();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.78;

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.92;

        this.sfxGain.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.createNoiseBuffer();
        this.rebuildMusicBus(compressor);
        this.ctxOffset = this.getNowSec() - this.ctx.currentTime;
        this.usingCtx = false;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private compressorNode: DynamicsCompressorNode | null = null;

  private rebuildMusicBus(existingCompressor?: DynamicsCompressorNode): void {
    if (!this.ctx || !this.masterGain) return;
    if (existingCompressor) {
      this.compressorNode = existingCompressor;
    }
    if (!this.compressorNode) return;

    // Fade out & disconnect any prior music bus so queued lookahead notes vanish immediately
    if (this.musicBus) {
      const oldBus = this.musicBus;
      const now = this.ctx.currentTime;
      try {
        oldBus.gain.cancelScheduledValues(now);
        oldBus.gain.setValueAtTime(oldBus.gain.value, now);
        oldBus.gain.linearRampToValueAtTime(0.0001, now + 0.03);
      } catch {
        // ignore
      }
      window.setTimeout(() => {
        try {
          oldBus.disconnect();
        } catch {
          // ignore
        }
      }, 60);
    }

    const bus = this.ctx.createGain();
    bus.gain.value = 0.72;
    bus.connect(this.compressorNode);

    // Subtle tempo-synced delay send for warmth
    const delay = this.ctx.createDelay(1.2);
    const fb = this.ctx.createGain();
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;

    const wet = this.ctx.createGain();
    wet.gain.value = 0.18;

    delay.delayTime.value = Math.max(
      0.08,
      Math.min(0.85, beatDurationSec(this.bpm) * this.track.voice.delayTimeBeats)
    );
    fb.gain.value = this.track.voice.delayFeedback;

    delay.connect(delayFilter);
    delayFilter.connect(fb);
    fb.connect(delay);
    delayFilter.connect(wet);
    wet.connect(bus);

    this.musicBus = bus;
    this.delayNode = delay;
    this.delayFeedback = fb;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, now, 0.015);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setTrackAndBpm(trackId: TrackId, bpm: number): void {
    this.track = getTrack(trackId);
    this.bpm = bpm;
    this.prepareRecording();
    if (this.ctx && this.delayNode && this.delayFeedback) {
      const now = this.ctx.currentTime;
      this.delayNode.delayTime.setTargetAtTime(
        Math.max(0.08, Math.min(0.85, beatDurationSec(bpm) * this.track.voice.delayTimeBeats)),
        now,
        0.04
      );
      this.delayFeedback.gain.setTargetAtTime(this.track.voice.delayFeedback, now, 0.04);
    }
  }

  private getRecordedConfig(trackId: TrackId = this.track.id): RecordedTrackConfig | undefined {
    return RECORDED_TRACKS[trackId];
  }

  private prepareRecording(): void {
    const trackId = this.track.id;
    const cfg = this.getRecordedConfig(trackId);
    if (!this.ctx || !cfg || this.recordedDecodeStarted.has(trackId)) return;
    this.recordedDecodeStarted.add(trackId);
    const phraseSec = BEATS_PER_PHRASE * beatDurationSec(cfg.bpm);
    const loopSec = cfg.phrases * phraseSec;
    try {
      const bytes = Uint8Array.from(atob(cfg.url.slice(cfg.url.indexOf(',') + 1)), (c) =>
        c.charCodeAt(0)
      );
      void this.ctx
        .decodeAudioData(bytes.buffer)
        .then((buffer) => {
          if (Math.abs(buffer.duration - loopSec) < 0.085) {
            this.recordedBuffers.set(trackId, buffer);
          }
        })
        .catch(() => {
          /* The sequenced fallback keeps the round playable. */
        });
    } catch {
      /* The sequenced fallback keeps the round playable. */
    }
  }

  private scheduleRecording(time: number): void {
    const trackId = this.track.id;
    const cfg = this.getRecordedConfig(trackId);
    const buffer = this.recordedBuffers.get(trackId);
    if (!this.ctx || !this.musicBus || !cfg || !buffer || this.recordedSource) return;

    const phraseSec = BEATS_PER_PHRASE * beatDurationSec(cfg.bpm);
    const loopSec = cfg.phrases * phraseSec;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = Math.min(buffer.duration, loopSec);
    source.playbackRate.value = this.bpm / cfg.bpm;
    source.connect(this.musicBus);
    const phrase = this.roundPhraseOffset + Math.floor(this.nextStepIndex / STEPS_PER_PHRASE);
    const offset = (phrase % cfg.phrases) * phraseSec;
    source.start(time, offset);
    if (this.mode === 'round') {
      const remainingSteps = this.roundTotalSteps - this.nextStepIndex;
      source.stop(time + (remainingSteps * beatDurationSec(this.bpm)) / STEPS_PER_BEAT);
    }
    this.recordedSource = source;
    this.recordedSourceTrackId = trackId;
  }

  public isPlayingRecordedTrack(): boolean {
    return this.recordedSource !== null && this.recordedSourceTrackId === this.track.id;
  }

  public getMode(): 'stopped' | 'preview' | 'round' {
    return this.mode;
  }

  public getPreviewBeatPhase(): number {
    if (this.mode !== 'preview') return 0;
    const elapsed = Math.max(0, this.getNowSec() - this.previewStartSec);
    return (elapsed / beatDurationSec(this.bpm)) % BEATS_PER_PHRASE;
  }

  public startPreview(trackId: TrackId, bpm: number): void {
    this.stop();
    this.unlock();
    this.setTrackAndBpm(trackId, bpm);
    this.rebuildMusicBus();

    const now = this.getNowSec();
    this.mode = 'preview';
    this.previewStartSec = now + 0.05;
    this.nextStepTimeSec = this.previewStartSec;
    this.nextStepIndex = 0;
    this.countInSteps = 0;
    this.activeCountInStep = 0;
    this.roundPhraseOffset = 0;
    this.roundTotalSteps = Infinity;

    this.startSchedulerLoop();
  }

  /**
   * Starts a round (or resumes at startPhraseIndex) preceded by a 4-beat audible count-in.
   */
  public startRound(params: {
    trackId: TrackId;
    bpm: number;
    totalPhrases: number;
    startPhraseIndex?: number;
    unlockAudio?: boolean;
    skipCountIn?: boolean;
  }): ScheduledRoundTiming {
    this.stop();
    if (params.unlockAudio !== false) {
      this.unlock();
    }
    this.setTrackAndBpm(params.trackId, params.bpm);
    this.rebuildMusicBus();

    const now = this.getNowSec();
    const beatDur = beatDurationSec(params.bpm);
    const countInStartSec = now + 0.06;
    const countInBeats = params.skipCountIn ? 0 : COUNTIN_BEATS;
    const phraseStartSec = countInStartSec + countInBeats * beatDur;
    const startPhraseIndex = params.startPhraseIndex ?? 0;

    this.mode = 'round';
    this.countInSteps = countInBeats * STEPS_PER_BEAT;
    this.activeCountInStep = 0;
    this.nextStepIndex = 0;
    this.nextStepTimeSec = countInStartSec;
    this.roundPhraseOffset = startPhraseIndex;
    this.roundTotalSteps = Math.max(0, (params.totalPhrases - startPhraseIndex) * STEPS_PER_PHRASE);

    this.startSchedulerLoop();

    return {
      countInStartSec,
      phraseStartSec,
      beatDur,
      startPhraseIndex,
    };
  }

  public stop(): void {
    this.mode = 'stopped';
    if (this.recordedSource) {
      // Stop after a short release, matching the replaced music bus's fade.
      try {
        this.recordedSource.stop((this.ctx?.currentTime ?? 0) + 0.03);
      } catch {
        /* Already stopped. */
      }
      this.recordedSource = null;
      this.recordedSourceTrackId = null;
    }
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.rebuildMusicBus();
  }

  public suspend(): void {
    this.stop();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  private startSchedulerLoop(): void {
    if (typeof window === 'undefined') return;
    if (this.timerId !== null) window.clearInterval(this.timerId);
    this.schedule();
    this.timerId = window.setInterval(() => this.schedule(), SCHEDULER_INTERVAL_MS);
  }

  private toAudioTime(engineSec: number): number | null {
    if (!this.ctx || this.ctx.state !== 'running') return null;
    const nowEngine = this.getNowSec();
    const delta = engineSec - nowEngine;
    if (delta < -0.04) return null;
    return this.ctx.currentTime + Math.max(0, delta);
  }

  private schedule(): void {
    if (this.mode === 'stopped') return;
    const now = this.getNowSec();
    const stepDur = beatDurationSec(this.bpm) / STEPS_PER_BEAT;

    let guard = 0;
    while (this.nextStepTimeSec < now + LOOKAHEAD_SEC && guard < 32) {
      guard++;
      const audioTime = this.toAudioTime(this.nextStepTimeSec);

      if (this.mode === 'round' && this.activeCountInStep < this.countInSteps) {
        if (this.activeCountInStep % STEPS_PER_BEAT === 0 && audioTime !== null) {
          const beatIdx = this.activeCountInStep / STEPS_PER_BEAT;
          this.playCountInTick(audioTime, beatIdx);
        }
        this.activeCountInStep++;
        this.nextStepTimeSec += stepDur;
        continue;
      }

      if (this.mode === 'round' && this.nextStepIndex >= this.roundTotalSteps) {
        // Done scheduling round steps
        if (this.timerId !== null) {
          window.clearInterval(this.timerId);
          this.timerId = null;
        }
        return;
      }

      const stepInPhrase = this.nextStepIndex % STEPS_PER_PHRASE;
      const phraseIndex =
        (this.roundPhraseOffset + Math.floor(this.nextStepIndex / STEPS_PER_PHRASE)) %
        this.track.phrases.length;
      const step = this.track.phrases[phraseIndex][stepInPhrase];

      // Subtle swing on odd 16th notes
      const swingOffset = stepInPhrase % 2 === 1 ? stepDur * this.track.swing : 0;
      if (audioTime !== null) {
        const recCfg = this.getRecordedConfig(this.track.id);
        if (stepInPhrase === 0 && recCfg) {
          this.scheduleRecording(audioTime);
        }
        if (this.recordedSource) {
          // Recorded loops without baked cues still trigger the game's existing answer-beat cue.
          if (recCfg && !recCfg.hasBakedCue && step.cue) {
            this.playAnswerBeatCue(audioTime + swingOffset, step.cue);
          }
        } else {
          this.playTrackStep(step, audioTime + swingOffset, stepDur, stepInPhrase);
        }
      }

      this.nextStepIndex++;
      this.nextStepTimeSec += stepDur;
    }
  }

  private playCountInTick(time: number, beatIdx: number): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const isFirst = beatIdx === 0;
    const freq = isFirst ? 660 : beatIdx === 3 ? 990 : 820;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.06);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(isFirst ? 0.24 : 0.3, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.1);
  }

  private playTrackStep(
    step: TrackStep,
    time: number,
    stepDur: number,
    stepInPhrase: number
  ): void {
    if (step.kick) this.playKick(time, step.kick, stepInPhrase === 0);
    if (step.clap) this.playClap(time, step.clap);
    if (step.hat) this.playHat(time, step.hat);
    if (step.cue) this.playAnswerBeatCue(time, step.cue);
    if (step.chord) this.playPadChord(time, step.chord, stepDur * STEPS_PER_PHRASE * 0.94);
    if (step.bass !== undefined) {
      this.playBass(time, midiToFreq(step.bass), stepDur * (step.bassDur ?? 1.5));
    }
    if (step.melody !== undefined) {
      this.playLead(time, midiToFreq(step.melody), stepDur * (step.melodyDur ?? 1.4));
    }
  }

  private playKick(time: number, vel: number, isDownbeat: boolean): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const isSoft = this.track.level === 'beginner';
    const isPunchy = this.track.level === 'challenge';

    osc.type = 'sine';
    const startFreq = isPunchy ? 175 : isSoft ? 128 : 152;
    const endFreq = isDownbeat ? 42 : 48;
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.11);

    const amp = vel * (isPunchy ? 0.62 : isSoft ? 0.48 : 0.56);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (isSoft ? 0.22 : 0.18));

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private playClap(time: number, vel: number): void {
    if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
    const isSoft = this.track.level === 'beginner';

    // Dual-burst clap for natural snap
    const offsets = [0, 0.011];
    offsets.forEach((off, idx) => {
      if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = isSoft ? 1250 : 1650;
      filter.Q.value = isSoft ? 0.9 : 1.3;

      const gain = this.ctx.createGain();
      const peak = vel * (idx === 0 ? 0.2 : 0.34) * (isSoft ? 0.78 : 1);
      gain.gain.setValueAtTime(0.0001, time + off);
      gain.gain.linearRampToValueAtTime(peak, time + off + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + off + (idx === 0 ? 0.03 : 0.11));

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      src.start(time + off);
      src.stop(time + off + 0.13);
    });
  }

  private playHat(time: number, vel: number): void {
    if (!this.ctx || !this.musicBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = this.track.level === 'beginner' ? 6200 : 7600;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vel * 0.11, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.05);
  }

  /**
   * Equally bright, identical acoustic beacon on Beats 4 and 5 so the player
   * hears both answer windows with total fairness and zero bias.
   */
  private playAnswerBeatCue(time: number, vel: number): void {
    if (!this.ctx || !this.musicBus) return;
    const rootMidi = this.track.scaleMidi[0] + 12;
    const freq = midiToFreq(rootMidi);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, time + 0.06);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vel * 0.13, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  private playBass(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = this.track.voice.bassWave;
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.track.voice.bassFilterHz * 1.8, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, this.track.voice.bassFilterHz * 0.55),
      time + Math.min(dur, 0.22)
    );
    filter.Q.value = this.track.level === 'beginner' ? 0.6 : 2.2;

    const gain = this.ctx.createGain();
    const peak =
      this.track.voice.bassWave === 'sine'
        ? 0.34
        : this.track.voice.bassWave === 'triangle'
          ? 0.27
          : 0.2;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.08, dur));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + Math.max(0.1, dur + 0.02));
  }

  private playLead(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = this.track.voice.leadWave;
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.track.voice.leadFilterHz * 1.45, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(500, this.track.voice.leadFilterHz * 0.45),
      time + Math.min(dur, 0.24)
    );

    const gain = this.ctx.createGain();
    const peak =
      this.track.voice.leadWave === 'sine'
        ? 0.18
        : this.track.voice.leadWave === 'triangle'
          ? 0.15
          : 0.085;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.1, dur));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    if (this.delayNode) {
      gain.connect(this.delayNode);
    }

    osc.start(time);
    osc.stop(time + Math.max(0.12, dur + 0.03));
  }

  private playPadChord(time: number, chordMidi: number[], dur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.track.level === 'challenge' ? 1300 : 1050;

    const env = this.ctx.createGain();
    const peak = this.track.voice.padGain;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.09);
    env.gain.setValueAtTime(peak * 0.85, time + Math.max(0.2, dur - 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(env);
    env.connect(this.musicBus);

    for (const midi of chordMidi) {
      const osc = this.ctx.createOscillator();
      osc.type = this.track.voice.padWave;
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  /**
   * Bright melodic note added in the active track's key on a correct tap,
   * never interrupting or ducking the backing track.
   */
  public playCorrectNote(streak: number): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const noteMidi = scale[(Math.max(0, streak - 1)) % scale.length];
    const freq = midiToFreq(noteMidi);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const bell = this.ctx.createOscillator();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(freq * 2, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    const bellGain = this.ctx.createGain();
    bellGain.gain.setValueAtTime(0.0001, now);
    bellGain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    bell.connect(bellGain);
    gain.connect(this.sfxGain);
    bellGain.connect(this.sfxGain);
    if (this.delayNode) gain.connect(this.delayNode);

    osc.start(now);
    bell.start(now);
    osc.stop(now + 0.36);
    bell.stop(now + 0.24);

    // Subtle sparkle fifth on streak >= 3, plus shimmering upper harmonics at higher combos
    const playSparkle = (midi: number, delaySec: number, peakGain: number, durSec: number) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + delaySec;
      const sOsc = this.ctx.createOscillator();
      sOsc.type = 'sine';
      sOsc.frequency.setValueAtTime(midiToFreq(midi), t);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.0001, t);
      sGain.gain.linearRampToValueAtTime(peakGain, t + 0.007);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
      sOsc.connect(sGain);
      sGain.connect(this.sfxGain);
      if (this.delayNode) sGain.connect(this.delayNode);
      sOsc.start(t);
      sOsc.stop(t + durSec + 0.02);
    };

    if (streak >= 2) {
      playSparkle(scale[(streak + 1) % scale.length], 0.052, streak >= 4 ? 0.14 : 0.1, 0.28);
    }
    if (streak >= 4) {
      playSparkle(scale[(streak + 3) % scale.length] + 12, 0.104, 0.085, 0.3);
    }
    if (streak >= 7) {
      playSparkle(scale[streak % scale.length] + 12, 0.156, 0.075, 0.34);
    }
  }

  /**
   * Gentle, non-harsh descending soft bonk on a wrong tap. Backing track continues.
   */
  public playWrongNote(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /**
   * Subtle muted tactile tick when tapping a cell before beat 4 (no penalty).
   */
  public playEarlyTick(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.04);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Playful soft chime when tapping cells on the live start-screen hive (only if unlocked).
   */
  public playIdleTap(cellIndex: number): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const midi = scale[cellIndex % scale.length];
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /**
   * Soft ascending marimba/chime pluck when linking tile 1, 2, or 3 in Cross Link mode.
   */
  public playCrossStep(stepIndex: number): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const offsets = [0, 2, 4];
    const midi = scale[offsets[Math.max(0, Math.min(2, stepIndex))] % scale.length];
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /**
   * Distinct rolled 3-note crystalline chord arpeggio when completing a cross-number line,
   * with an octave shimmer when crossing an existing line and a cascade on board clear.
   */
  public playCrossComplete(streak: number, isCrossing: boolean, isBoardClear: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const rootIdx = Math.max(0, streak - 1) % scale.length;
    const notes = [
      scale[rootIdx],
      scale[(rootIdx + 2) % scale.length],
      scale[(rootIdx + 4) % scale.length] + 12,
    ];
    if (isCrossing) {
      notes.push(scale[(rootIdx + 1) % scale.length] + 12);
    }
    if (isBoardClear) {
      notes.push(scale[0] + 24);
    }

    notes.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.058;
      const freq = midiToFreq(midi);
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const overtone = this.ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 1.5, t);

      const dur = idx === notes.length - 1 ? 0.48 : 0.3;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(idx >= 3 ? 0.16 : 0.22, t + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const ovGain = this.ctx.createGain();
      ovGain.gain.setValueAtTime(0.0001, t);
      ovGain.gain.linearRampToValueAtTime(0.06, t + 0.005);
      ovGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain);
      overtone.connect(ovGain);
      gain.connect(this.sfxGain);
      ovGain.connect(this.sfxGain);
      if (this.delayNode) gain.connect(this.delayNode);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + dur + 0.02);
      overtone.stop(t + 0.18);
    });
  }

  /**
   * Neutral tiny double-tap tick when tracing an already-found equation (no penalty).
   */
  public playCrossDuplicate(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [0, 0.065].forEach((off, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + off;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 420 : 390, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  /**
   * Crisp kinetic prism hit for Pulse Count mode: scales harmonic sheen & sub-punch
   * with beat accuracy tier ('perfect' | 'great' | 'good') and ascending streak.
   */
  public playSequenceHit(
    stepInWave: number,
    streak: number,
    tier: 'perfect' | 'great' | 'good'
  ): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const octaveBump = stepInWave >= 5 ? 12 : 0;
    const noteMidi = scale[stepInWave % scale.length] + octaveBump;
    const freq = midiToFreq(noteMidi);

    // Primary glassy pluck
    const osc = this.ctx.createOscillator();
    osc.type = tier === 'perfect' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (tier === 'perfect') {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.006, now + 0.08);
    }

    const gain = this.ctx.createGain();
    const peak = tier === 'perfect' ? 0.3 : tier === 'great' ? 0.24 : 0.16;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (tier === 'perfect' ? 0.36 : 0.26));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    if (this.delayNode && tier !== 'good') gain.connect(this.delayNode);
    osc.start(now);
    osc.stop(now + 0.38);

    // Tactile crystalline transient + harmonic chime for Great / Perfect
    if (tier === 'perfect' || tier === 'great') {
      const bell = this.ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * (tier === 'perfect' ? 2 : 1.5), now);
      const bGain = this.ctx.createGain();
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(tier === 'perfect' ? 0.14 : 0.08, now + 0.003);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      bell.connect(bGain);
      bGain.connect(this.sfxGain);
      bell.start(now);
      bell.stop(now + 0.24);
    }

    if (tier === 'perfect') {
      // Subtle warm sub-click that locks into the beat groove
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.0001, now);
      sGain.gain.linearRampToValueAtTime(0.22, now + 0.003);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      sub.connect(sGain);
      sGain.connect(this.sfxGain);
      sub.start(now);
      sub.stop(now + 0.095);

      if (streak >= 4) {
        const spark = this.ctx.createOscillator();
        spark.type = 'sine';
        spark.frequency.setValueAtTime(midiToFreq(scale[(stepInWave + 2) % scale.length] + 12), now + 0.048);
        const spGain = this.ctx.createGain();
        spGain.gain.setValueAtTime(0.0001, now + 0.048);
        spGain.gain.linearRampToValueAtTime(0.11, now + 0.054);
        spGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
        spark.connect(spGain);
        spGain.connect(this.sfxGain);
        if (this.delayNode) spGain.connect(this.delayNode);
        spark.start(now + 0.048);
        spark.stop(now + 0.36);
      }
    }
  }

  /**
   * Euphoric shimmering rising cascade when all 7 numbers in a Pulse Count wave are cleared.
   */
  public playSequenceWaveClear(waveNumber: number): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const shift = Math.min(2, (waveNumber - 1) % 3);
    const notes = [
      scale[shift % scale.length],
      scale[(shift + 1) % scale.length],
      scale[(shift + 2) % scale.length],
      scale[(shift + 3) % scale.length] + 12,
      scale[shift % scale.length] + 24,
    ];
    notes.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.046;
      const osc = this.ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);

      const dur = idx === notes.length - 1 ? 0.56 : 0.28;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx === notes.length - 1 ? 0.18 : 0.16, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(this.sfxGain);
      if (this.delayNode) g.connect(this.delayNode);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }

  /**
   * Tactile step chime for Order Trail: rises smoothly up the scale in ascending mode
   * and descends gracefully down the scale in descending mode.
   */
  public playTrailStep(stepIndex: number, totalSteps: number, order: 'asc' | 'desc'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const span = Math.max(1, totalSteps - 1);
    const t = Math.max(0, Math.min(1, stepIndex / span));
    const idx = Math.round((order === 'asc' ? t : 1 - t) * (scale.length - 1));
    const octave = order === 'asc' ? (t > 0.72 ? 12 : 0) : t < 0.28 ? 12 : 0;
    const freq = midiToFreq(scale[idx] + octave);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    if (this.delayNode) gain.connect(this.delayNode);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  /**
   * Celebratory chord cascade when a full Order Trail hive is traced from start to finish.
   */
  public playTrailClear(boardsCleared: number, order: 'asc' | 'desc'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = this.track.scaleMidi;
    const shift = Math.min(2, Math.max(0, boardsCleared - 1) % 3);
    const baseNotes = [
      scale[shift % scale.length],
      scale[(shift + 2) % scale.length],
      scale[(shift + 4) % scale.length],
      scale[shift % scale.length] + 12,
      scale[(shift + 2) % scale.length] + 12,
    ];
    const notes = order === 'desc' ? baseNotes.reverse() : baseNotes;
    notes.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.048;
      const osc = this.ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);

      const dur = idx === notes.length - 1 ? 0.54 : 0.28;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx === notes.length - 1 ? 0.19 : 0.16, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(this.sfxGain);
      if (this.delayNode) g.connect(this.delayNode);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }

  public playFanfare(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + 0.04;
    const notes = this.track.fanfareMidi;
    notes.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        t + (idx === notes.length - 1 ? 0.65 : 0.28)
      );

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }
}
