import { writeAudit } from "../auth/bearerAuth.js";
import {
  SCREEN_CONTENT_CONFIG_KEY, normalizeOrder, parseScreenContentConfig,
  validateItemPatch, validateScreenContentConfig
} from "./contracts.js";
import { fail, ok } from "./adminResult.js";

const orderBy = [{ sortOrder: "asc" }, { id: "asc" }];
const configWhere = { key: SCREEN_CONTENT_CONFIG_KEY };
const notFound = () => fail("NOT_FOUND", "No se encontró el contenido");
const duplicate = () => fail("DUPLICATE_FILE", "El archivo ya está registrado");
export const invalidId = () => fail("INVALID_ID", "El identificador no es válido");
export const isItemId = (id) => Number.isInteger(id) && id > 0 && id <= 2147483647;

function fileFields(upload, originalName, userId) {
  const { fileName, mimeType, sizeBytes, sha256, durationMs } = upload;
  return { fileName, originalName, mimeType, sizeBytes, sha256, durationMs, updatedBy: userId };
}

function audit(client, request, userId, action, entity, entityId, oldValue, newValue) {
  // Dates in returned rows are converted to JSON strings before writing snapshots.
  // Omit absent snapshots rather than sending an ambiguous top-level JSON null.
  return writeAudit(client, {
    request, userId, action, entity, entityId,
    oldValue: oldValue === undefined ? undefined : JSON.parse(JSON.stringify(oldValue)),
    newValue: newValue === undefined ? undefined : JSON.parse(JSON.stringify(newValue))
  });
}

export function createAdminRepo(prisma, { request } = {}) {
  const listItems = (client = prisma) => client.screenContentItem.findMany({ orderBy });
  async function readConfig(client = prisma) {
    const state = await client.systemState.findUnique({ where: configWhere, select: { value: true } });
    return parseScreenContentConfig(state?.value);
  }

  async function transaction(operation, { fileWrite = false, conflict } = {}) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: "Serializable" });
    } catch (error) {
      if (fileWrite && error.code === "P2002") return duplicate();
      if (error.code === "P2034") {
        return conflict ?? fail("WRITE_CONFLICT", "Hubo un cambio simultáneo; recarga e intenta de nuevo");
      }
      throw error;
    }
  }

  function mutateItem(id, operation) {
    if (!isItemId(id)) return invalidId();
    return transaction(async (tx) => {
      const old = await tx.screenContentItem.findUnique({ where: { id } });
      return old ? operation(tx, old) : notFound();
    });
  }

  return {
    listItems,
    readConfig,
    async createItem(upload, { title, originalName, userId, publish }) {
      const validated = validateItemPatch({ title });
      if (!validated.ok) return validated;
      return transaction(async (tx) => {
        const items = tx.screenContentItem;
        if (await items.findUnique({ where: { fileName: upload.fileName } })) return duplicate();
        const { _max } = await items.aggregate({ _max: { sortOrder: true } });
        const item = await items.create({
          data: {
            ...fileFields(upload, originalName, userId), title: validated.value.title, kind: upload.kind,
            sortOrder: (_max.sortOrder ?? -1) + 1, active: false, createdBy: userId
          }
        });
        await audit(tx, request, userId, "CREATE", "ScreenContentItem", item.id, undefined, item);
        // Publish before commit: a disk failure must not leave a broken database reference.
        await publish?.();
        return ok(item);
      }, { fileWrite: true });
    },

    async replaceItemFile(id, upload, { originalName, userId, publish }) {
      if (!isItemId(id)) return invalidId();
      return transaction(async (tx) => {
        const items = tx.screenContentItem;
        const where = { id };
        const old = await items.findUnique({ where });
        if (!old) return notFound();
        if (old.kind !== upload.kind) return fail("KIND_MISMATCH", "El archivo debe ser del mismo tipo de contenido");
        const duplicateRow = await items.findUnique({ where: { fileName: upload.fileName } });
        if (duplicateRow && duplicateRow.id !== id) return duplicate();
        const item = await items.update({
          where, data: { ...fileFields(upload, originalName, userId), width: null, height: null }
        });
        await audit(tx, request, userId, "REPLACE_FILE", "ScreenContentItem", id, old, item);
        await publish?.();
        return ok({ item, previousFileName: old.fileName });
      }, { fileWrite: true });
    },

    async patchItem(id, patch, userId) {
      if (!isItemId(id)) return invalidId();
      const checked = validateItemPatch(patch);
      if (!checked.ok) return checked;
      return mutateItem(id, async (tx, old) => {
        const item = await tx.screenContentItem.update({
          where: { id }, data: { ...checked.value, updatedBy: userId }
        });
        await audit(tx, request, userId, "UPDATE", "ScreenContentItem", id, old, item);
        return ok(item);
      });
    },

    async deleteItem(id, userId) {
      return mutateItem(id, async (tx, old) => {
        await tx.screenContentItem.delete({ where: { id } });
        await audit(tx, request, userId, "DELETE", "ScreenContentItem", id, old, undefined);
        return ok(old);
      });
    },

    async reorderItems(ids, userId) {
      const stale = fail("STALE_LIST", "La lista cambió mientras la editabas; recarga e intenta de nuevo");
      return transaction(async (tx) => {
        const old = (await listItems(tx)).map(({ id, sortOrder }) => ({ id, sortOrder }));
        const checked = normalizeOrder(old.map(({ id }) => id), ids);
        if (!checked.ok) return checked;
        for (const { id, sortOrder } of checked.value) {
          await tx.screenContentItem.update({ where: { id }, data: { sortOrder, updatedBy: userId } });
        }
        await audit(tx, request, userId, "REORDER", "ScreenContentItem", null, old, checked.value);
        return ok(checked.value);
      }, { conflict: stale });
    },

    async saveConfig(input, userId) {
      return transaction(async (tx) => {
        const current = await readConfig(tx);
        const checked = validateScreenContentConfig(input, current);
        if (!checked.ok) return checked;
        const data = { value: JSON.stringify(checked.value), updatedBy: userId };
        const state = await tx.systemState.upsert({
          where: configWhere, create: { ...configWhere, ...data }, update: data
        });
        await audit(tx, request, userId, "UPDATE", "ScreenContentConfig", state.id, current, checked.value);
        return checked;
      });
    }
  };
}
