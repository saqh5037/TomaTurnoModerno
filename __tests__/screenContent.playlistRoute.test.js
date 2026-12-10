import prisma from "../lib/prisma.js";
import { GET } from "../src/app/api/screen-content/playlist/route.js";

jest.mock("../lib/prisma.js", () => ({
  __esModule: true,
  default: {
    systemState: { findUnique: jest.fn() },
    screenContentItem: { findMany: jest.fn() }
  }
}));

const request = (headers) => new Request("http://localhost/api/screen-content/playlist", { headers });

beforeEach(() => {
  prisma.systemState.findUnique.mockReset().mockResolvedValue(null);
  prisma.screenContentItem.findMany.mockReset().mockResolvedValue([]);
});

test("serves an unauthenticated playlist and revalidates its ETag", async () => {
  const response = await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-cache");
  expect(await response.json()).toEqual({
    success: true,
    data: { config: { enabled: true, graceSeconds: 10 }, items: [] }
  });
  const etag = response.headers.get("ETag");
  expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
  const unchanged = await GET(request({ "If-None-Match": etag }));
  expect(unchanged.status).toBe(304);
  expect(unchanged.headers.get("ETag")).toBe(etag);
  expect(unchanged.headers.get("Cache-Control")).toBe("no-cache");
  expect(unchanged.body).toBeNull();
});

test("logs errors but excludes internal details from the public 500", async () => {
  const error = new Error("private diagnostic");
  prisma.systemState.findUnique.mockRejectedValue(error);
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      success: false,
      error: "Error al obtener la lista de reproducción"
    });
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
  } finally {
    log.mockRestore();
  }
});
