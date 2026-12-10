import { realpathSync } from "node:fs";
import { lstat, mkdir } from "node:fs/promises";
import path from "node:path";
import { SCREEN_CONTENT_MEDIA_TYPES, STORED_FILE_NAME_PATTERN } from "./contracts.js";

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." &&
    !relative.startsWith(".." + path.sep));
}

function assertOutsideCheckout(root) {
  const cwd = process.cwd();
  const checkout = realpathSync(cwd);
  let ancestor = root;
  while (true) {
    try {
      const canonical = path.resolve(realpathSync(ancestor), path.relative(ancestor, root));
      if (!isWithin(cwd, root) && !isWithin(checkout, canonical)) return;
      throw new Error("Media directory must be outside the app checkout");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      ancestor = path.dirname(ancestor);
    }
  }
}

/** Resolve the deployment-owned media directory, separate from the app checkout. */
export function resolveMediaRoot() {
  const cwd = process.cwd();
  const configured = process.env.SCREEN_MEDIA_DIR;
  if (configured !== undefined && !path.isAbsolute(configured)) {
    throw new Error("SCREEN_MEDIA_DIR must be absolute");
  }
  const root = configured === undefined
    ? path.resolve(cwd, "..", "toma-turno-media", "screen")
    : path.resolve(configured);
  assertOutsideCheckout(root);
  return root;
}

/** Resolve a content-addressed filename, not a user-supplied path. */
export function resolveStoredFile(fileName, root) {
  if (typeof fileName !== "string" || !STORED_FILE_NAME_PATTERN.test(fileName)) return null;
  const base = path.resolve(root ?? resolveMediaRoot());
  const candidate = path.resolve(base, fileName);
  return path.dirname(candidate) === base ? candidate : null;
}

/** Create the permanent, staging and trash directories, returning the root. */
export async function ensureMediaDirs(root = resolveMediaRoot()) {
  const absoluteRoot = path.resolve(root);
  assertOutsideCheckout(absoluteRoot);
  await mkdir(absoluteRoot, { recursive: true });
  await Promise.all([".incoming", "trash"].map((dir) => mkdir(path.join(absoluteRoot, dir), { recursive: true })));
  return absoluteRoot;
}

/** Return metadata only for existing regular files, never for symlinks. */
export async function statStoredFile(fileName, root) {
  const storedPath = resolveStoredFile(fileName, root);
  if (!storedPath) return null;
  try {
    const stat = await lstat(storedPath);
    return stat.isFile() ? { path: storedPath, size: stat.size, mtimeMs: stat.mtimeMs } : null;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

/** Look up the MIME type by extension using the shared allowlist. */
export function contentTypeForStoredFile(fileName) {
  const ext = path.extname(fileName).slice(1);
  return Object.entries(SCREEN_CONTENT_MEDIA_TYPES).find(([, type]) => type.ext === ext)?.[0] ?? null;
}
