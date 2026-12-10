import { requireAdminOrSupervisor } from "../auth/bearerAuth.js";
import { SCREEN_CONTENT_LIMITS, validateItemPatch } from "./contracts.js";
import { createAdminRepo, invalidId, isItemId } from "./adminRepo.js";
import { resolveMediaRoot } from "./storage.js";
import { discardStored, publishIncoming, receiveUpload, removeIncoming } from "./uploadPipeline.js";
import { fail, ok } from "./adminResult.js";

const statuses = {
  NOT_FOUND: 404,
  UPLOAD_IN_PROGRESS: 409, DUPLICATE_FILE: 409, STALE_LIST: 409, WRITE_CONFLICT: 409,
  TOO_LARGE: 413, TOO_LONG: 413,
  UNSUPPORTED_TYPE: 415, TYPE_MISMATCH: 415, UNSUPPORTED_CODEC: 415, UNKNOWN_DURATION: 415
};

// Serialize the short disk/DB transitions, not the upload body reception.
const media = globalThis[Symbol.for("screenContent.adminMediaMutation")] ??= { pending: Promise.resolve() };
function withMediaMutation(operation) {
  const result = media.pending.then(operation);
  media.pending = result.catch(() => {});
  return result;
}

async function parseId(context) {
  const { id } = await context.params;
  return typeof id === "string" && /^[0-9]+$/.test(id) && isItemId(Number(id)) ? Number(id) : null;
}

const invalidBody = () => fail("INVALID_BODY", "El cuerpo debe contener JSON válido");
async function readJson(request) {
  try {
    return ok(await request.json());
  } catch (error) {
    if (error instanceof SyntaxError) return invalidBody();
    throw error;
  }
}

function uploadMetadata(headers) {
  let originalName;
  try {
    originalName = decodeURIComponent(headers.get("X-File-Name") ?? "")
      .replace(/[\\/\u0000-\u001f\u007f]/g, "").trim().slice(0, 255).trimEnd();
  } catch {
    return fail("INVALID_FILE_NAME", "El nombre del archivo no es válido");
  }
  if (!originalName || originalName === "." || originalName === "..") {
    return fail("INVALID_FILE_NAME", "El nombre del archivo es obligatorio");
  }

  let title;
  try {
    const header = headers.get("X-Title");
    title = header === null
      ? (originalName.replace(/\.[^.]+$/, "").trim() || originalName).slice(0, SCREEN_CONTENT_LIMITS.titleMaxLength)
      : decodeURIComponent(header);
  } catch {
    return fail("INVALID_TITLE", "El título no es válido");
  }
  if (title.includes("\u0000")) return fail("INVALID_TITLE", "El título no es válido");
  const checked = validateItemPatch({ title });
  return checked.ok ? ok({ originalName, title: checked.value.title }) : checked;
}

async function trashIfUnreferenced(prisma, fileName, root) {
  try {
    const item = await prisma.screenContentItem.findUnique({ where: { fileName } });
    if (!item) await discardStored(fileName, root);
  } catch (error) {
    // The database and audit already committed. Keep the orphan rather than
    // reporting a failed mutation that the caller might retry.
    console.error("[Screen Content Admin] Could not move unreferenced media to trash:", error);
  }
}

export function createAdminHandlers(prisma, { mediaRoot = resolveMediaRoot } = {}) {
  function route(operation, { raw = false, successStatus = 200 } = {}) {
    return async (request, context) => {
      const headers = { "Cache-Control": "no-store" };
      if (raw) headers["X-Content-Type-Options"] = "nosniff";
      const respond = (body, status) => Response.json(body, { status, headers });

      try {
        const auth = requireAdminOrSupervisor(request);
        if (auth.error) return respond({ success: false, error: auth.error.message }, auth.error.status);
        const result = await operation({
          request, context, userId: auth.decoded.userId, repo: createAdminRepo(prisma, { request })
        });
        return result.ok
          ? respond({ success: true, data: result.value }, successStatus)
          : respond({ success: false, error: result.error, code: result.code }, statuses[result.code] ?? 400);
      } catch (error) {
        console.error("[Screen Content Admin] Error:", error);
        return respond({ success: false, error: "No se pudo completar la operación" }, 500);
      }
    };
  }

  async function upload({ request, context, userId, repo }, replace) {
    const id = replace ? await parseId(context) : null;
    if (replace && id === null) return invalidId();
    const metadata = uploadMetadata(request.headers);
    if (!metadata.ok) return metadata;
    const root = mediaRoot();
    const received = await receiveUpload({
      body: request.body, declaredType: request.headers.get("Content-Type"),
      contentLength: request.headers.get("Content-Length"), root, signal: request.signal
    });
    if (!received.ok) return received;
    const file = received.value;

    try {
      return await withMediaMutation(async () => {
        request.signal?.throwIfAborted();
        const options = {
          ...metadata.value, userId, publish: () => publishIncoming(file.incomingPath, file.fileName, root)
        };
        const result = replace
          ? await repo.replaceItemFile(id, file, options)
          : await repo.createItem(file, options);
        if (!result.ok) return result;
        if (!replace) return ok({ item: result.value, warnings: file.warnings });

        const { item, previousFileName } = result.value;
        if (previousFileName !== item.fileName) await trashIfUnreferenced(prisma, previousFileName, root);
        return ok({ item, warnings: file.warnings });
      });
    } finally {
      await removeIncoming(file.incomingPath);
    }
  }

  return {
    list: route(async ({ repo }) => {
      const [items, config] = await Promise.all([repo.listItems(), repo.readConfig()]);
      return ok({ items, config });
    }),
    upload: route((args) => upload(args, false), { raw: true, successStatus: 201 }),
    replace: route((args) => upload(args, true), { raw: true }),

    patch: route(async ({ request, context, repo, userId }) => {
      const id = await parseId(context);
      if (id === null) return invalidId();
      const body = await readJson(request);
      return body.ok ? repo.patchItem(id, body.value, userId) : body;
    }),

    delete: route(async ({ context, repo, userId }) => {
      const id = await parseId(context);
      if (id === null) return invalidId();
      const root = mediaRoot();
      return withMediaMutation(async () => {
        const result = await repo.deleteItem(id, userId);
        if (result.ok) await trashIfUnreferenced(prisma, result.value.fileName, root);
        return result.ok ? ok({ id }) : result;
      });
    }),

    reorder: route(async ({ request, repo, userId }) => {
      const body = await readJson(request);
      if (!body.ok) return body;
      const { value } = body;
      if (!value || Object.keys(value).length !== 1 || !Array.isArray(value.ids)) return invalidBody();
      if (!value.ids.every(isItemId)) return invalidId();
      return repo.reorderItems(value.ids, userId);
    }),

    readConfig: route(async ({ repo }) => ok(await repo.readConfig())),
    saveConfig: route(async ({ request, repo, userId }) => {
      const body = await readJson(request);
      return body.ok ? repo.saveConfig(body.value, userId) : body;
    })
  };
}
