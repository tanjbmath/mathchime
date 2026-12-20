import { PROTOCOL, readRoomMessage, type RoomMessage } from './coopCross';

const CHANNEL = 'tide-chime-cross';
const CODE_MAX = 24_000;
const SDP_MAX = 16_000;

type SignalType = 'offer' | 'answer';
type RoomStatus = 'connected' | 'disconnected' | 'closed' | 'failed';

export function encodeSignal(description: RTCSessionDescriptionInit): string {
  if (!description.sdp || description.sdp.length > SDP_MAX ||
      (description.type !== 'offer' && description.type !== 'answer')) throw new Error('Unable to create a connection code.');
  return 'TIDE1.' + btoa(JSON.stringify({v: PROTOCOL, type: description.type, sdp: description.sdp}));
}

export function decodeSignal(code: string, type: SignalType): RTCSessionDescriptionInit {
  const value = code.trim();
  try {
    if (value.length > CODE_MAX || !/^TIDE1\.[A-Za-z0-9+/=]+$/.test(value)) throw new Error();
    const x = JSON.parse(atob(value.slice(6)));
    if (x?.v !== PROTOCOL || x.type !== type || typeof x.sdp !== 'string' || x.sdp.length > SDP_MAX ||
        !x.sdp.startsWith('v=0') || !/^m=application /m.test(x.sdp) ||
        /^m=(audio|video) /m.test(x.sdp)) throw new Error();
    return {type, sdp: x.sdp};
  } catch {
    throw new Error(type === 'offer' ? 'Paste the full invite code from the host.' : 'Paste the full reply code from your friend.');
  }
}

function awaitCandidates(pc: RTCPeerConnection): Promise<RTCSessionDescriptionInit> {
  return new Promise((resolve, reject) => {
    const finish = (error?: string) => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', verify);
      pc.removeEventListener('connectionstatechange', verify);
      if (error || !pc.localDescription) reject(new Error(error || 'Could not create a code.'));
      else if (!/^a=candidate:/m.test(pc.localDescription.sdp)) {
        reject(new Error('No direct network route was found. Check your connection and try again.'));
      } else resolve(pc.localDescription.toJSON());
    };
    const verify = () => {
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') finish('The room was closed.');
      else if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(() => finish('Connection setup timed out. Retry, or try Same Wi-Fi.'), 12_000);
    pc.addEventListener('icegatheringstatechange', verify);
    pc.addEventListener('connectionstatechange', verify);
    verify();
  });
}

export type CoopTransportCallbacks = {
  open: () => void;
  message: (msg: RoomMessage) => void;
  status: (status: RoomStatus) => void;
};

export function makeCoopPeer(host: boolean, internet: boolean, callbacks: CoopTransportCallbacks) {
  if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser does not support co-op.');
  // Opt in to STUN for direct connections between different networks.
  // No peer signaling service, TURN credentials, or game data uploads.
  const pc = new RTCPeerConnection({iceServers: internet ? [{urls: 'stun:stun.l.google.com:19302'}] : []});
  let channel: RTCDataChannel | null = null;
  let closed = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function clearTimer() { if (timeout !== undefined) clearTimeout(timeout); timeout = undefined; }
  function report(status: RoomStatus) { if (!closed) callbacks.status(status); }
  function attach(dc: RTCDataChannel) {
    if (closed || channel || dc.label !== CHANNEL) {dc.close();return;}
    channel = dc;
    dc.onopen = () => {if (!closed) {clearTimer();callbacks.open();}};
    dc.onmessage = e => {
      const msg = readRoomMessage(e.data);
      if (!closed && msg) callbacks.message(msg);
    };
    dc.onclose = () => {clearTimer();report('closed');};
    dc.onerror = () => {clearTimer();report('failed');};
  }
  if (host) attach(pc.createDataChannel(CHANNEL, {ordered:true}));
  else pc.ondatachannel = e => attach(e.channel);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected' || pc.connectionState === 'disconnected' ||
        pc.connectionState === 'closed' || pc.connectionState === 'failed') report(pc.connectionState);
  };

  return {
    async invite() {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      return encodeSignal(await awaitCandidates(pc));
    },
    async acceptInvite(code: string) {
      await pc.setRemoteDescription(decodeSignal(code,'offer'));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      return encodeSignal(await awaitCandidates(pc));
    },
    async acceptReply(code: string) {
      await pc.setRemoteDescription(decodeSignal(code,'answer'));
      if (!closed && channel?.readyState !== 'open') {
        timeout = setTimeout(() => report('failed'), 25_000);
      }
    },
    send(msg: RoomMessage) {
      if (closed || channel?.readyState !== 'open' || channel.bufferedAmount > 16_384) return false;
      try { channel.send(JSON.stringify(msg)); return true; } catch { return false; }
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimer();
      channel?.close();
      pc.close();
    },
  };
}
