import { bindings, defineConfig } from "cf/config";

// Everything is served under /danke/ plus /l/<code>, so it can share a domain with another site.
// Local dev reads ADMIN_PASSWORD from .dev.vars; production: set it as a secret before deploying.

export default defineConfig({
	worker: {
		name: "thanks-2026",
		compatibilityDate: "2026-12-01",
		entrypoint: "worker/index.ts",
		assets: {
			notFoundHandling: "none",
			runWorkerFirst: [
				"/l",
				"/l/*",
				"/danke/api/*",
			],
		},
		env: {
			// Real namespace id comes from LETTERS_KV_ID in .env (gitignored). Local dev doesn't need it.
			LETTERS: bindings.kv({
				id: process.env.LETTERS_KV_ID ?? "00000000000000000000000000000000",
			}),
			ADMIN_PASSWORD: bindings.secret(),
			ASSETS: bindings.assets(),
		},
	},
});
