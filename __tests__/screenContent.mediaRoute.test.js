import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { GET, HEAD } from "../src/app/media/screen/[file]/route.js";

const file = "abcdef0123456789abcdef0123456789.mp4";
const payload = Buffer.from([0, 1, 2, 127, 128, 255]);
const etag = `"${file}"`;
const original = process.env.SCREEN_MEDIA_DIR;
let root;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "screen-content-route-"));
  await writeFile(path.join(root, file), payload);
  process.env.SCREEN_MEDIA_DIR = root;
});

afterEach(async () => {
  if (original === undefined) delete process.env.SCREEN_MEDIA_DIR;
  else process.env.SCREEN_MEDIA_DIR = original;
  await rm(root, { recursive: true, force: true });
});

function request({ method = "GET", headers, name = file } = {}) {
  const handler = method === "HEAD" ? HEAD : GET;
  return handler(new Request(`http://localhost/media/screen/${file}`, { method, headers }), {
    params: Promise.resolve({ file: name })
  });
}

function expectMediaHeaders(response) {
  expect(response.headers.get("Accept-Ranges")).toBe("bytes");
  expect(response.headers.get("Content-Type")).toBe("video/mp4");
  expect(response.headers.get("ETag")).toBe(etag);
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
}

test("streams the full file with immutable media headers", async () => {
  const response = await request();
  expect(response.status).toBe(200);
  expectMediaHeaders(response);
  expect(response.headers.get("Content-Length")).toBe("6");
  expect(response.headers.get("Content-Range")).toBeNull();
  expect(Buffer.from(await response.arrayBuffer())).toEqual(payload);
});

test("streams exactly the requested byte range", async () => {
  const response = await request({ headers: { Range: "bytes=2-4" } });
  expect(response.status).toBe(206);
  expectMediaHeaders(response);
  expect(response.headers.get("Content-Length")).toBe("3");
  expect(response.headers.get("Content-Range")).toBe("bytes 2-4/6");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(payload.subarray(2, 5));
});

test("rejects an unsatisfiable range without a body", async () => {
  const response = await request({ headers: { Range: "bytes=6-" } });
  expect(response.status).toBe(416);
  expectMediaHeaders(response);
  expect(response.headers.get("Content-Range")).toBe("bytes */6");
  expect(response.body).toBeNull();
});

test("gives ETag revalidation priority over a range", async () => {
  const response = await request({ headers: { "If-None-Match": etag, Range: "bytes=6-" } });
  expect(response.status).toBe(304);
  expectMediaHeaders(response);
  expect(response.body).toBeNull();
});

test.each(["../secret", "abcd.mp4", "fedcba9876543210fedcba9876543210.jpg"])(
  "returns an empty 404 for invalid or missing name %s",
  async (name) => {
    const response = await request({ name });
    expect(response.status).toBe(404);
    expect(response.body).toBeNull();
  }
);

test("does not serve a symlink even when the name is valid", async () => {
  const name = "11111111111111111111111111111111.mp4";
  await symlink(path.join(root, file), path.join(root, name));
  const response = await request({ name });
  expect(response.status).toBe(404);
  expect(response.body).toBeNull();
});

test.each([[undefined, 200, "6", null], ["bytes=-2", 206, "2", "bytes 4-5/6"]])(
  "HEAD returns the GET headers for Range %p without a body",
  async (range, status, length, contentRange) => {
    const response = await request({ method: "HEAD", headers: range ? { Range: range } : undefined });
    expect(response.status).toBe(status);
    expectMediaHeaders(response);
    expect(response.headers.get("Content-Length")).toBe(length);
    expect(response.headers.get("Content-Range")).toBe(contentRange);
    expect(response.body).toBeNull();
  }
);

test("serves an empty file in full but rejects a range on it", async () => {
  await writeFile(path.join(root, file), "");
  const full = await request();
  expect(full.status).toBe(200);
  expect(full.headers.get("Content-Length")).toBe("0");
  expect(full.body).toBeNull();

  const partial = await request({ headers: { Range: "bytes=0-" } });
  expect(partial.status).toBe(416);
  expect(partial.headers.get("Content-Range")).toBe("bytes */0");
});
