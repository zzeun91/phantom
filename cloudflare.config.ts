import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "phantom",
    compatibilityDate: "2026-12-29",
    entrypoint,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      DB: bindings.d1({
        name: "phantom",
        id: "baec274c-c046-412f-bcef-687fcf17436d",
      }),
    },
  },
});
