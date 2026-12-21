// Copy to src/site.local.ts and fill in your own values. site.local.ts is gitignored.
import type { SiteConfig } from './site.config';

const local: Partial<SiteConfig> = {
  publicOrigin: 'https://example.com',
  recipients: ['Anna', 'Ben', 'Clara'],
  signature: 'Frohe Weihnachten – Alex',
};

export default local;
