/**
 * Personal settings. The defaults below are examples; put your real values in
 * `src/site.local.ts` (copy `site.local.example.ts`). That file is gitignored,
 * so names and your domain never end up in the repository.
 */
export interface SiteConfig {
  /** Origin of the published site, e.g. 'https://example.com'. Empty = whatever origin the page runs on. */
  publicOrigin: string;
  /** People shown as ready-made entries on the write page. */
  recipients: string[];
  /** Line under every letter. */
  signature: string;
}

const defaults: SiteConfig = {
  publicOrigin: '',
  recipients: ['Anna', 'Ben', 'Clara'],
  signature: 'Frohe Weihnachten',
};

const local = import.meta.glob<{ default: Partial<SiteConfig> }>('./site.local.ts', { eager: true });

export const SITE: SiteConfig = { ...defaults, ...Object.values(local)[0]?.default };
