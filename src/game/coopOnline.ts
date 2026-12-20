import {readRoomMessage, type RoomMessage} from './coopCross';

type Callback = {
  open(): void;
  message(msg: RoomMessage): void;
  status(status: 'connected' | 'disconnected' | 'closed' | 'failed'): void;
  code(code: string): void;
  approval(pending: boolean): void;
  problem(text: string): void;
};
type Events = {on(event: string, f: (...args: never[]) => void): void};
type Data = Events & {label: string; open: boolean; bufferSize: number; send(data: string): void; close(): void};
type Network = Events & {connect(id: string, options: object): Data; destroy(): void};
type PeerFactory = new (id: string, options: object) => Network;

const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const cleanRoomCode = (value: string) => value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g,'').slice(0,6);
export const shortRoomId = (code: string) => 'tide-chime-cross-v1-' + code;
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), x => chars[x & 31]).join('');

function readRelays(value: unknown): RTCIceServer[] {
  const servers = Array.isArray(value) ? (value.slice(0,16) as RTCIceServer[]) : [];
  return servers.flatMap(server => {
    const urls = Array.isArray(server?.urls) ? server.urls.slice(0,16) : [server?.urls];
    const safe = urls.filter(url => typeof url === 'string' && url.length <= 512 && /^turns?:[^\s]+$/.test(url));
    return safe.length && typeof server.username === 'string' && !!server.username && server.username.length <= 1024 &&
      typeof server.credential === 'string' && !!server.credential && server.credential.length <= 1024
      ? [{urls:safe,username:server.username,credential:server.credential}] : [];
  });
}

// Metered documents this browser-safe key and welcome frame. No channel
// subscriptions, writes, or game messages are sent to Metered.
export function meteredIce(publicKey: string, signal: AbortSignal, Socket = WebSocket): Promise<RTCIceServer[]> {
  return new Promise((resolve,reject) => {
    if (!/^pk_live_[a-z0-9_-]{16,128}$/i.test(publicKey) || signal.aborted) {
      reject(new Error('The connection relay is not available.'));return;
    }
    const url = new URL('wss://rms.metered.ca/v1');
    url.searchParams.set('key',publicKey);
    const socket = new Socket(url);
    let done = false;
    function finish(servers: RTCIceServer[] = []) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort',fail);
      socket.close();
      if (servers.length) resolve(servers);
      else reject(new Error('The connection relay is unavailable. Try again.'));
    }
    const fail = () => finish();
    const timer = setTimeout(fail,8_000);
    socket.addEventListener('close',fail,{once:true});
    socket.addEventListener('error',fail,{once:true});
    signal.addEventListener('abort',fail,{once:true});
    socket.addEventListener('message',e => {
      try {
        if (typeof e.data !== 'string' || e.data.length > 65_536) {fail();return;}
        const msg = JSON.parse(e.data);
        if (msg?.type === 'welcome') finish(readRelays(msg?.metadata?.iceServers));
        else if (msg?.type === 'error') fail();
      } catch {fail();}
    });
  });
}

export async function iceConfig(endpoint: string, signal: AbortSignal, fetcher = fetch): Promise<RTCConfiguration> {
  const iceServers: RTCIceServer[] = [{urls:'stun:stun.l.google.com:19302'}];
  if (endpoint) {
    const target = new URL(endpoint,location.href);
    if (target.protocol !== 'https:' || target.username || target.password) throw new Error('The connection relay is misconfigured.');
    const res = await fetcher(target, {signal,cache:'no-store',credentials:'omit',redirect:'error'});
    if (!res.ok) throw new Error('The connection relay is unavailable. Try again.');
    const data = await res.json() as {iceServers?: RTCIceServer[]};
    const relays = readRelays(data.iceServers);
    if (!relays.length) throw new Error('The connection relay returned no usable routes. Try again.');
    iceServers.push(...relays);
  }
  return {iceServers};
}

export async function onlineIce(endpoint: string, meteredKey: string, signal: AbortSignal, loadMetered = meteredIce): Promise<RTCConfiguration> {
  const direct = await iceConfig('',signal);
  try {
    if (endpoint) return await iceConfig(endpoint,signal);
    if (meteredKey) direct.iceServers?.push(...await loadMetered(meteredKey,signal));
  } catch (error) {
    if (signal.aborted) throw error;
    // A relay outage or quota cap must not disable direct pairing.
  }
  return direct;
}

