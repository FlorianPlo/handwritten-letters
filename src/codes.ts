const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * The code is the only key to a letter (it names and decrypts the file), so it has to be
 * unguessable: 16 random characters ≈ 79 bits, prefixed with the readable slug.
 */
export function newCode(slug: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${slug}-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
}

export const PIN_RE = /^\d{6}$/;

/** Six random digits the recipient has to type. Always made here: people would choose birthdays. */
export function newPin(): string {
  const n = new Uint32Array(1);
  do crypto.getRandomValues(n);
  while (n[0] >= 4_294_000_000); // every number equally likely
  return String(n[0] % 1_000_000).padStart(6, '0');
}
export const showPin = (pin: string) => `${pin.slice(0, 3)} ${pin.slice(3)}`;

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'letter'
  );
}

export const CODE_RE = /^[a-z0-9-]{3,80}$/;
