import { DurableObject } from 'cloudflare:workers';
import { REPORTS_PER_DAY, UPLOADS_PER_DAY, UPLOADS_PER_MINUTE } from './config';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Counts uploads and reports, one instance for the whole service. Letters with 6 digits have an instance
 * each, which only counts wrong tries (see `tryPin`).
 * Nothing in the shared one outlives the UTC day: people are stored as a hash with a random salt, and the
 * salt is deleted together with the counts, so afterwards nobody can tell whose hash it was.
 */
export class Limits extends DurableObject {
  private sql = this.ctx.storage.sql;

  /** Counts one attempt. Returns 0 if it is allowed, otherwise the seconds to wait. */
  async take(person: string, kind: 'upload' | 'report', bytes: number, dailyBytes: number): Promise<number> {
    const now = Date.now();
    const day = Math.floor(now / DAY);
    const minute = Math.floor(now / 60_000);
    const untilTomorrow = Math.ceil(((day + 1) * DAY - now) / 1000);
    const salt = await this.saltFor(day);
    const who = await hash(`${salt}|${person}`);

    // From here on there is no await, so two requests can't both take the last free place.
    const one = (q: string, ...args: (string | number)[]) => Number(this.sql.exec(q, ...args).one().n);
    const today = one('SELECT coalesce(sum(n), 0) AS n FROM hits WHERE who = ? AND kind = ?', who, kind);
    if (today >= (kind === 'upload' ? UPLOADS_PER_DAY : REPORTS_PER_DAY)) return untilTomorrow;
    if (kind === 'upload') {
      const lately = one('SELECT coalesce(sum(n), 0) AS n FROM hits WHERE who = ? AND kind = ? AND minute = ?', who, kind, minute);
      if (lately >= UPLOADS_PER_MINUTE) return Math.ceil(((minute + 1) * 60_000 - now) / 1000);
    }
    if (one('SELECT bytes AS n FROM day') + bytes > dailyBytes) return untilTomorrow;
    this.sql.exec('INSERT INTO hits VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', who, kind, minute);
    this.sql.exec('UPDATE day SET bytes = bytes + ?', bytes);
    return 0;
  }

  /** Today's random salt. A new day starts from nothing, also if the alarm is late. */
  private async saltFor(day: number): Promise<string> {
    this.sql.exec('CREATE TABLE IF NOT EXISTS day (day INTEGER, salt TEXT, bytes INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS hits (who TEXT, kind TEXT, minute INTEGER, n INTEGER, PRIMARY KEY (who, kind, minute))');
    const row = this.sql.exec('SELECT day, salt FROM day').toArray()[0];
    if (row?.day === day) return String(row.salt);
    this.sql.exec('DELETE FROM day');
    this.sql.exec('DELETE FROM hits');
    const salt = crypto.randomUUID() + crypto.randomUUID();
    this.sql.exec('INSERT INTO day VALUES (?, ?, 0)', day, salt);
    await this.ctx.storage.setAlarm((day + 1) * DAY);
    return salt;
  }

  /**
   * Takes one try at the digits of this letter, before they are compared, so that many requests at once
   * don't get more. Returns how many are left after this one, or -1 if there was none.
   */
  async tryPin(max: number, expiresAt: number): Promise<number> {
    this.sql.exec('CREATE TABLE IF NOT EXISTS tries (n INTEGER)');
    const n = Number(this.sql.exec('SELECT count(*) AS n FROM tries').one().n);
    if (n >= max) return -1;
    this.sql.exec('INSERT INTO tries VALUES (1)');
    if (!n) await this.ctx.storage.setAlarm(expiresAt);
    return max - n - 1;
  }

  /** The digits were right, or the letter is new or gone. */
  async forgetTries(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

async function hash(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
