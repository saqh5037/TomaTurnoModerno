/**
 * Pins which paths run through middleware.ts, compiling the static `config.matcher`
 * with the same Next.js functions the server uses.
 *
 * Why: in Next 15.0.3 a non-GET request that matches the middleware has its whole body
 * buffered in memory before the route handler runs (server/body-streams.js). Large
 * screen-content uploads and streamed media must therefore never match, while every
 * other path keeps the previous behavior (rate limit on /api/*, security headers).
 */
import { getMiddlewareMatchers } from "next/dist/build/analysis/get-page-static-info";
import { getMiddlewareRouteMatcher } from "next/dist/shared/lib/router/utils/middleware-route-matcher";
import { config } from "../middleware";

const PREVIOUS_MATCHER = ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico).*)"];

function compile(matcher) {
  const matchers = getMiddlewareMatchers(matcher, {});
  matchers.forEach((m) => expect(typeof m.regexp).toBe("string"));
  const match = getMiddlewareRouteMatcher(matchers);
  return (pathname) => match(pathname, {}, {});
}

const runsMiddleware = compile(config.matcher);
const previouslyRan = compile(PREVIOUS_MATCHER);

const BYPASSED = [
  "/api/admin/screen-content/upload",
  "/api/admin/screen-content/upload/",
  "/api/admin/screen-content/12/replace",
  "/api/admin/screen-content/12/replace/",
  "/media/screen/0123456789abcdef0123456789abcdef.mp4",
  "/media/screen/0123456789abcdef0123456789abcdef.webp",
  "/media/"
];

const UNCHANGED = [
  "/",
  "/login",
  "/turns/queue",
  "/turns/queue-v2",
  "/admin/screen-content",
  "/api",
  "/api/",
  "/api/auth/login",
  "/api/queue/list",
  "/api/tts/announce",
  "/api/admin/pause-calling",
  "/api/admin/screen-content",
  "/api/admin/screen-content/12",
  "/api/admin/screen-content/order",
  "/api/admin/screen-content/config",
  "/api/admin/screen-content/uploads",
  "/api/admin/screen-content/upload-status",
  "/api/admin/screen-content/12/replacement",
  "/api/admin/screen-content/12/replace/extra",
  "/api/screen-content/playlist",
  "/media",
  "/mediateca",
  "/favicon.ico",
  "/_next/static/chunks/main.js",
  "/_next/image",
  "/images/logo.png"
];

describe("middleware matcher", () => {
  test.each(BYPASSED)("%s does not run middleware", (pathname) => {
    expect(runsMiddleware(pathname)).toBe(false);
  });

  test.each(UNCHANGED)("%s keeps its previous middleware behavior", (pathname) => {
    expect(runsMiddleware(pathname)).toBe(previouslyRan(pathname));
  });

  test("every other API route still runs middleware (rate limit)", () => {
    for (const pathname of UNCHANGED.filter((p) => p.startsWith("/api"))) {
      expect(runsMiddleware(pathname)).toBe(true);
    }
  });

  test("pages still run middleware (security headers)", () => {
    for (const pathname of ["/", "/login", "/turns/queue-v2", "/admin/screen-content"]) {
      expect(runsMiddleware(pathname)).toBe(true);
    }
  });

  test("static assets stay excluded", () => {
    expect(runsMiddleware("/_next/static/chunks/main.js")).toBe(false);
    expect(runsMiddleware("/favicon.ico")).toBe(false);
  });
});
