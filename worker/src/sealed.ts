const HEAD = /^\{"v":1,"z":[01],"salt":"[A-Za-z0-9+/]{22}==","iv":"[A-Za-z0-9+/]{16}","data":"$/;
/** Length of everything before the data. It is always the same (see `seal` in src/crypto.ts). */
const HEAD_LEN = '{"v":1,"z":1,"salt":"","iv":"","data":""'.length - 1 + 24 + 16;
/** AES-GCM adds 16 bytes, so there are never fewer than 24 characters of data. */
const MIN_DATA = 24;

/**
 * Is this an encrypted letter? Looks at the beginning, the end and samples in between instead of parsing
 * up to 8 MB (the free plan has 10 ms of computing time). Keeps this from being a place for any file.
 */
export function isSealed(b: Uint8Array): boolean {
  const end = b.length - 2;
  const len = end - HEAD_LEN;
  if (len < MIN_DATA || len % 4) return false;
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (!HEAD.test(text(0, HEAD_LEN))) return false;
  if (!/^[A-Za-z0-9+/]{2}(?:==|[A-Za-z0-9+/][A-Za-z0-9+/=])"\}$/.test(text(end - 4, b.length))) return false;
  const step = Math.max(1, Math.floor((len - 4) / 4096));
  for (let i = HEAD_LEN; i < end - 4; i += step) {
    const c = b[i];
    const base64 = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 47 && c <= 57) || c === 43;
    if (!base64) return false;
  }
  return true;
}
