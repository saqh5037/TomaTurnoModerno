import { mkdtemp, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  contentTypeForStoredFile, ensureMediaDirs, resolveMediaRoot, resolveStoredFile, statStoredFile
} from "../lib/screenContent/storage.js";

const hash = "abcdef0123456789abcdef0123456789";
const name = hash + ".jpg";
const original = process.env.SCREEN_MEDIA_DIR;
let root;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "screen-content-storage-"));
});

afterEach(async () => {
  if (original === undefined) delete process.env.SCREEN_MEDIA_DIR;
  else process.env.SCREEN_MEDIA_DIR = original;
  await rm(root, { recursive: true, force: true });
});

test("resolves the external default path", () => {
  delete process.env.SCREEN_MEDIA_DIR;
  expect(resolveMediaRoot()).toBe(path.resolve(process.cwd(), "..", "toma-turno-media", "screen"));
});

test("supports an absolute override and rejects relative and in-checkout paths", () => {
  process.env.SCREEN_MEDIA_DIR = root;
  expect(resolveMediaRoot()).toBe(root);
  process.env.SCREEN_MEDIA_DIR = "../media";
  expect(resolveMediaRoot).toThrow("must be absolute");
  process.env.SCREEN_MEDIA_DIR = path.join(process.cwd(), "media");
  expect(resolveMediaRoot).toThrow("outside the app checkout");
});

test("rejects an external symlink that resolves inside the checkout", async () => {
  const alias = path.join(root, "checkout");
  await symlink(process.cwd(), alias);
  process.env.SCREEN_MEDIA_DIR = path.join(alias, "uncreated-media");
  expect(resolveMediaRoot).toThrow("outside the app checkout");
});

test.each([
  "../x", "/" + name, "%2f" + name, "..%5c" + name, hash.toUpperCase() + ".jpg", hash + ".gif", name + "\n"
])("rejects invalid filename %p", (invalid) => {
  expect(resolveStoredFile(invalid, root)).toBeNull();
});

test("creates the layout and returns regular-file metadata, not symlinks", async () => {
  const nested = path.join(root, "media");
  await ensureMediaDirs(nested);
  await ensureMediaDirs(nested);
  for (const dir of [nested, path.join(nested, ".incoming"), path.join(nested, "trash")]) {
    expect((await stat(dir)).isDirectory()).toBe(true);
  }
  const storedPath = path.join(nested, name);
  expect(resolveStoredFile(name, nested)).toBe(storedPath);
  expect(await statStoredFile(name, nested)).toBeNull();
  await symlink(nested, storedPath);
  expect(await statStoredFile(name, nested)).toBeNull();
  await rm(storedPath);
  await writeFile(storedPath, "abc");
  const { mtimeMs } = await stat(storedPath);
  expect(await statStoredFile(name, nested)).toEqual({ path: storedPath, size: 3, mtimeMs });
});

test.each([
  ["jpg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"], ["mp4", "video/mp4"], ["gif", null]
])("looks up %s", (ext, type) => {
  expect(contentTypeForStoredFile(hash + "." + ext)).toBe(type);
});
