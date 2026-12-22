/**
 * Personal settings. The defaults below are examples; put your real values in
 * `src/site.local.ts` (copy `site.local.example.ts`). That file is gitignored,
 * so names never end up in the repository.
 */
export interface SiteConfig {
  /** People shown as ready-made entries on the write page. */
  recipients: string[];
  /** Optional line under every letter (empty = none). */
  signature: string;
}

const defaults: SiteConfig = {
  recipients: ['Anna', 'Ben', 'Clara'],
  signature: '',
};

const local = import.meta.glob<{ default: Partial<SiteConfig> }>('./site.local.ts', { eager: true });

export const SITE: SiteConfig = { ...defaults, ...Object.values(local)[0]?.default };
