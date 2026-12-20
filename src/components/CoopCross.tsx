import { useEffect, useRef, useState } from 'react';
import { CrossNumberArena } from './CrossNumberArena';
import { SpaceBackdrop } from './SpaceBackdrop';
import { loadPreferences } from '../game/storage';
import { operationLabel } from '../game/questions';
import { decodeSignal, makeCoopPeer } from '../game/coopPeer';
import { answerShortRoom, closeShortRoom, createShortRoom, joinShortRoom, roomCode, roomEndpoint, waitForShortReply } from '../game/shortRooms';
import {
  applyCoopMove, createCoopMatch, PROTOCOL, validSetup, whoseTurn,
  type CoopMatch, type CoopMove, type CoopSetup, type Peer, type RoomMessage, type TilePath,
} from '../game/coopCross';

const still = () => 0;
const button = 'hive-btn-secondary min-h-11 rounded-xl px-4 py-2 font-bold';
const primary = 'hive-cta min-h-11 rounded-xl px-4 py-2 font-bold';
const field = 'block w-full rounded-xl border border-white/25 bg-black/25 p-3 text-sm text-[var(--text-primary)]';
const rejectText = {
  stale: 'That turn has already passed.',
  invalid: 'That’s not a valid equation. Try again.',
  duplicate: 'You’ve already found that link. Try a different one.',
};

