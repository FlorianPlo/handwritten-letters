const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * The code is the only key to a letter (it names and decrypts the file), so it has to be
 * unguessable: 16 random characters ≈ 79 bits, prefixed with the readable slug.
 */
export function newCode(slug: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `${slug}-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
}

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
