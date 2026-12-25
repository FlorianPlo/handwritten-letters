/**
 * Personal settings. By default the write page starts with one empty letter; put your own values in
 * `src/site.local.ts` (copy `site.local.example.ts`). That file is gitignored,
 * so names never end up in the repository.
 */
export interface SiteConfig {
  /** People shown as ready-made entries on the write page. */
  recipients: string[];
}

const defaults: SiteConfig = {
  recipients: [],
};

const local = import.meta.glob<{ default: Partial<SiteConfig> }>('./site.local.ts', { eager: true });

export const SITE: SiteConfig = { ...defaults, ...Object.values(local)[0]?.default };
