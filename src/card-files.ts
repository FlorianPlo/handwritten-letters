/** Addresses of all card pictures. A letter saved as a file brings its own picture instead (letter/card-files.ts). */
export const files: Record<string, string> = import.meta.glob<string>('./cards/*.webp', { eager: true, query: '?url', import: 'default' });
