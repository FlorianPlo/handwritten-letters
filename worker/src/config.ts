/** Everything that decides how much, how often and how long. */
export const MAX_LETTER_BYTES = 8 * 1024 * 1024;
export const MAX_REPORT_BYTES = 8 * 1024;

/** Per person (IP address) and UTC day. Every attempt counts, also a failed one. */
export const UPLOADS_PER_MINUTE = 5;
export const UPLOADS_PER_DAY = 20;
export const REPORTS_PER_DAY = 5;
/** All uploads of everybody together, per UTC day. The variable DAILY_BYTES overrides it. */
export const DAILY_BYTES = 2 * 1024 ** 3;

/** Wrong digits in a row, then the letter stays shut until the sender uploads it again. 6 digits only hold because of this. */
export const PIN_TRIES = 10;

const DAY = 24 * 60 * 60 * 1000;
/** Counted from the last upload. */
export const LETTER_LIFE = 365 * DAY;
export const REPORT_LIFE = 90 * DAY;
/** How many expired objects one cron run deletes (the free plan allows 1000 calls to R2 per run). */
export const CLEAN_BATCH = 200;

/** Shorter admin tokens are treated as not set. */
export const MIN_ADMIN_TOKEN = 24;

export const REASONS = ['illegal', 'harassment', 'privacy', 'spam', 'other'];
