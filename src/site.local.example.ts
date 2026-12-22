// Copy to src/site.local.ts and fill in your own values. site.local.ts is gitignored.
import type { SiteConfig } from './site.config';

const local: Partial<SiteConfig> = {
  recipients: ['Anna', 'Ben', 'Clara'],
  signature: 'Merry Christmas – Alex',
};

export default local;