export function CoopCross() {
  const [{theme, reducedMotion}] = useState(loadPreferences);
  const [endpoint] = useState(roomEndpoint);
  const [manual, setManual] = useState(false);
  const short = Boolean(endpoint && !manual);
  const [role, setRole] = useState<Peer>('host');
  const [internet, setInternet] = useState(false);
  const [phase, setPhase] = useState<'setup' | 'pairing' | 'play' | 'lost'>('setup');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState(false);
  const [match, setMatch] = useState<CoopMatch | null>(null);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');
  const peerRef = useRef<ReturnType<typeof makeCoopPeer> | null>(null);
  const matchRef = useRef<CoopMatch | null>(null);
  const outputRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const shortAbort = useRef<AbortController | null>(null);
  const shortSeat = useRef<{code:string;token:string} | null>(null);
  const guestTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connRef = useRef(false);
  const pendingRef = useRef(false);

  function update(state: CoopMatch | null) {
    matchRef.current = state;
    setMatch(state);
  }
  function wait(value: boolean) {
    pendingRef.current = value;
    setPending(value);
  }
  function connection(value: boolean) {
    connRef.current = value;
    setConnected(value);
  }
  function cancelShort(release = true) {
    if (guestTimeout.current !== null) clearTimeout(guestTimeout.current);
    guestTimeout.current = null;
    shortAbort.current?.abort();
    shortAbort.current = null;
    if (release && endpoint && shortSeat.current) closeShortRoom(endpoint,shortSeat.current);
    shortSeat.current = null;
  }
  function stop(reason: string) {
    cancelShort();
    connection(false);
    wait(false);
    peerRef.current?.close();
    peerRef.current = null;
    setNotice(reason);
    setBusy(false);
    setPhase('lost');
  }
  function reset() {
    cancelShort();
    peerRef.current?.close();
    peerRef.current = null;
    connection(false);
    wait(false);
    update(null);
    setPhase('setup');
    setInput('');
    setOutput('');
    setBusy(false);
    setNotice('');
    setCopied('');
  }
  useEffect(() => () => {cancelShort();peerRef.current?.close();}, []);

  function send(msg: RoomMessage) {
    return peerRef.current?.send(msg) ?? false;
  }
  function hostMove(from: Peer, move: CoopMove) {
    const current = matchRef.current;
    if (!current) return;
    const next = applyCoopMove(current, from, move);
    if (typeof next === 'string') {
      if (from === 'host') setNotice(next);
      else {
        const reason = next === rejectText.duplicate ? 'duplicate'
          : next === rejectText.invalid ? 'invalid' : 'stale';
        if (!send({v:PROTOCOL,kind:'reject',turn:move.turn,reason})) stop('Could not send the response. Start a new room.');
      }
      return;
    }
    if (!send({v:PROTOCOL,kind:'accepted',move})) {
      stop('Could not send the move. Start a new room.');
      return;
    }
    update(next);
    setNotice(move.path ? '' : from === 'host' ? 'You passed.' : 'Your friend passed.');
  }
  function startPeer(asHost: boolean) {
    const peer = makeCoopPeer(asHost, internet, {
      open() {
        cancelShort(asHost);
        connection(true);
        if (asHost) {
          const params = new URLSearchParams(location.search);
          const requested = {seed: crypto.getRandomValues(new Uint32Array(1))[0], size:Number(params.get('size')),
            operation:params.get('op'), mathLevel:params.get('level')};
          const setup: CoopSetup = validSetup(requested) ? requested
            : {seed:requested.seed,size:19,operation:'add',mathLevel:'beginner'};
          const state = createCoopMatch(setup);
          update(state);
          if (!send({v:PROTOCOL,kind:'start',setup})) {stop('Could not share the hive. Start a new room.');return;}
          setPhase('play');
        }
        setNotice('');
        setBusy(false);
      },
      status(status) {
        if (status === 'closed') stop('Your friend left the room. Start a new room to play again.');
        if (status === 'failed') stop('Could not connect. Try the same Wi-Fi network or start a new room.');
        if (status === 'disconnected') {connection(false);setNotice('Connection interrupted. Your board is paused.');}
        if (status === 'connected' && matchRef.current) {connection(true);setNotice('');}
      },
      message(msg) {
        if (asHost) {
          if (msg.kind === 'try') hostMove('guest',msg.move);
          return;
        }
        const state = matchRef.current;
        if (msg.kind === 'start' && !state) {
          connection(true);
          update(createCoopMatch(msg.setup));
          setPhase('play');
          setNotice('');
          setBusy(false);
        }
        if (msg.kind === 'accepted' && state) {
          const next = applyCoopMove(state,whoseTurn(msg.move.turn),msg.move);
          if (typeof next === 'string') {stop('The boards are out of sync. Start a new room.');return;}
          update(next);
          wait(false);
          setNotice(msg.move.path ? '' : whoseTurn(msg.move.turn) === 'guest' ? 'You passed.' : 'Your friend passed.');
        }
        if (msg.kind === 'reject' && state && msg.turn === state.turn) {
          wait(false);
          setNotice(rejectText[msg.reason]);
        }
      },
    });
    peerRef.current = peer;
    return peer;
  }
  async function pairShort() {
    if (!endpoint || busy) return;
    const controller = new AbortController();
    shortAbort.current = controller;
    const signal = controller.signal;
    const host = role === 'host';
    setBusy(true);
    setNotice('');
    setPhase('pairing');
    let own: ReturnType<typeof makeCoopPeer> | null = null;
    try {
      if (host) {
        own = startPeer(true);
        const offer = await own.invite();
        if (signal.aborted || peerRef.current !== own) return;
        const seat = await createShortRoom(endpoint,offer,signal);
        if (signal.aborted || peerRef.current !== own) {closeShortRoom(endpoint,seat);return;}
        shortSeat.current = seat;
        setOutput(seat.code);
        const answer = await waitForShortReply(endpoint,seat,signal);
        if (signal.aborted || peerRef.current !== own) return;
        setNotice('Friend joined. Connecting…');
        await own.acceptReply(answer);
      } else {
        const seat = await joinShortRoom(endpoint,roomCode(input),signal);
        if (signal.aborted) {closeShortRoom(endpoint,seat);return;}
        shortSeat.current = seat;
        own = startPeer(false);
        const answer = await own.acceptInvite(seat.offer);
        if (signal.aborted || peerRef.current !== own) return;
        setNotice('Connecting to your friend…');
        await answerShortRoom(endpoint,seat,answer,signal);
        if (!signal.aborted) {
          guestTimeout.current = setTimeout(() => {
            if (!connRef.current) stop('Could not connect. Try the same Wi-Fi or start a new room.');
          }, 30_000);
        }
      }
    } catch (e) {
      if (signal.aborted) return;
      const reason = (e as Error).message || 'Could not connect.';
      if (!own && !host) {
        cancelShort();
        setNotice(reason);
        setBusy(false);
        setPhase('setup');
      } else if (!own || peerRef.current === own) stop(reason);
    }
  }
  async function pair() {
    if (busy) return;
    setBusy(true);
    setNotice('');
    if (role === 'guest') {
      try {decodeSignal(input,'offer');}
      catch (e) {setNotice((e as Error).message);setBusy(false);return;}
    }
    let own: ReturnType<typeof makeCoopPeer> | null = null;
    try {
      own = startPeer(role === 'host');
      setPhase('pairing');
      const code = role === 'host' ? await own.invite() : await own.acceptInvite(input);
      if (peerRef.current !== own) return;
      setInput('');
      setOutput(code);
      setBusy(false);
    } catch (e) {
      if (!own || peerRef.current === own) stop((e as Error).message);
    }
  }
  async function finishPair() {
    const peer = peerRef.current;
    if (!peer || busy) return;
    try {decodeSignal(input,'answer');}
    catch (e) {setNotice((e as Error).message);return;}
    setBusy(true);
    setNotice('Connecting…');
    try {
      await peer.acceptReply(input);
      if (peerRef.current === peer) setInput('');
    } catch {
      if (peerRef.current === peer) stop('Could not connect using that reply. Start a new room.');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(output);
      setCopied('Copied');
    } catch {
      outputRef.current?.focus();
      outputRef.current?.select();
      setCopied('Code selected. Copy it to share.');
    }
  }
  function play(path: TilePath | null) {
    const state = matchRef.current;
    if (!connRef.current || pendingRef.current || !state || state.won || whoseTurn(state.turn) !== role) return;
    const move = {turn:state.turn,path};
    if (role === 'host') hostMove('host',move);
    else if (send({v:PROTOCOL,kind:'try',move})) {
      wait(true);
      setNotice('');
    } else stop('Could not send your move. Start a new room.');
  }
  const isMine = match ? whoseTurn(match.turn) === role : false;
  return (
    <div className="relative min-h-[100dvh] bg-[var(--bg-void)] text-[var(--text-primary)]">
      <SpaceBackdrop theme={theme} reducedMotion={reducedMotion} />
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-secondary)]">Tide Chime</p>
            <h1 className="font-arcade text-2xl font-black sm:text-3xl">Cross Link Co-op</h1></div>
          <a className={button} href="?mode=cross" onClick={() => {cancelShort();peerRef.current?.close();}}>Back to solo</a>
        </header>
        {phase !== 'play' ? (
          <section className="hive-plaque flex flex-col gap-4 rounded-2xl p-4 sm:p-6" aria-label="Co-op room">
            {phase === 'setup' && <>
              <p>Light one hive together. Solve one link, then it’s your friend’s turn. No timer.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={role === 'host' ? primary : button} aria-pressed={role === 'host'} onClick={() => {setRole('host');setInput('');setNotice('');}}>Host a game</button>
                <button type="button" className={role === 'guest' ? primary : button} aria-pressed={role === 'guest'} onClick={() => {setRole('guest');setInput('');setNotice('');}}>Join a friend</button>
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={internet} onChange={e => setInternet(e.target.checked)} /> Play across different networks</label>
              <p className="text-xs text-[var(--text-muted)]">{internet ? 'Uses a public Google STUN server to try a direct connection. Some networks block it.' : 'Same Wi-Fi is easiest. Share your code only with your friend.'}</p>
              {role === 'guest' && (short
                ? <label className="font-bold">Room code<input className={field + ' font-mono tracking-[.2em] uppercase'} autoCapitalize="characters" spellCheck={false} autoComplete="off" inputMode="text" value={input} maxLength={12} onChange={e => setInput(roomCode(e.target.value))} placeholder="K7M4Q2" /></label>
                : <label className="font-bold">Invite code<textarea className={field} rows={3} value={input} maxLength={24000} onChange={e => setInput(e.target.value)} /></label>)}
              <button type="button" className={primary} onClick={short ? pairShort : pair} disabled={busy || (role === 'guest' && (short ? input.length !== 6 : !input.trim()))}>
                {short ? (role === 'host' ? 'Create room' : 'Join room') : (role === 'host' ? 'Create invite' : 'Create reply')}
              </button>
              {endpoint && <button className={button} type="button" onClick={() => {setManual(v=>!v);setInput('');setNotice('');}}>
                {short ? 'Use manual invite instead' : 'Use a short room code'}
              </button>}
            </>}
            {phase === 'pairing' && <>
              <h2 className="font-arcade text-xl font-bold">{short ? (role === 'host' ? 'Your room' : 'Joining your friend') : (role === 'host' ? 'Invite a friend' : 'Send your reply')}</h2>
              {short ? (output ? <>
                <p>Send this code to your friend. They choose <strong>Join a friend</strong> and enter it. Keep this tab open. The code expires in five minutes.</p>
                <label className="font-bold">Room code
                  <input ref={el => {outputRef.current=el;}} className={field + ' text-center font-mono text-2xl tracking-[.3em]'} value={output} readOnly />
                </label>
                <button className={button} type="button" onClick={copy}>Copy room code</button>
                {copied && <p role="status" className="text-sm">{copied}</p>}
              </> : <p role="status">{role === 'host' ? 'Preparing your room…' : 'Waiting for the host…'}</p>) : output ? <>
                <p>{role === 'host' ? 'Send this code privately. Your friend opens Cross Link Co-op, selects Join a friend, and sends back a reply code.' : 'Send this reply code to the host and keep this tab open. The hive opens on both screens once the host connects.'}</p>
                <label className="font-bold">{role === 'host' ? 'Your invite code' : 'Your reply code'}
                  <textarea ref={el => {outputRef.current=el;}} className={field} rows={2} value={output} readOnly />
                </label>
                <button className={button} type="button" onClick={copy}>{role === 'host' ? 'Copy invite' : 'Copy reply'}</button>
                {copied && <p role="status" className="text-sm">{copied}</p>}
                {role === 'host' && <>
                  {!busy && <label className="font-bold">Reply code<textarea className={field} rows={3} value={input} maxLength={24000} onChange={e => setInput(e.target.value)} /></label>}
                  <button className={primary} type="button" disabled={busy || !input.trim()} onClick={finishPair}>Connect</button>
                </>}
              </> : <p role="status">Preparing your code…</p>}
              <button className={button} type="button" onClick={reset}>Cancel room</button>
            </>}
            {phase === 'lost' && <>
              <h2 className="font-arcade text-xl font-bold">Room closed</h2>
              <button className={primary} type="button" onClick={reset}>Start a new room</button>
            </>}
            {notice && <p role="status" className="text-sm text-[var(--accent-gold)]">{notice}</p>}
          </section>
        ) : match && <>
          <section className="hive-plaque flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3" aria-label="Team progress">
            <div><strong className="block text-lg text-[var(--accent-gold)]" data-testid="coop-turn" role="status">{match.won ? 'Hive complete!' : !connected ? 'Connection interrupted' : pending ? 'Checking your link…' : isMine ? 'Your turn' : 'Friend’s turn'}</strong>
              <p className="text-xs text-[var(--text-muted)]">{operationLabel(match.board.operation)} · {match.lines.length} links together</p></div>
            <strong data-testid="coop-lit">{match.lit}/{match.board.targetCount} lit</strong>
          </section>
          <div className="w-full mx-auto max-w-[560px]" style={{height:'clamp(270px,58dvh,520px)'}}>
            <CrossNumberArena size={match.board.size} boardId={match.board.id} values={match.board.values}
              operation={match.board.operation} solvedLines={match.lines} targetCount={match.board.targetCount}
              theme={theme} interactiveMode="play" disabled={match.won || !connected || !isMine || pending}
              reducedMotion={reducedMotion} getBeatPulse={still} onCommitLine={play} className="h-full w-full" />
          </div>
          <p className="min-h-6 text-center text-sm text-[var(--text-muted)]" role="status">{notice || (match.won ? 'You lit the whole hive together.' : 'Drag across three touching tiles to make an equation.')}</p>
          <div className="flex justify-center gap-2">
            {!match.won && <button type="button" className={button} disabled={!isMine || !connected || pending} onClick={() => play(null)}>Pass turn</button>}
            <button className={button} type="button" onClick={reset}>{match.won ? 'New room' : 'Leave room'}</button>
          </div>
        </>}
      </main>
    </div>
  );
}
