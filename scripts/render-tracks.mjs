/**
 * Deterministic studio-grade stereo synthesizer for Tide Chime's three
 * five-beat (3+2) produced instrumental tracks:
 *   - Mango Reef    (Easy / beginner, A Major, 80 BPM, 8 phrases = 30.000s)
 *   - Jetty Shuffle (Mid / standard, F Minor, 98 BPM, 8 phrases = 24.4898s)
 *   - Breaker Line  (Hard / challenge, B Minor, 120 BPM, 8 phrases = 20.000s)
 *
 * All compositions are 100% original. Every loop renders with circular
 * wrap-around for reverb, delay, envelopes, and dynamics so the seam from
 * phrase 8 beat 5 into phrase 1 beat 1 is completely click-free and seamless.
 *
 * Beats 1-3 carry the rhythmic groove and melodic hook.
 * Beats 4-5 keep the pulse crisp and supportive while leaving sonic space
 * for the game's existing answer-beat cue bell (no cue baked into the audio).
 *
 * Usage: node scripts/render-tracks.mjs
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'src', 'game');

const SR = 44100;
const BEATS_PER_PHRASE = 5;
const PHRASES = 8;

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Deterministic PRNG (Mulberry32) so renders are reproducible
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class StereoBus {
  constructor(numSamples) {
    this.n = numSamples;
    this.l = new Float32Array(numSamples);
    this.r = new Float32Array(numSamples);
  }

  addSample(idx, valL, valR) {
    let i = idx % this.n;
    if (i < 0) i += this.n;
    this.l[i] += valL;
    this.r[i] += valR;
  }

  addMonoPan(idx, val, pan = 0) {
    // Equal-power panning (-1 = left, +1 = right)
    const angle = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
    this.addSample(idx, val * Math.cos(angle), val * Math.sin(angle));
  }

  mixFrom(other, gain = 1) {
    for (let i = 0; i < this.n; i++) {
      this.l[i] += other.l[i] * gain;
      this.r[i] += other.r[i] * gain;
    }
  }
}

// Simple state-variable filter (lowpass / bandpass / highpass)
function createSVF(sr) {
  let ic1 = 0;
  let ic2 = 0;
  return {
    reset() {
      ic1 = 0;
      ic2 = 0;
    },
    process(x, cutoffHz, q = 0.707, mode = 'lp') {
      const f = Math.min(cutoffHz, sr * 0.44);
      const g = Math.tan((Math.PI * f) / sr);
      const k = 1 / Math.max(0.25, q);
      const a1 = 1 / (1 + g * (g + k));
      const a2 = g * a1;
      const a3 = g * a2;
      const v3 = x - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      if (mode === 'lp') return v2;
      if (mode === 'bp') return v1;
      return x - k * v1 - v2; // hp
    },
  };
}

function createStereoBiquadLP(sr, cutoffHz, q = 0.707) {
  const f = createSVF(sr);
  const g = createSVF(sr);
  return (bus) => {
    for (let pass = 0; pass < 2; pass++) {
      const write = pass === 1;
      for (let i = 0; i < bus.n; i++) {
        const outL = f.process(bus.l[i], cutoffHz, q, 'lp');
        const outR = g.process(bus.r[i], cutoffHz, q, 'lp');
        if (write) {
          bus.l[i] = outL;
          bus.r[i] = outR;
        }
      }
    }
  };
}

function createStereoHP(bus, cutoffHz) {
  const f = createSVF(SR);
  const g = createSVF(SR);
  const outL = new Float32Array(bus.n);
  const outR = new Float32Array(bus.n);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bus.n; i++) {
      const l = f.process(bus.l[i], cutoffHz, 0.707, 'hp');
      const r = g.process(bus.r[i], cutoffHz, 0.707, 'hp');
      if (pass === 1) {
        outL[i] = l;
        outR[i] = r;
      }
    }
  }
  bus.l = outL;
  bus.r = outR;
}

// Soft circular stereo chorus (for Rhodes / tropical pads / lush chords)
function applyStereoChorus(bus, rateHz = 0.65, depthMs = 4.2, mix = 0.35, baseDelayMs = 11) {
  const srcL = new Float32Array(bus.l);
  const srcR = new Float32Array(bus.r);
  const n = bus.n;
  // Quantize LFO cycles to exact integer number across loop length for seamless wrap!
  const cycles = Math.max(1, Math.round((n / SR) * rateHz));
  const phaseStep = (2 * Math.PI * cycles) / n;

  for (let i = 0; i < n; i++) {
    const lfoL = Math.sin(i * phaseStep);
    const lfoR = Math.sin(i * phaseStep + Math.PI * 0.62);
    const dL = ((baseDelayMs + depthMs * lfoL) / 1000) * SR;
    const dR = ((baseDelayMs + depthMs * lfoR) / 1000) * SR;

    const readL = (i - dL + n * 2) % n;
    const readR = (i - dR + n * 2) % n;
    const iL0 = Math.floor(readL);
    const fL = readL - iL0;
    const iR0 = Math.floor(readR);
    const fR = readR - iR0;

    const wetL = srcL[iL0] * (1 - fL) + srcL[(iL0 + 1) % n] * fL;
    const wetR = srcR[iR0] * (1 - fR) + srcR[(iR0 + 1) % n] * fR;

    bus.l[i] = srcL[i] * (1 - mix * 0.5) + wetL * mix;
    bus.r[i] = srcR[i] * (1 - mix * 0.5) + wetR * mix;
  }
}

// Circular stereo ping-pong delay (zero-seam wrap!)
function renderPingPongDelay(inputBus, delaySecL, delaySecR, feedback, wetLevel, dampHz = 3600) {
  const n = inputBus.n;
  const out = new StereoBus(n);
  const dL = Math.max(1, Math.round(delaySecL * SR));
  const dR = Math.max(1, Math.round(delaySecR * SR));
  const bufL = new Float32Array(n);
  const bufR = new Float32Array(n);
  const lpL = createSVF(SR);
  const lpR = createSVF(SR);

  // Two-pass circular rendering so echoes from the end wrap cleanly onto beat 1!
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const fromL = bufL[(i - dL + n) % n];
      const fromR = bufR[(i - dR + n) % n];
      const fL = lpL.process(inputBus.l[i] + fromR * feedback, dampHz, 0.707, 'lp');
      const fR = lpR.process(inputBus.r[i] + fromL * feedback, dampHz, 0.707, 'lp');
      bufL[i] = fL;
      bufR[i] = fR;
      if (pass === 1) {
        out.l[i] = fromL * wetLevel;
        out.r[i] = fromR * wetLevel;
      }
    }
  }
  return out;
}

// Circular stereo Freeverb-style plate reverb (4 damped combs + 2 allpass per channel)
function renderCircularReverb(inputBus, wetLevel, roomScale = 1.0, dampHz = 4200) {
  const n = inputBus.n;
  const combDelaysL = [1116, 1277, 1422, 1617].map((d) => Math.round(d * roomScale * (SR / 44100)));
  const combDelaysR = [1139, 1300, 1445, 1640].map((d) => Math.round(d * roomScale * (SR / 44100)));
  const combGains = [0.78, 0.76, 0.74, 0.72];
  const allpassDelaysL = [556, 441].map((d) => Math.round(d * (SR / 44100)));
  const allpassDelaysR = [579, 464].map((d) => Math.round(d * (SR / 44100)));

  const tail = Math.min(n, Math.round(SR * 1.4));
  const totalLen = n + tail;

  function processChannel(src, cDelays, aDelays) {
    const out = new Float32Array(n);
    const combs = cDelays.map((d) => ({ buf: new Float32Array(d), idx: 0, lp: 0 }));
    const aps = aDelays.map((d) => ({ buf: new Float32Array(d), idx: 0 }));
    const damp = Math.exp((-2 * Math.PI * dampHz) / SR);

    for (let i = 0; i < totalLen; i++) {
      const x = i < n ? src[i] : 0;
      let acc = 0;
      for (let c = 0; c < combs.length; c++) {
        const cm = combs[c];
        const y = cm.buf[cm.idx];
        cm.lp = y * (1 - damp) + cm.lp * damp;
        cm.buf[cm.idx] = x + cm.lp * combGains[c];
        cm.idx = (cm.idx + 1) % cm.buf.length;
        acc += y;
      }
      let sig = acc * 0.25;
      for (let a = 0; a < aps.length; a++) {
        const ap = aps[a];
        const bufOut = ap.buf[ap.idx];
        const y = -sig + bufOut;
        ap.buf[ap.idx] = sig + bufOut * 0.5;
        ap.idx = (ap.idx + 1) % ap.buf.length;
        sig = y;
      }
      out[i % n] += sig * wetLevel;
    }
    return out;
  }

  const out = new StereoBus(n);
  out.l = processChannel(inputBus.l, combDelaysL, allpassDelaysL);
  out.r = processChannel(inputBus.r, combDelaysR, allpassDelaysR);
  return out;
}

// Sidechain duck envelope generator (seamless across loop!)
function buildSidechainEnv(numSamples, kickTimesSec, attackSec = 0.004, releaseSec = 0.21, depth = 0.45) {
  const env = new Float32Array(numSamples);
  env.fill(1);
  const atkS = Math.max(1, Math.round(attackSec * SR));
  const relS = Math.max(1, Math.round(releaseSec * SR));
  const totalS = atkS + relS;

  for (const tSec of kickTimesSec) {
    const start = Math.round(tSec * SR);
    for (let k = 0; k < totalS; k++) {
      let g;
      if (k < atkS) {
        g = 1 - depth * (k / atkS);
      } else {
        const p = (k - atkS) / relS;
        g = 1 - depth * Math.pow(1 - p, 2.2);
      }
      const idx = (start + k) % numSamples;
      if (g < env[idx]) env[idx] = g;
    }
  }
  return env;
}

function applyGainEnv(bus, env) {
  for (let i = 0; i < bus.n; i++) {
    bus.l[i] *= env[i];
    bus.r[i] *= env[i];
  }
}

// Smooth circular mastering: subtle glue compression + soft saturation + peak normalize
function masterBus(bus, targetPeakDb = -1.2, drive = 1.18) {
  const n = bus.n;
  createStereoHP(bus, 28);

  // Subtle soft bus saturation + DC check
  let sumL = 0;
  let sumR = 0;
  const tanhDrive = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    bus.l[i] = Math.tanh(bus.l[i] * drive) / tanhDrive;
    bus.r[i] = Math.tanh(bus.r[i] * drive) / tanhDrive;
    sumL += bus.l[i];
    sumR += bus.r[i];
  }
  const dcL = sumL / n;
  const dcR = sumR / n;
  for (let i = 0; i < n; i++) {
    bus.l[i] -= dcL;
    bus.r[i] -= dcR;
  }

  // Smooth circular RMS-style glue limiter (2 passes so start matches end!)
  const thresh = 0.68;
  const atk = Math.exp(-1 / (0.004 * SR));
  const rel = Math.exp(-1 / (0.09 * SR));
  let env = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const peak = Math.max(Math.abs(bus.l[i]), Math.abs(bus.r[i]));
      env = peak > env ? atk * env + (1 - atk) * peak : rel * env + (1 - rel) * peak;
      if (pass === 1 && env > thresh) {
        const g = (thresh + (env - thresh) * 0.25) / env;
        bus.l[i] *= g;
        bus.r[i] *= g;
      }
    }
  }

  // Normalize to exact peak target
  let maxPeak = 1e-6;
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(bus.l[i]), Math.abs(bus.r[i]));
    if (p > maxPeak) maxPeak = p;
  }
  const targetLin = Math.pow(10, targetPeakDb / 20);
  const scale = targetLin / maxPeak;
  for (let i = 0; i < n; i++) {
    bus.l[i] = Math.max(-0.99, Math.min(0.99, bus.l[i] * scale));
    bus.r[i] = Math.max(-0.99, Math.min(0.99, bus.r[i] * scale));
  }

  // Ultra-short 2.5ms circular endpoint blend so the sample jump across N-1 -> 0 is inaudible
  const seamLen = Math.round(0.0025 * SR);
  for (let i = 0; i < seamLen; i++) {
    const w = 0.5 * (1 - Math.cos((Math.PI * i) / seamLen));
    const tailIdx = n - seamLen + i;
    const avgL = (bus.l[tailIdx] + bus.l[0]) * 0.5;
    const avgR = (bus.r[tailIdx] + bus.r[0]) * 0.5;
    bus.l[tailIdx] = bus.l[tailIdx] * (1 - w) + avgL * w;
    bus.r[tailIdx] = bus.r[tailIdx] * (1 - w) + avgR * w;
  }
}

// ============================================================================
// INSTRUMENT & PERCUSSION SYNTHESIS PRIMITIVES
// ============================================================================

function addKick(bus, tSec, vel, opts = {}) {
  const {
    startHz = 165,
    endHz = 45,
    pitchDecay = 0.055,
    ampDecay = 0.22,
    clickAmt = 0.22,
    drive = 1.45,
    gain = 0.78,
  } = opts;
  const start = Math.round(tSec * SR);
  const len = Math.round((ampDecay * 2.6 + 0.04) * SR);
  let phase = 0;
  const norm = Math.tanh(drive);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const freq = endHz + (startHz - endHz) * Math.exp(-t / pitchDecay);
    phase += (2 * Math.PI * freq) / SR;
    const body = Math.sin(phase) * Math.exp(-t / ampDecay);
    const click =
      t < 0.008
        ? Math.sin(2 * Math.PI * 1950 * t) * Math.exp(-t / 0.0022) * clickAmt
        : 0;
    const fadeIn = Math.min(1, t / 0.0018);
    const s = (Math.tanh((body + click) * drive) / norm) * fadeIn * vel * gain;
    bus.addSample(start + k, s, s);
  }
}

function addSnareClap(bus, tSec, vel, rng, opts = {}) {
  const {
    toneHz = 215,
    toneAmt = 0.36,
    noiseHp = 1150,
    noiseBp = 2200,
    decay = 0.14,
    clapSpread = 0.011,
    pan = 0,
    gain = 0.56,
  } = opts;
  const start = Math.round(tSec * SR);
  const len = Math.round((decay * 3.1 + 0.05) * SR);
  const svfBp = createSVF(SR);
  const svfHp = createSVF(SR);
  let p = 0;

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const n1 = rng() * 2 - 1;
    // Layered triple burst for organic clap snap
    const b1 = t < 0.02 ? Math.exp(-t / 0.006) : 0;
    const b2 = t >= clapSpread ? Math.exp(-(t - clapSpread) / 0.008) * 0.72 : 0;
    const b3 = t >= clapSpread * 1.9 ? Math.exp(-(t - clapSpread * 1.9) / decay) * 0.92 : 0;
    const env = Math.max(b1 * 0.55, b2 * 0.68, b3);
    const noise =
      svfBp.process(n1, noiseBp, 0.85, 'bp') * 0.75 +
      svfHp.process(n1, noiseHp, 0.7, 'hp') * 0.4;

    // Resonant drum body pitch-drop
    const f = toneHz * (1 + 0.8 * Math.exp(-t / 0.018));
    p += (2 * Math.PI * f) / SR;
    const body = Math.sin(p) * Math.exp(-t / 0.055) * toneAmt;

    const fadeIn = Math.min(1, t / 0.0012);
    const sig = (noise * env + body) * fadeIn * vel * gain;
    bus.addMonoPan(start + k, sig, pan);
  }
}

function addHat(bus, tSec, vel, rng, opts = {}) {
  const { open = false, decay = open ? 0.16 : 0.036, hpHz = 7200, pan = 0, gain = 0.24 } = opts;
  const start = Math.round(tSec * SR);
  const len = Math.round((decay * 3.2 + 0.015) * SR);
  const hp = createSVF(SR);
  const bp = createSVF(SR);
  const metalFreqs = [3420, 4910, 6280, 7790];

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    let metal = 0;
    for (let m = 0; m < metalFreqs.length; m++) {
      metal += Math.sin(2 * Math.PI * metalFreqs[m] * t) > 0 ? 0.2 : -0.2;
    }
    const raw = (rng() * 2 - 1) * 0.72 + metal * 0.28;
    const filtered = hp.process(raw, hpHz, 0.7, 'hp') * 0.8 + bp.process(raw, hpHz * 1.18, 1.4, 'bp') * 0.35;
    const env = Math.min(1, t / 0.0012) * Math.exp(-t / decay);
    bus.addMonoPan(start + k, filtered * env * vel * gain, pan);
  }
}

function addShaker(bus, tSec, vel, rng, pan = 0.25, gain = 0.16, decay = 0.042) {
  const start = Math.round(tSec * SR);
  const len = Math.round((decay * 3.5 + 0.015) * SR);
  const bp = createSVF(SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env = Math.sin(Math.min(1, t / 0.009) * (Math.PI / 2)) * Math.exp(-t / decay);
    const sig = bp.process(rng() * 2 - 1, 5600, 1.5, 'bp') * env * vel * gain;
    bus.addMonoPan(start + k, sig, pan);
  }
}

function addConga(bus, tSec, vel, pitchHz, pan = -0.35, gain = 0.36, decay = 0.13) {
  const start = Math.round(tSec * SR);
  const len = Math.round((decay * 3.2 + 0.02) * SR);
  let p = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const freq = pitchHz * (1 + 0.38 * Math.exp(-t / 0.018));
    p += (2 * Math.PI * freq) / SR;
    const slap = Math.sin(p) + 0.28 * Math.sin(p * 2.02) * Math.exp(-t / 0.045);
    const env = Math.min(1, t / 0.0025) * Math.exp(-t / decay);
    bus.addMonoPan(start + k, slap * env * vel * gain, pan);
  }
}

function addRimshot(bus, tSec, vel, pan = 0.12, gain = 0.32, baseHz = 880) {
  const start = Math.round(tSec * SR);
  const len = Math.round(0.065 * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env = Math.min(1, t / 0.0008) * Math.exp(-t / 0.015);
    const sig =
      (Math.sin(2 * Math.PI * baseHz * t) * 0.72 +
        Math.sin(2 * Math.PI * baseHz * 1.94 * t) * 0.38 +
        Math.sin(2 * Math.PI * baseHz * 3.12 * t) * 0.18) *
      env *
      vel *
      gain;
    bus.addMonoPan(start + k, sig, pan);
  }
}

function addMarimbaPluck(bus, tSec, midi, durSec, vel, pan = 0, gain = 0.28) {
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.22) * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const pitchMod = 1 + 0.009 * Math.exp(-t / 0.012);
    const w = 2 * Math.PI * hz * pitchMod * t;
    const env1 = Math.min(1, t / 0.003) * Math.exp(-t / Math.max(0.08, durSec * 0.62));
    const env2 = Math.min(1, t / 0.002) * Math.exp(-t / 0.048);
    // Fundamental + woody 4x marimba harmonic + soft bright 2x touch
    const sig =
      (Math.sin(w) * env1 +
        0.26 * Math.sin(w * 2) * Math.exp(-t / 0.12) +
        0.2 * Math.sin(w * 3.98) * env2) *
      vel *
      gain;
    bus.addMonoPan(start + k, sig, pan);
  }
}

function addSteelPluck(bus, tSec, midi, durSec, vel, pan = 0.12, gain = 0.21) {
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.18) * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const fm = Math.sin(2 * Math.PI * hz * 2.0 * t) * 0.65 * Math.exp(-t / 0.05);
    const sig =
      (Math.sin(2 * Math.PI * hz * t + fm) * 0.78 +
        0.22 * Math.sin(2 * Math.PI * hz * 3.01 * t) * Math.exp(-t / 0.045)) *
      Math.min(1, t / 0.003) *
      Math.exp(-t / Math.max(0.09, durSec * 0.7)) *
      vel *
      gain;
    bus.addMonoPan(start + k, sig, pan);
  }
}

function addRhodesChord(bus, tSec, midis, durSec, vel, opts = {}) {
  const { warmHz = 2100, gain = 0.13, spread = 0.55, tremoloHz = 0 } = opts;
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.35) * SR);
  const count = midis.length;
  const lpL = createSVF(SR);
  const lpR = createSVF(SR);

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const atk = Math.min(1, t / 0.009);
    const bodyEnv = t < durSec ? Math.exp(-t / (durSec * 1.15)) : Math.exp(-durSec / (durSec * 1.15)) * Math.exp(-(t - durSec) / 0.12);
    const tineEnv = Math.exp(-t / 0.085);
    const trem = tremoloHz > 0 ? 1 - 0.14 * (0.5 + 0.5 * Math.sin(2 * Math.PI * tremoloHz * t)) : 1;
    let sumL = 0;
    let sumR = 0;
    for (let i = 0; i < count; i++) {
      const hz = midiToHz(midis[i]);
      const det = (i - (count - 1) / 2) * 0.0014;
      const wL = 2 * Math.PI * hz * (1 - det) * t;
      const wR = 2 * Math.PI * hz * (1 + det) * t;
      const fm = Math.sin(2 * Math.PI * hz * 14 * t) * 0.12 * tineEnv;
      const pan = count > 1 ? ((i / (count - 1)) * 2 - 1) * spread : 0;
      const ang = ((pan + 1) * Math.PI) / 4;
      const sL = Math.sin(wL + fm) + 0.18 * Math.sin(wL * 2) * tineEnv;
      const sR = Math.sin(wR + fm) + 0.18 * Math.sin(wR * 2) * tineEnv;
      sumL += sL * Math.cos(ang);
      sumR += sR * Math.sin(ang);
    }
    const scale = (atk * bodyEnv * trem * vel * gain) / Math.sqrt(count);
    const outL = lpL.process(sumL * scale, warmHz + 900 * tineEnv, 0.65, 'lp');
    const outR = lpR.process(sumR * scale, warmHz + 900 * tineEnv, 0.65, 'lp');
    bus.addSample(start + k, outL, outR);
  }
}

function addWarmPad(bus, tSec, midis, durSec, vel, opts = {}) {
  const { cutoffHz = 1150, attack = 0.16, release = 0.28, gain = 0.085, detune = 0.004 } = opts;
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + release + 0.06) * SR);
  const lpL = createSVF(SR);
  const lpR = createSVF(SR);
  const count = midis.length;

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env =
      t < attack
        ? t / attack
        : t < durSec
          ? 1
          : Math.max(0, Math.exp(-(t - durSec) / (release * 0.35)));
    let l = 0;
    let r = 0;
    for (let i = 0; i < count; i++) {
      const hz = midiToHz(midis[i]);
      const p1 = (hz * (1 - detune) * t) % 1;
      const p2 = (hz * (1 + detune) * t) % 1;
      const tri1 = 1 - 4 * Math.abs(Math.round(p1 - 0.25) - (p1 - 0.25));
      const saw1 = 2 * p1 - 1;
      const tri2 = 1 - 4 * Math.abs(Math.round(p2 - 0.25) - (p2 - 0.25));
      const saw2 = 2 * p2 - 1;
      l += saw1 * 0.35 + tri1 * 0.65;
      r += saw2 * 0.35 + tri2 * 0.65;
    }
    const sc = (env * vel * gain) / Math.sqrt(count);
    bus.addSample(
      start + k,
      lpL.process(l * sc, cutoffHz, 0.7, 'lp'),
      lpR.process(r * sc, cutoffHz, 0.7, 'lp')
    );
  }
}

function addBouncyBass(bus, tSec, midi, durSec, vel, opts = {}) {
  const { subAmt = 0.72, cutoffStart = 760, cutoffEnd = 190, filterDecay = 0.11, wave = 'saw', gain = 0.42 } = opts;
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.08) * SR);
  const svf = createSVF(SR);

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const sub = Math.sin(2 * Math.PI * hz * t);
    const p = (hz * t) % 1;
    const harm = wave === 'square' ? (p < 0.5 ? 1 : -1) : wave === 'tri' ? 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25)) : 2 * p - 1;
    const cutoff = cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t / filterDecay);
    const bright = svf.process(harm, cutoff, 1.35, 'lp');
    const atk = Math.min(1, t / 0.004);
    const env = t < durSec ? atk * Math.exp(-t / (durSec * 1.35)) : atk * Math.exp(-durSec / (durSec * 1.35)) * Math.exp(-(t - durSec) / 0.025);
    const s = (sub * subAmt + bright * (1 - subAmt * 0.55)) * env * vel * gain;
    bus.addSample(start + k, s, s);
  }
}

function addReeseBass(bus, tSec, midi, durSec, vel, opts = {}) {
  const { cutoffStart = 1250, cutoffEnd = 340, filterDecay = 0.14, gain = 0.36 } = opts;
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.09) * SR);
  const lpL = createSVF(SR);
  const lpR = createSVF(SR);

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const sub = Math.sin(2 * Math.PI * hz * t);
    const det = 0.0075;
    const sL = (2 * ((hz * (1 - det) * t) % 1) - 1 + 2 * ((hz * (1 + det * 0.6) * t) % 1) - 1) * 0.5;
    const sR = (2 * ((hz * (1 + det) * t) % 1) - 1 + 2 * ((hz * (1 - det * 0.6) * t) % 1) - 1) * 0.5;
    const wobble = 1 + 0.16 * Math.sin(2 * Math.PI * 4 * t);
    const cutoff = (cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t / filterDecay)) * wobble;
    const atk = Math.min(1, t / 0.005);
    const env = t < durSec ? atk : atk * Math.exp(-(t - durSec) / 0.03);
    // Keep sub pure mono, stereo detuned mid-growl wide
    const midL = lpL.process(sL, cutoff, 1.4, 'lp');
    const midR = lpR.process(sR, cutoff, 1.4, 'lp');
    bus.addSample(start + k, (sub * 0.68 + midL * 0.42) * env * vel * gain, (sub * 0.68 + midR * 0.42) * env * vel * gain);
  }
}

function addSupersawLead(bus, tSec, midi, durSec, vel, opts = {}) {
  const { cutoffStart = 3800, cutoffEnd = 1400, pan = 0, gain = 0.16, detune = 0.008 } = opts;
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.16) * SR);
  const lpL = createSVF(SR);
  const lpR = createSVF(SR);
  const angle = ((pan + 1) * Math.PI) / 4;

  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const vib = 1 + (t > 0.08 ? 0.003 * Math.sin(2 * Math.PI * 5.6 * t) : 0);
    const f = hz * vib;
    const saw1 = 2 * ((f * (1 - detune) * t) % 1) - 1;
    const saw2 = 2 * ((f * t) % 1) - 1;
    const saw3 = 2 * ((f * (1 + detune) * t) % 1) - 1;
    const l = saw1 * 0.48 + saw2 * 0.34 + saw3 * 0.18;
    const r = saw3 * 0.48 + saw2 * 0.34 + saw1 * 0.18;
    const cut = cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t / 0.09);
    const atk = Math.min(1, t / 0.005);
    const env = t < durSec ? atk * Math.exp(-t / (durSec * 1.4)) : atk * Math.exp(-durSec / (durSec * 1.4)) * Math.exp(-(t - durSec) / 0.06);
    const sigL = lpL.process(l, cut, 1.0, 'lp') * env * vel * gain * Math.cos(angle) * 1.3;
    const sigR = lpR.process(r, cut, 1.0, 'lp') * env * vel * gain * Math.sin(angle) * 1.3;
    bus.addSample(start + k, sigL, sigR);
  }
}

function addUkgPluck(bus, tSec, midi, durSec, vel, pan = 0, gain = 0.2) {
  const hz = midiToHz(midi);
  const start = Math.round(tSec * SR);
  const len = Math.round((durSec + 0.16) * SR);
  const lp = createSVF(SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const p1 = (hz * t) % 1;
    const p2 = (hz * 2.002 * t) % 1;
    const raw = (2 * p1 - 1) * 0.55 + Math.sin(2 * Math.PI * p1) * 0.45 + Math.sin(2 * Math.PI * p2) * 0.22 * Math.exp(-t / 0.07);
    const cut = 520 + 2800 * Math.exp(-t / 0.065);
    const env = Math.min(1, t / 0.003) * Math.exp(-t / Math.max(0.08, durSec * 0.65));
    bus.addMonoPan(start + k, lp.process(raw, cut, 1.15, 'lp') * env * vel * gain, pan);
  }
}

// ============================================================================
// TRACK 1: MANGO REEF — Bright Tropical Pop (A Major, 80 BPM, 8 × 5 beats = 30.0s)
// ============================================================================
function renderMangoReef() {
  const bpm = 80;
  const beatSec = 60 / bpm; // 0.75s
  const stepSec = beatSec / 4; // 0.1875s
  const swing = 0.10;
  const totalSec = PHRASES * BEATS_PER_PHRASE * beatSec; // 30.0s
  const n = Math.round(totalSec * SR);
  const rng = createRng(100101);

  const drums = new StereoBus(n);
  const bass = new StereoBus(n);
  const chords = new StereoBus(n);
  const lead = new StereoBus(n);
  const kickTimes = [];

  const stepTime = (phraseIdx, step) => {
    const base = (phraseIdx * BEATS_PER_PHRASE * 4 + step) * stepSec;
    return base + (step % 2 === 1 ? stepSec * swing : 0);
  };

  // A Major: Amaj9 -> F#m9 -> Dmaj9 -> E9sus4 | Amaj9 -> C#m7 -> Dmaj9 -> E9
  const prog = [
    { chord: [57, 61, 64, 68, 71], bass: [45, 52, 45, 49, 52], melody: [[0, 76, 1.4], [2, 73, 1.2], [4, 76, 1.3], [6, 80, 1.1], [8, 78, 1.9], [10, 76, 1.5]] },
    { chord: [54, 57, 61, 64, 68], bass: [42, 49, 42, 45, 49], melody: [[0, 73, 1.4], [2, 69, 1.2], [4, 73, 1.3], [6, 76, 1.1], [8, 73, 2.0], [10, 71, 1.4]] },
    { chord: [50, 54, 57, 61, 64], bass: [38, 45, 38, 42, 45], melody: [[0, 74, 1.4], [2, 76, 1.2], [4, 81, 1.4], [6, 78, 1.1], [8, 76, 1.9], [10, 73, 1.5]] },
    { chord: [52, 57, 59, 62, 66], bass: [40, 47, 40, 44, 47], melody: [[0, 74, 1.3], [2, 73, 1.2], [4, 71, 1.3], [6, 73, 1.1], [8, 76, 2.0], [10, 73, 1.3]] },
    { chord: [57, 61, 64, 68, 71], bass: [45, 52, 45, 49, 52], melody: [[0, 81, 1.3], [2, 78, 1.1], [4, 76, 1.3], [6, 80, 1.1], [8, 81, 1.8], [10, 76, 1.3]] },
    { chord: [56, 59, 61, 64, 68], bass: [49, 44, 49, 52, 44], melody: [[0, 76, 1.3], [2, 75, 1.1], [4, 76, 1.3], [6, 80, 1.2], [8, 78, 1.8], [10, 75, 1.3]] },
    { chord: [50, 54, 57, 61, 64], bass: [38, 45, 38, 42, 45], melody: [[0, 78, 1.4], [2, 76, 1.1], [4, 74, 1.3], [6, 78, 1.2], [8, 81, 1.9], [10, 78, 1.4]] },
    { chord: [52, 56, 59, 62, 66], bass: [40, 47, 40, 44, 47], melody: [[0, 76, 1.3], [2, 74, 1.1], [4, 73, 1.3], [6, 71, 1.1], [8, 74, 1.7], [10, 71, 1.3]] },
  ];

  for (let p = 0; p < PHRASES; p++) {
    const seg = prog[p];
    const isB = p >= 4;
    const isTurnaround = p === 3 || p === 7;

    // 1. Kicks — warm, round downbeat on Beat 1, crisp bounce, matching Beats 4 & 5
    const kickHits = [
      [0, 1.0, 148],
      [6, 0.36, 128],
      [8, 0.90, 140],
      [12, 0.62, 134],
      [16, 0.62, 134],
    ];
    for (const [st, vel, startHz] of kickHits) {
      const t = stepTime(p, st);
      addKick(drums, t, vel, { startHz, endHz: 46, ampDecay: 0.24, clickAmt: 0.14, drive: 1.25, gain: 0.72 });
      if (vel >= 0.6) kickTimes.push(t);
    }

    // 2. Crisp wooden rimshot + warm hand clap on Beat 2 (plus gentle groove responses)
    addSnareClap(drums, stepTime(p, 4), 0.76, rng, {
      toneHz: 260,
      toneAmt: 0.18,
      noiseHp: 1350,
      noiseBp: 2100,
      decay: 0.10,
      clapSpread: 0.014,
      pan: 0.04,
      gain: 0.42,
    });
    addRimshot(drums, stepTime(p, 4), 0.56, -0.06, 0.28, 920);
    if (p % 2 === 1) {
      addRimshot(drums, stepTime(p, 10), 0.32, 0.22, 0.24, 1040);
    }

    // 3. Stereo tropical congas & bongos (dance through beats 1-3, lighter pocket on 4-5)
    addConga(drums, stepTime(p, 2), 0.62, 340, -0.45, 0.30, 0.12);
    addConga(drums, stepTime(p, 6), 0.48, 260, 0.40, 0.32, 0.14);
    addConga(drums, stepTime(p, 7), isB ? 0.42 : 0.28, 395, -0.35, 0.26, 0.10);
    addConga(drums, stepTime(p, 10), 0.52, 290, 0.38, 0.28, 0.12);
    addConga(drums, stepTime(p, 14), 0.32, 345, -0.38, 0.22, 0.11);
    if (isTurnaround) {
      addConga(drums, stepTime(p, 18), 0.42, 360, -0.42, 0.25, 0.10);
      addConga(drums, stepTime(p, 19), 0.46, 440, 0.32, 0.24, 0.09);
    }

    // 4. Crisp 16th-note shaker & open-hat shimmer
    for (let s = 0; s < 20; s++) {
      const accent = s % 4 === 2 ? 0.85 : s % 4 === 0 ? 0.45 : s % 2 === 1 ? 0.52 : 0.35;
      // Pull slightly back during answer window (beats 4-5) for cue clarity
      const windowScale = s >= 12 ? 0.72 : 1.0;
      addShaker(drums, stepTime(p, s), accent * windowScale, rng, s % 2 === 0 ? 0.28 : -0.22, 0.14, s % 4 === 2 ? 0.055 : 0.038);
    }
    addHat(drums, stepTime(p, 2), 0.34, rng, { open: true, decay: 0.09, hpHz: 6800, pan: -0.2, gain: 0.18 });
    addHat(drums, stepTime(p, 10), 0.30, rng, { open: false, decay: 0.04, hpHz: 7000, pan: 0.22, gain: 0.17 });

    // 5. Warm tropical island pad + upbeat rhythmic island Rhodes stabs
    addWarmPad(chords, stepTime(p, 0), seg.chord.slice(0, 4), beatSec * 4.8, 0.72, {
      cutoffHz: 1120,
      attack: 0.12,
      release: 0.28,
      gain: 0.09,
    });
    addRhodesChord(chords, stepTime(p, 0), seg.chord, beatSec * 1.1, 0.88, { warmHz: 2400, gain: 0.14, spread: 0.55 });
    addRhodesChord(chords, stepTime(p, 6), seg.chord.slice(1), beatSec * 0.7, 0.58, { warmHz: 2600, gain: 0.12, spread: 0.6 });
    addRhodesChord(chords, stepTime(p, 10), seg.chord.slice(0, 4), beatSec * 0.8, 0.50, { warmHz: 2100, gain: 0.11, spread: 0.55 });

    // 6. Springy bouncy bass (full movement on 1-3, clean grounded notes on 4 & 5)
    const bassPattern = [
      [0, seg.bass[0], stepSec * 2.5, 0.96],
      [3, seg.bass[1], stepSec * 1.4, 0.56],
      [6, seg.bass[1], stepSec * 1.4, 0.62],
      [8, seg.bass[2], stepSec * 2.4, 0.90],
      [11, seg.bass[3], stepSec * 1.1, 0.45],
      [12, seg.bass[3], stepSec * 2.8, 0.70],
      [16, seg.bass[4], stepSec * 2.8, 0.70],
    ];
    for (const [st, midi, dur, vel] of bassPattern) {
      addBouncyBass(bass, stepTime(p, st), midi, dur, vel, {
        subAmt: 0.78,
        cutoffStart: 700,
        cutoffEnd: 170,
        filterDecay: 0.12,
        wave: 'tri',
        gain: 0.48,
      });
    }

    // 7. Original marimba + subtle steel-drum tropical pluck hook (beats 1-3 only — beats 4-5 stay open!)
    for (const [st, midi, durSteps] of seg.melody) {
      const t = stepTime(p, st);
      const dur = durSteps * stepSec;
      const pan = st % 4 === 0 ? -0.18 : 0.22;
      addMarimbaPluck(lead, t, midi, dur, 0.95, pan, 0.28);
      if (isB && (st === 0 || st === 4 || st === 8)) {
        addSteelPluck(lead, t, midi + 12, dur * 0.7, 0.34, -pan, 0.16);
      } else {
        addSteelPluck(lead, t, midi, dur * 0.85, 0.38, -pan * 0.5, 0.15);
      }
    }
    // Delicate answer-window landing harmony only on soft low octave beat 4 downbeat? No — keep beats 4-5 strictly open!
  }

  // Studio spatial polish: chorus on chords, ping-pong echo on lead, plate reverb on chords+lead
  applyStereoChorus(chords, 0.55, 3.8, 0.32, 10);
  const scEnv = buildSidechainEnv(n, kickTimes, 0.004, 0.22, 0.34);
  applyGainEnv(chords, scEnv);

  const leadDelay = renderPingPongDelay(lead, beatSec * 0.5, beatSec * 0.75, 0.28, 0.28, 3400);
  const verbSend = new StereoBus(n);
  verbSend.mixFrom(chords, 0.65);
  verbSend.mixFrom(lead, 0.72);
  verbSend.mixFrom(drums, 0.12);
  const verb = renderCircularReverb(verbSend, 0.22, 1.05, 4200);
  applyGainEnv(verb, scEnv);

  const master = new StereoBus(n);
  master.mixFrom(drums, 0.96);
  master.mixFrom(bass, 0.92);
  master.mixFrom(chords, 0.86);
  master.mixFrom(lead, 0.88);
  master.mixFrom(leadDelay, 0.78);
  master.mixFrom(verb, 0.85);
  masterBus(master, -4.5, 1.12);

  return { bus: master, name: 'mango-reef', bpm, totalSec };
}

// ============================================================================
// TRACK 2: JETTY SHUFFLE — Bouncy UK Garage (F Minor, 98 BPM, 8 × 5 beats = 24.49s)
// ============================================================================
function renderJettyShuffle() {
  const bpm = 98;
  const beatSec = 60 / bpm; // ~0.6122s
  const stepSec = beatSec / 4; // ~0.1531s
  const swing = 0.24; // signature UKG two-step skip shuffle!
  const totalSec = PHRASES * BEATS_PER_PHRASE * beatSec;
  const n = Math.round(totalSec * SR);
  const rng = createRng(200202);

  const drums = new StereoBus(n);
  const bass = new StereoBus(n);
  const chords = new StereoBus(n);
  const lead = new StereoBus(n);
  const kickTimes = [];

  const stepTime = (phraseIdx, step) => {
    const base = (phraseIdx * BEATS_PER_PHRASE * 4 + step) * stepSec;
    return base + (step % 2 === 1 ? stepSec * swing : 0);
  };

  // F Minor soulful UKG chords: Fm9 -> Dbmaj9 -> Bbm9 -> C7sus4/C7
  const prog = [
    { chord: [53, 56, 60, 63, 67], bass: [41, 48, 41, 44, 48], melody: [[0, 72, 1.3], [3, 75, 1.0], [6, 77, 1.2], [8, 75, 1.4], [10, 72, 1.2]] },
    { chord: [49, 53, 56, 60, 63], bass: [37, 44, 37, 41, 44], melody: [[0, 72, 1.3], [3, 70, 1.0], [6, 68, 1.2], [8, 72, 1.4], [10, 75, 1.2]] },
    { chord: [46, 49, 53, 56, 60], bass: [34, 41, 34, 37, 41], melody: [[0, 70, 1.3], [3, 72, 1.0], [6, 75, 1.2], [8, 73, 1.4], [10, 70, 1.2]] },
    { chord: [48, 53, 55, 58, 63], bass: [36, 43, 36, 41, 43], melody: [[0, 70, 1.2], [3, 68, 1.0], [6, 70, 1.2], [8, 72, 1.4], [10, 67, 1.2]] },
    { chord: [53, 56, 60, 63, 67], bass: [41, 48, 41, 44, 48], melody: [[0, 77, 1.2], [3, 75, 1.0], [6, 72, 1.2], [8, 75, 1.3], [10, 79, 1.2]] },
    { chord: [51, 55, 58, 62, 65], bass: [39, 46, 39, 43, 46], melody: [[0, 75, 1.2], [3, 74, 1.0], [6, 75, 1.2], [8, 77, 1.3], [10, 74, 1.2]] },
    { chord: [49, 53, 56, 60, 63], bass: [37, 44, 37, 41, 44], melody: [[0, 72, 1.2], [3, 75, 1.0], [6, 77, 1.2], [8, 75, 1.3], [10, 72, 1.2]] },
    { chord: [48, 52, 55, 58, 63], bass: [36, 43, 36, 39, 43], melody: [[0, 70, 1.2], [3, 72, 1.0], [6, 75, 1.2], [8, 73, 1.3], [10, 70, 1.2]] },
  ];

  for (let p = 0; p < PHRASES; p++) {
    const seg = prog[p];
    const isB = p >= 4;
    const isTurnaround = p === 3 || p === 7;

    // 1. Tight UKG two-step kick (bold Beat 1, skippy ghost kick, firm Beat 3, matching Beats 4 & 5)
    const kickHits = [
      [0, 1.0, 162],
      [7, 0.38, 138], // classic UKG skip right before beat 3!
      [8, 0.94, 152],
      [12, 0.68, 146],
      [16, 0.68, 146],
    ];
    for (const [st, vel, startHz] of kickHits) {
      const t = stepTime(p, st);
      addKick(drums, t, vel, { startHz, endHz: 48, pitchDecay: 0.045, ampDecay: 0.17, clickAmt: 0.25, drive: 1.48, gain: 0.78 });
      if (vel >= 0.65) kickTimes.push(t);
    }

    // 2. Crisp UKG snare/clap on Beat 2 + swung ghost snares
    addSnareClap(drums, stepTime(p, 4), 0.92, rng, {
      toneHz: 245,
      toneAmt: 0.28,
      noiseHp: 1500,
      noiseBp: 2650,
      decay: 0.125,
      clapSpread: 0.009,
      pan: 0.02,
      gain: 0.56,
    });
    // Classic UKG ghost skips
    addSnareClap(drums, stepTime(p, 7), 0.22, rng, { toneHz: 290, toneAmt: 0.16, noiseHp: 1800, noiseBp: 3100, decay: 0.06, clapSpread: 0.005, pan: -0.18, gain: 0.35 });
    addRimshot(drums, stepTime(p, 11), 0.38, 0.22, 0.28, 980);
    addRimshot(drums, stepTime(p, 14), 0.24, -0.2, 0.22, 920);
    if (isTurnaround) {
      addSnareClap(drums, stepTime(p, 19), 0.44, rng, { toneHz: 260, toneAmt: 0.22, noiseHp: 1700, noiseBp: 2900, decay: 0.08, clapSpread: 0.007, pan: 0.12, gain: 0.44 });
    }

    // 3. Signature shuffled UKG hi-hat pattern (swung 16ths + bright off-beat open hats)
    const closedPattern = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    for (const s of closedPattern) {
      const accent = s % 4 === 2 ? 0.95 : s % 4 === 3 ? 0.52 : s % 4 === 0 ? 0.38 : 0.30;
      const winScale = s >= 12 ? 0.72 : 1.0;
      const pan = s % 2 === 0 ? 0.22 : -0.24;
      addHat(drums, stepTime(p, s), accent * winScale, rng, {
        open: false,
        decay: s % 4 === 2 ? 0.048 : 0.026,
        hpHz: 7900,
        pan,
        gain: 0.24,
      });
    }
    addHat(drums, stepTime(p, 2), 0.54, rng, { open: true, decay: 0.105, hpHz: 7200, pan: -0.22, gain: 0.20 });
    addHat(drums, stepTime(p, 10), 0.48, rng, { open: true, decay: 0.095, hpHz: 7400, pan: 0.24, gain: 0.18 });

    // 4. Warm 90s Rhodes electric piano stabs & airy minor-9th pad
    addWarmPad(chords, stepTime(p, 0), seg.chord.slice(0, 4), beatSec * 4.85, 0.74, {
      cutoffHz: 980,
      attack: 0.08,
      release: 0.22,
      gain: 0.095,
    });
    // Syncopated UKG chord stab rhythm
    addRhodesChord(chords, stepTime(p, 0), seg.chord, beatSec * 0.65, 0.96, { warmHz: 2100, gain: 0.16, spread: 0.65, tremoloHz: 3.2 });
    addRhodesChord(chords, stepTime(p, 3), seg.chord.slice(1), beatSec * 0.52, 0.78, { warmHz: 2350, gain: 0.14, spread: 0.7 });
    addRhodesChord(chords, stepTime(p, 6), seg.chord, beatSec * 0.62, 0.72, { warmHz: 2000, gain: 0.14, spread: 0.65 });
    addRhodesChord(chords, stepTime(p, 10), seg.chord.slice(0, 4), beatSec * 0.55, isB ? 0.68 : 0.54, { warmHz: 1850, gain: 0.12, spread: 0.6 });

    // 5. Elastic bouncy UKG organ-sub bassline
    const bassPattern = [
      [0, seg.bass[0], stepSec * 2.1, 1.0],
      [3, seg.bass[1], stepSec * 1.4, 0.72],
      [6, seg.bass[0] + 12, stepSec * 1.1, 0.48],
      [8, seg.bass[2], stepSec * 2.1, 0.94],
      [11, seg.bass[3], stepSec * 1.1, 0.58],
      [12, seg.bass[3], stepSec * 2.4, 0.74],
      [16, seg.bass[4], stepSec * 2.4, 0.74],
    ];
    for (const [st, midi, dur, vel] of bassPattern) {
      addBouncyBass(bass, stepTime(p, st), midi, dur, vel, {
        subAmt: 0.74,
        cutoffStart: 880,
        cutoffEnd: 180,
        filterDecay: 0.085,
        wave: 'saw',
        gain: 0.50,
      });
    }

    // 6. Original glassy garage pluck hook (beats 1-3, open pocket on 4-5!)
    for (const [st, midi, durSteps] of seg.melody) {
      const t = stepTime(p, st);
      const pan = st % 4 === 0 ? -0.2 : 0.25;
      addUkgPluck(lead, t, midi, durSteps * stepSec, 0.88, pan, 0.20);
      if (isB && (st === 0 || st === 6 || st === 10)) {
        addSteelPluck(lead, t, midi + 12, durSteps * stepSec * 0.6, 0.28, -pan, 0.13);
      }
    }
  }

  applyStereoChorus(chords, 0.82, 4.4, 0.36, 12);
  const scEnv = buildSidechainEnv(n, kickTimes, 0.004, 0.19, 0.46);
  applyGainEnv(chords, scEnv);

  const leadDelay = renderPingPongDelay(lead, beatSec * 0.375, beatSec * 0.75, 0.26, 0.26, 3600);
  const verbSend = new StereoBus(n);
  verbSend.mixFrom(chords, 0.72);
  verbSend.mixFrom(lead, 0.65);
  verbSend.mixFrom(drums, 0.10);
  const verb = renderCircularReverb(verbSend, 0.21, 0.96, 4600);
  applyGainEnv(verb, scEnv);

  const master = new StereoBus(n);
  master.mixFrom(drums, 1.0);
  master.mixFrom(bass, 0.95);
  master.mixFrom(chords, 0.88);
  master.mixFrom(lead, 0.82);
  master.mixFrom(leadDelay, 0.72);
  master.mixFrom(verb, 0.82);
  masterBus(master, -4.2, 1.18);

  return { bus: master, name: 'jetty-shuffle', bpm, totalSec };
}

// ============================================================================
// TRACK 3: BREAKER LINE — Drum & Bass Energy (B Minor, 120 BPM, 8 × 5 beats = 20.0s)
// ============================================================================
function renderBreakerLine() {
  const bpm = 120;
  const beatSec = 60 / bpm; // 0.500s
  const stepSec = beatSec / 4; // 0.125s
  const totalSec = PHRASES * BEATS_PER_PHRASE * beatSec; // 20.000s
  const n = Math.round(totalSec * SR);
  const rng = createRng(300303);

  const drums = new StereoBus(n);
  const bass = new StereoBus(n);
  const chords = new StereoBus(n);
  const lead = new StereoBus(n);
  const kickTimes = [];

  const stepTime = (phraseIdx, step) => (phraseIdx * BEATS_PER_PHRASE * 4 + step) * stepSec;

  // B Minor high-energy liquid/roller DnB: Bm9 -> Gmaj9 -> Dmaj9 -> F#m7 | Bm9 -> Gmaj9 -> Em9 -> F#7sus4
  const prog = [
    { chord: [59, 62, 66, 69, 73], bass: [35, 35, 38, 42, 35], melody: [[0, 74, 1.4], [2, 78, 1.1], [4, 81, 1.3], [6, 78, 1.0], [8, 83, 1.6], [10, 81, 1.1]] },
    { chord: [55, 59, 62, 66, 69], bass: [31, 31, 38, 35, 31], melody: [[0, 78, 1.4], [2, 74, 1.1], [4, 79, 1.3], [6, 78, 1.0], [8, 81, 1.6], [10, 78, 1.1]] },
    { chord: [50, 54, 57, 61, 64], bass: [38, 38, 33, 38, 38], melody: [[0, 81, 1.4], [2, 78, 1.1], [4, 83, 1.3], [6, 81, 1.0], [8, 78, 1.6], [10, 76, 1.1]] },
    { chord: [54, 57, 61, 64, 68], bass: [42, 42, 37, 40, 42], melody: [[0, 76, 1.3], [2, 78, 1.1], [4, 81, 1.3], [6, 78, 1.0], [8, 76, 1.6], [10, 73, 1.1]] },
    { chord: [59, 62, 66, 69, 73], bass: [35, 42, 38, 35, 35], melody: [[0, 83, 1.2], [2, 81, 1.0], [4, 78, 1.2], [6, 81, 1.0], [8, 86, 1.6], [10, 83, 1.1]] },
    { chord: [55, 59, 62, 66, 69], bass: [31, 38, 35, 31, 31], melody: [[0, 83, 1.2], [2, 81, 1.0], [4, 79, 1.2], [6, 78, 1.0], [8, 81, 1.6], [10, 79, 1.1]] },
    { chord: [52, 55, 59, 62, 66], bass: [40, 40, 35, 38, 40], melody: [[0, 79, 1.2], [2, 83, 1.0], [4, 86, 1.2], [6, 83, 1.0], [8, 81, 1.6], [10, 79, 1.1]] },
    { chord: [54, 59, 61, 64, 68], bass: [42, 42, 37, 42, 42], melody: [[0, 81, 1.2], [2, 78, 1.0], [4, 76, 1.2], [6, 78, 1.0], [8, 81, 1.5], [10, 78, 1.1]] },
  ];

  for (let p = 0; p < PHRASES; p++) {
    const seg = prog[p];
    const isB = p >= 4;
    const isTurnaround = p === 3 || p === 7;

    // 1. Punchy DnB kick anchored sharply on Beat 1, driving Beat 3, matching Beats 4 & 5
    const kickHits = [
      [0, 1.0, 192],
      [6, 0.36, 155], // subtle breakbeat double-feel push into Beat 3
      [8, 0.96, 182],
      [12, 0.72, 168],
      [16, 0.72, 168],
    ];
    for (const [st, vel, startHz] of kickHits) {
      const t = stepTime(p, st);
      addKick(drums, t, vel, { startHz, endHz: 46, pitchDecay: 0.038, ampDecay: 0.145, clickAmt: 0.34, drive: 1.65, gain: 0.80 });
      if (vel >= 0.7) kickTimes.push(t);
    }

    // 2. Crisp Amen-style break snare on Beat 2 + rolling ghost snares for true DnB energy
    addSnareClap(drums, stepTime(p, 4), 1.0, rng, {
      toneHz: 228,
      toneAmt: 0.42,
      noiseHp: 1300,
      noiseBp: 2550,
      decay: 0.13,
      clapSpread: 0.006,
      pan: 0,
      gain: 0.62,
    });
    // Rolling low-volume ghost snares keeping high speed between beats
    const ghosts = [
      [7, 0.25],
      [10, 0.34],
      [11, 0.22],
      [14, 0.26],
      [15, 0.20],
      [18, isTurnaround ? 0.46 : 0.26],
      [19, isTurnaround ? 0.58 : 0.22],
    ];
    for (const [st, vel] of ghosts) {
      addSnareClap(drums, stepTime(p, st), vel, rng, {
        toneHz: 265,
        toneAmt: 0.24,
        noiseHp: 1650,
        noiseBp: 3150,
        decay: 0.062,
        clapSpread: 0.004,
        pan: st % 2 === 0 ? -0.18 : 0.18,
        gain: 0.46,
      });
    }

    // 3. Fast 16th-note liquid-DnB hi-hat & ride roll (keeps beats 4 & 5 super clear!)
    for (let s = 0; s < 20; s++) {
      const isPulse = s === 0 || s === 4 || s === 8 || s === 12 || s === 16;
      const accent = isPulse ? 0.78 : s % 2 === 0 ? 0.64 : 0.36;
      const winScale = s >= 12 && !isPulse ? 0.68 : 1.0;
      addHat(drums, stepTime(p, s), accent * winScale, rng, {
        open: s === 2 || s === 6 || s === 10,
        decay: s === 2 || s === 6 || s === 10 ? 0.085 : 0.024,
        hpHz: isPulse ? 6800 : 8100,
        pan: s % 2 === 0 ? -0.22 : 0.22,
        gain: 0.23,
      });
      if (isB && s % 2 === 0) {
        addShaker(drums, stepTime(p, s), s >= 12 ? 0.36 : 0.55, rng, 0.30, 0.12, 0.032);
      }
    }

    // 4. Wide atmospheric liquid-DnB pad (sidechained so every beat pumps cleanly)
    addWarmPad(chords, stepTime(p, 0), seg.chord.slice(0, 4), beatSec * 4.9, 0.80, {
      cutoffHz: isB ? 1550 : 1220,
      attack: 0.05,
      release: 0.24,
      gain: 0.105,
      detune: 0.0055,
    });

    // 5. Rolling sub + detuned Reese mid-bass driving forward cleanly (pulls back slightly on beats 4-5)
    const bassPattern = [
      [0, seg.bass[0], stepSec * 2.8, 1.0, 1420],
      [3, seg.bass[1], stepSec * 1.0, 0.62, 1120],
      [4, seg.bass[1], stepSec * 2.6, 0.82, 1220],
      [8, seg.bass[2], stepSec * 3.0, 0.96, 1360],
      [12, seg.bass[3], stepSec * 2.8, 0.56, 700],
      [16, seg.bass[4], stepSec * 2.8, 0.56, 700],
    ];
    for (const [st, midi, dur, vel, cut] of bassPattern) {
      addReeseBass(bass, stepTime(p, st), midi, dur, vel, {
        cutoffStart: cut,
        cutoffEnd: 300,
        filterDecay: 0.15,
        gain: 0.42,
      });
    }

    // 6. Original soaring liquid-DnB supersaw hook (beats 1-3, clean answer window on 4-5!)
    for (const [st, midi, durSteps] of seg.melody) {
      const t = stepTime(p, st);
      const pan = st % 4 === 0 ? -0.16 : 0.18;
      addSupersawLead(lead, t, midi, durSteps * stepSec, 0.88, {
        cutoffStart: isB ? 4400 : 3700,
        cutoffEnd: 1350,
        pan,
        gain: 0.17,
      });
      if (isB && (st === 0 || st === 4 || st === 8)) {
        addSteelPluck(lead, t, midi + 12, durSteps * stepSec * 0.7, 0.24, -pan, 0.12);
      }
    }
  }

  applyStereoChorus(chords, 0.72, 4.6, 0.34, 11);
  const scEnv = buildSidechainEnv(n, kickTimes, 0.003, 0.17, 0.50);
  applyGainEnv(chords, scEnv);

  const leadDelay = renderPingPongDelay(lead, beatSec * 0.5, beatSec * 0.75, 0.30, 0.28, 3900);
  const verbSend = new StereoBus(n);
  verbSend.mixFrom(chords, 0.72);
  verbSend.mixFrom(lead, 0.68);
  verbSend.mixFrom(drums, 0.09);
  const verb = renderCircularReverb(verbSend, 0.20, 1.1, 4800);
  applyGainEnv(verb, scEnv);

  const master = new StereoBus(n);
  master.mixFrom(drums, 1.0);
  master.mixFrom(bass, 0.94);
  master.mixFrom(chords, 0.86);
  master.mixFrom(lead, 0.84);
  master.mixFrom(leadDelay, 0.74);
  master.mixFrom(verb, 0.82);
  masterBus(master, -5.0, 1.18);

  return { bus: master, name: 'breaker-line', bpm, totalSec };
}

function writeWavStereo16(filePath, bus) {
  const n = bus.n;
  const dataBytes = n * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < n; i++) {
    const sL = Math.max(-1, Math.min(1, bus.l[i]));
    const sR = Math.max(-1, Math.min(1, bus.r[i]));
    buf.writeInt16LE(Math.round(sL * 32767), off);
    buf.writeInt16LE(Math.round(sR * 32767), off + 2);
    off += 4;
  }
  fs.writeFileSync(filePath, buf);
}

function measureSeamAndLevels(bus, bpm) {
  const n = bus.n;
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const l = bus.l[i];
    const r = bus.r[i];
    sumSq += 0.5 * (l * l + r * r);
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > peak) peak = p;
  }
  const rmsDb = 20 * Math.log10(Math.sqrt(sumSq / n) + 1e-9);
  const peakDb = 20 * Math.log10(peak + 1e-9);
  const seamDiff = Math.max(Math.abs(bus.l[n - 1] - bus.l[0]), Math.abs(bus.r[n - 1] - bus.r[0]));

  // Compare average RMS on beats 1-3 vs beats 4-5 to verify clean answer-window headroom
  const beatS = (60 / bpm) * SR;
  let e13 = 0;
  let c13 = 0;
  let e45 = 0;
  let c45 = 0;
  for (let i = 0; i < n; i++) {
    const beatInPhrase = (i / beatS) % BEATS_PER_PHRASE;
    const e = 0.5 * (bus.l[i] * bus.l[i] + bus.r[i] * bus.r[i]);
    if (beatInPhrase < 3) {
      e13 += e;
      c13++;
    } else {
      e45 += e;
      c45++;
    }
  }
  const db13 = 20 * Math.log10(Math.sqrt(e13 / c13) + 1e-9);
  const db45 = 20 * Math.log10(Math.sqrt(e45 / c45) + 1e-9);
  return { rmsDb, peakDb, seamDiff, db13, db45 };
}

function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-chime-render-'));
  try {
    const tracks = [renderMangoReef(), renderJettyShuffle(), renderBreakerLine()];
    for (const tr of tracks) {
      const stats = measureSeamAndLevels(tr.bus, tr.bpm);
      const wavPath = path.join(tmpDir, `${tr.name}.wav`);
      const mp3Path = path.join(outDir, `${tr.name}.mp3`);
      writeWavStereo16(wavPath, tr.bus);

      // Compact stereo MP3 with Xing gapless metadata (libmp3lame)
      // 32 kHz @ 64 kbps joint stereo preserves crisp sparkle while keeping offline bundle compact.
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-i',
          wavPath,
          '-codec:a',
          'libmp3lame',
          '-ar',
          '32000',
          '-b:a',
          '64k',
          '-joint_stereo',
          '1',
          '-write_xing',
          '1',
          mp3Path,
        ],
        { stdio: 'inherit' }
      );

      const bytes = fs.statSync(mp3Path).size;
      const probe = execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration,bit_rate', '-of', 'default=noprint_wrappers=1', mp3Path],
        { encoding: 'utf8' }
      )
        .trim()
        .replace(/\n/g, ' ');

      console.log(
        `${tr.name}.mp3 | ${tr.bpm} BPM | target=${tr.totalSec.toFixed(4)}s | ${(bytes / 1024).toFixed(1)} KB | ` +
          `peak=${stats.peakDb.toFixed(2)}dB rms=${stats.rmsDb.toFixed(2)}dB | ` +
          `b1-3=${stats.db13.toFixed(1)}dB b4-5=${stats.db45.toFixed(1)}dB | seam=${stats.seamDiff.toFixed(5)} | ${probe}`
      );
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