export function makeOnlineRoom(host: boolean, joinCode: string, cb: Callback) {
  const controller = new AbortController();
  let peer: Network | undefined;
  let connection: Data | undefined;
  let approved = false;
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  let tries = 0;
  let opened = false;
  const label = 'tide-cross-short-v1';
  const accepted = 'tide-cross-approved-v1';
  function clear() { clearTimeout(timer); }
  function fail(message: string) {
    if (closed) return;
    close();
    cb.problem(message);
  }
  function setTimer(ms: number, message: string) {clear();timer = setTimeout(() => fail(message),ms);}
  function close() {
    if (closed) return;
    closed = true;
    controller.abort();
    clear();
    connection?.close();
    peer?.destroy();
  }
  function attach(data: Data) {
    if (closed || connection || data.label !== label) { data.close();return; }
    connection = data;
    let dataOpened = false;
    const onOpen = () => {
      if (closed || dataOpened || connection !== data) return;
      dataOpened = true;
      if (host) cb.approval(true);
    };
    data.on('open',onOpen);
    if (data.open) onOpen();
    data.on('data',(raw: unknown) => {
      if (closed || connection !== data) return;
      if (!host && !approved && raw === accepted) {
        approved = true;
        clear();
        cb.open();
        return;
      }
      if (!approved) return;
      const msg = readRoomMessage(raw);
      if (msg) cb.message(msg);
    });
    data.on('close',() => {
      if (closed || connection !== data) return;
      connection = undefined;
      if (host && !approved) cb.approval(false);
      else cb.status('closed');
    });
    data.on('error',() => {
      if (closed || connection !== data) return;
      if (host && !approved) {connection = undefined;data.close();cb.approval(false);}
      else cb.status('failed');
    });
  }
  async function connect() {
    try {
      // Initialised only when someone chooses online co-op; nothing is requested during solo play.
      const endpoint = import.meta.env?.VITE_TIDE_TURN_URL || '';
      const meteredKey = import.meta.env?.VITE_TIDE_METERED_PUBLIC_KEY || '';
      const config = await onlineIce(endpoint,meteredKey,controller.signal);
      if (closed) return;
      await import('../vendor/peerjs-1.5.5.min.js');
      if (closed) return;
      const Factory = (window as unknown as {Peer: PeerFactory}).Peer;
      function register() {
        const code = randomCode();
        const instance = new Factory(shortRoomId(code),{secure:true,config});
        peer = instance;
        instance.on('error',(error: {type?: string}) => {
          if (closed || peer !== instance) return;
          if (host && !opened && error.type === 'unavailable-id' && ++tries < 5) {instance.destroy(); register();return;}
          fail(error.type === 'peer-unavailable' ? 'Room not found. Check the code and keep the host’s room open.' : 'Could not connect to the room. Try again.');
        });
        instance.on('open',() => {
          if (closed || peer !== instance || opened) return;
          opened = true;
          if (host) {
            setTimer(300_000,'Room code expired. Start a new room.');
            cb.code(code);
          } else {
            setTimer(45_000,'Could not join. Ask the host to accept or start a new room.');
            attach(instance.connect(shortRoomId(joinCode),{label,reliable:true,serialization:'raw'}));
          }
        });
        instance.on('connection',(data: Data) => {
          if (host && opened && peer === instance) attach(data);
          else data.close();
        });
        instance.on('disconnected',() => {
          if (!closed && peer === instance && !approved) fail('Lost contact with the room service. Start a new room.');
        });
      }
      register();
    } catch (err) {
      if (!closed) fail(err instanceof Error ? err.message : 'Could not start an online room.');
    }
  }
  setTimer(20_000,'Could not reach the room service. Check your internet connection.');
  void connect();
  return {
    close,
    decide(allow: boolean) {
      const data = connection;
      if (!host || approved || !data?.open || closed) return;
      cb.approval(false);
      if (!allow) { connection = undefined;data.close();return; }
      try {data.send(accepted);} catch {fail('Could not accept your friend. Start a new room.');return;}
      approved = true;
      clear();
      cb.open();
    },
    send(msg: RoomMessage) {
      if (closed || !approved || !connection?.open || connection.bufferSize > 16) return false;
      try {connection.send(JSON.stringify(msg));return true;} catch {return false;}
    },
  };
}
