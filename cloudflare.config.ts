import { defineConfig } from "cf/config";

export default defineConfig({
  accountId: "2fbad807bbbe719d9617d4a7c0e60f27",
  worker: {
    name: "coachliz-fitness",
    compatibilityDate: "2026-12-06",
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "none",
    },
    domains: ["coachliz.fitness", "www.coachliz.fitness"],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
