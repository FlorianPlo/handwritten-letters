/**
 * Letters are published as static files that only the code can find and open:
 *   file name = SHA-256("handwritten-letters:" + code)
 *   content   = AES-GCM(gzip(letter JSON)), key = PBKDF2(code, random salt)
 * Works in browsers (secure contexts) and in Node 20+.
 */

export interface Sealed {
  v: 1;
  z: 0 | 1;
  salt: string;
  iv: string;
  data: string;
}

const enc = new TextEncoder();
const ITERATIONS = 200_000;

function toB64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle;
}

export async function fileNameFor(code: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`handwritten-letters:${code}`)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function keyFor(code: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** What a letter is encrypted with: the code in the link, and the 6 digits if the sender chose some. */
export function secretFor(code: string, pin?: string): string {
  return pin ? `${code}:${pin}` : code;
}

/**
 * Shows the link service that somebody knows the digits, without telling it the digits or the code.
 * Whoever only has the service's data can't work back from it, because the code is in it as well.
 */
export async function pinProof(code: string, pin: string): Promise<string> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secretFor(code, pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode('handwritten-letters-pin'), iterations: ITERATIONS, hash: 'SHA-256' }, base, 256,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, t: GenericTransformStream): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(t as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function seal(value: unknown, code: string): Promise<Sealed> {
  let bytes: Uint8Array<ArrayBuffer> = enc.encode(JSON.stringify(value));
  let z: 0 | 1 = 0;
  if (typeof CompressionStream !== 'undefined') {
    bytes = await pipe(bytes, new CompressionStream('gzip'));
    z = 1;
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(code, salt);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { v: 1, z, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

export async function unseal<T>(s: Sealed, code: string): Promise<T> {
  const key = await keyFor(code, fromB64(s.salt));
  let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(s.iv) }, key, fromB64(s.data)));
  if (s.z) bytes = await pipe(bytes, new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}
