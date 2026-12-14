import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/shared/i18n/request.ts");

const nextConfig: NextConfig = {
  typedRoutes: true,
  experimental: {
    // Avoids loopback TCP child-process EACCES under Windows firewalls/sandboxes on Node 26.
    turbopackPluginRuntimeStrategy: "forceWorkerThreads",
    serverActions: {
      bodySizeLimit: "3mb",
    },
  },
};

export default withNextIntl(nextConfig);
