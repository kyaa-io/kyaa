import type { NextConfig } from "next";
import path from "node:path";
import { publicImageRemotePatterns } from "./components/fan-ui/public-image-policy";
import { gleamWidgetPaths, responseSecurityHeaders, withGleamWidget, withShortsPlayer } from "./security-headers";
import { htmlLimitedBots } from "./seo/bots";

// 환경 변수로 켜고 끄는 실험 설정은 한 객체로 합쳐 서로 덮어쓰지 않는다. 둘 다 없으면 `experimental`을 두지 않는다(기본 동작).
// NEXT_BUILD_CACHE=1: 빌드 영구 캐시 켬. NEXT_DEV_FS_CACHE=0: dev 영구 캐시(.next/dev/cache/turbopack) 끔(디스크 절약).
const experimental: NonNullable<NextConfig["experimental"]> = {
  ...(process.env.NEXT_BUILD_CACHE === "1" ? { turbopackFileSystemCacheForBuild: true } : {}),
  ...(process.env.NEXT_DEV_FS_CACHE === "0" ? { turbopackFileSystemCacheForDev: false } : {}),
};

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(Object.keys(experimental).length > 0 ? { experimental } : {}),
  ...(process.env.HOSTING_PROVIDER === "aws" ? { output: "standalone" as const, outputFileTracingRoot: path.resolve(__dirname, "../.."), cacheMaxMemorySize: 0, typescript: { tsconfigPath: "tsconfig.aws.json", ignoreBuildErrors: process.env.KYAA_AWS_BUILD_PHASE === "bundle" } } : {}),
  htmlLimitedBots,
  images: {
    remotePatterns: [...publicImageRemotePatterns],
    qualities: [75, 90],
  },
  poweredByHeader: false,
  typedRoutes: true,
  serverExternalPackages: ["ffmpeg-static", "ffprobe-static"],
  // Sharp 0.35 moved its entry point; Next 16's native dependency tracing
  // misses libvips. Include the installed runtime assets for avatar routes
  // and the link-preview cards that convert WebP creator photos.
  outputFileTracingIncludes: {
    "/share/**": ["../../node_modules/@img/sharp-libvips-*/**/*"],
    "/api/content-assets/**": ["../../node_modules/@img/sharp-libvips-*/**/*"],
    "/api/me/avatar": ["../../node_modules/@img/sharp-libvips-*/**/*"],
    "/api/me/avatar/**": ["../../node_modules/@img/sharp-libvips-*/**/*"],
    "/api/me/media/**": [
      "../../node_modules/@img/sharp-libvips-*/**/*",
      "../../node_modules/ffmpeg-static/ffmpeg",
      `../../node_modules/ffprobe-static/bin/${process.platform}/${process.arch}/ffprobe`,
    ],
    "/api/internal/media/**": [
      "../../node_modules/@img/sharp-libvips-*/**/*",
      "../../node_modules/ffmpeg-static/ffmpeg",
      `../../node_modules/ffprobe-static/bin/${process.platform}/${process.arch}/ffprobe`,
    ],
  },
  async headers() {
    return [
      ...(process.env.HOSTING_PROVIDER === "aws" ? [{
        // Official notice pictures set their own header (server/mobile-media/routes.ts): public ones may stay in the reader's browser.
        source: "/api/:path((?!public/notice-media/).*)",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      }] : []),
      {
        source: "/:path((?!connect/instagram/).*)",
        headers: responseSecurityHeaders,
      },
      {
        source: "/admin/wave-stage",
        // The paired Mac host uses an ephemeral port and accepts only its source token and this origin.
        headers: responseSecurityHeaders.map((header) => header.key === "Content-Security-Policy"
          ? { ...header, value: header.value.replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*/source") }
          : header),
      },
      {
        source: "/shorts",
        headers: responseSecurityHeaders.map(header => header.key === "Content-Security-Policy"
          ? { ...header, value: withShortsPlayer(header.value) } : header),
      },
      // The Gleam widget's script and entry frame (X-GLEAM-1116) open only on the event page that shows it.
      ...[...gleamWidgetPaths].map((source) => ({
        source,
        headers: responseSecurityHeaders.map((header) => header.key === "Content-Security-Policy"
          ? { ...header, value: withGleamWidget(header.value) }
          : header),
      })),
      {
        // Checked-in artwork is not cached by CloudFront (default behavior), so every revisit reached the app task.
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
      },
      {
        // Font files were re-downloaded on every visit (max-age=0). A changed font ships under a new file name.
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
      ...["/images/:path*", "/share/:path*", "/kyaa-app-icon-512.png"].map((source) => ({
        source,
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      })),
      {
        source: "/go/:code",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/_next/image",
        // Embed only known public artwork; optimizer URLs for private resources stay isolated.
        has: [{ type: "query", key: "url",
          value: `(?:(?:/(?:images|share)/|https://(?:${publicImageRemotePatterns.map(({ hostname, pathname }) => `${hostname.replaceAll(".", "\\.")}${pathname.slice(0, -2)}`).join("|")}))(?!.*\\.\\.)[A-Za-z0-9/_.-]+|/kyaa-app-icon-512\\.png)` }],
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      },
      {
        // OAuth flow documents supply their own hashed-style, script-free CSP.
        // A second global form-action 'self' would block their external 303.
        source: "/connect/instagram/:path+",
        headers: [
          ...responseSecurityHeaders.filter((header) => !["Content-Security-Policy", "Referrer-Policy"].includes(header.key)),
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://www.instagram.com; base-uri 'none'; frame-ancestors 'none'" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/kyaa-wave/staff", destination: "/connect/kyaa-wave/staff", permanent: true },
      { source: "/kyaa-wave", destination: "/connect/kyaa-wave", permanent: true },
      { source: "/byus-day", destination: "/connect/kyaa-wave", permanent: true },
      { source: "/connect/byus-day", destination: "/connect/kyaa-wave", permanent: true },
      {
        source: "/live/elina-nualeaf-live/:path*",
        destination: "/live/elina-byus-live/:path*",
        permanent: true,
      },
      {
        source: "/live/changha-nualeaf-live/:path*",
        destination: "/live/changha-byus-live/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
