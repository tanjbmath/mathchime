import { decodeSignal } from './coopPeer';

const ROOM_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN = /^[a-f0-9]{48}$/;
const MAX_WAIT = 300_000;
type Endpoint = string;
type Seat = {code: string; token: string};

export function roomEndpoint(raw = import.meta.env.VITE_TIDE_SIGNAL_URL ?? '', origin = location.origin): Endpoint | null {
  try {
    if (!raw) return null;
    const url = new URL(raw === 'same-origin' ? origin : raw);
    const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    return url.href.replace(/\/$/,'') + '/v1/rooms';
  } catch { return null; }
}
export function roomCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z2-9]/g,'').slice(0,6);
}

async function request(endpoint: Endpoint, action: string, body: unknown, abort?: AbortSignal) {
  const timeout = AbortSignal.timeout(8_000);
  const signal = abort ? AbortSignal.any([abort,timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(endpoint + (action ? '/' + action : ''), {
      method:'POST',headers:{'Content-Type':'application/json'},
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
      body:JSON.stringify(body),signal,
    });
  } catch {
    throw new Error('Room service not reachable. Try again or use manual invite.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Room service unavailable. Try manual invite.'); }
  if (!response.ok) {
    const text = data?.error;
    throw new Error(typeof text === 'string' && text.length <= 160 ? text : 'Room service unavailable.');
  }
  return data;
}

export async function createShortRoom(endpoint: Endpoint, offer: string, abort: AbortSignal): Promise<Seat & {expiresAt:number}> {
  const x = await request(endpoint,'',{offer},abort);
  if (!ROOM_CODE.test(x?.code) || !TOKEN.test(x?.token) || !Number.isFinite(x?.expiresAt)) {
    throw new Error('Room service returned an invalid code.');
  }
  return {code:x.code,token:x.token,expiresAt:x.expiresAt};
}

export async function joinShortRoom(endpoint: Endpoint, code: string, abort: AbortSignal): Promise<Seat & {offer:string}> {
  if (!ROOM_CODE.test(code)) throw new Error('Enter the six-character room code.');
  const x = await request(endpoint,'join',{code},abort);
  if (!TOKEN.test(x?.token) || typeof x?.offer !== 'string') throw new Error('Room service returned an invalid invitation.');
  decodeSignal(x.offer,'offer');
  return {code,token:x.token,offer:x.offer};
}

export async function answerShortRoom(endpoint: Endpoint, seat: Seat, answer: string, abort: AbortSignal) {
  await request(endpoint,'answer',{code:seat.code,token:seat.token,answer},abort);
}

export async function waitForShortReply(endpoint: Endpoint, seat: Seat, abort: AbortSignal) {
  // Measure the wait locally; devices don't need synchronized wall clocks.
  const deadline = Date.now() + MAX_WAIT;
  while (!abort.aborted && Date.now() < deadline) {
    const data = await request(endpoint,'status',seat,abort);
    if (typeof data?.answer === 'string') {decodeSignal(data.answer,'answer');return data.answer as string;}
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer);abort.removeEventListener('abort',finish);resolve();
      };
      const timer = setTimeout(finish,2000);
      abort.addEventListener('abort',finish,{once:true});
      if (abort.aborted) finish();
    });
  }
  throw new Error('The room expired. Create a new code.');
}

export function closeShortRoom(endpoint: Endpoint, seat: Seat) {
  // Best effort: the server expires rooms even if the page drops offline.
  void request(endpoint,'close',seat).catch(() => undefined);
}
