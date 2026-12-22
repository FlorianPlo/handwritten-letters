// Copy to src/site.local.ts and fill in your own values. site.local.ts is gitignored.
import type { SiteConfig } from './site.config';

const local: Partial<SiteConfig> = {
  recipients: ['Anna', 'Ben', 'Clara'],
  // Optional line under every letter, e.g. your name.
  signature: '',
};

export default local;
