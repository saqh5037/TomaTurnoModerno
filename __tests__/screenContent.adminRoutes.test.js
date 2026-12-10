import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";
import prisma from "../lib/prisma.js";
import { createAdminRepo } from "../lib/screenContent/adminRepo.js";
import { GET as list } from "../src/app/api/admin/screen-content/route.js";
import { POST as upload } from "../src/app/api/admin/screen-content/upload/route.js";
import { POST as replace } from "../src/app/api/admin/screen-content/[id]/replace/route.js";
import { DELETE as remove, PATCH as patch } from "../src/app/api/admin/screen-content/[id]/route.js";
import { PUT as reorder } from "../src/app/api/admin/screen-content/order/route.js";
import { GET as readConfig, PUT as saveConfig } from "../src/app/api/admin/screen-content/config/route.js";

jest.mock("../lib/prisma.js", () => ({ __esModule: true, default: {} }));

const png = Buffer.from("89504e470d0a1a0a0000000000000000", "hex");
const secondPng = Buffer.concat([png, Buffer.from(" different")]);
const jpeg = Buffer.from("ffd8ff00000000000000000000000000", "hex");
const testSecret = "screen-content-test-secret";
const saved = { NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET, SCREEN_MEDIA_DIR: process.env.SCREEN_MEDIA_DIR };
const config = { enabled: true, graceSeconds: 10, defaultImageSeconds: 12 };
const context = (id = 1) => ({ params: Promise.resolve({ id: String(id) }) });
let root;
let store;

function fakePrisma(data) {
  const find = ({ where }) => data.items.find((row) => Object.entries(where).every(([key, value]) => row[key] === value));
  return {
    screenContentItem: {
      findUnique: async (query) => find(query) ?? null,
      findMany: async () => [...data.items].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
      aggregate: async () => ({ _max: { sortOrder: data.items.length ? Math.max(...data.items.map((x) => x.sortOrder)) : null } }),
      create: async ({ data: item }) => {
        const row = { id: ++data.id, imageSeconds: null, createdAt: new Date(0), ...item };
        data.items.push(row);
        return row;
      },
      update: async ({ where, data: update }) => {
        const old = find({ where });
        const row = { ...old, ...update };
        data.items[data.items.indexOf(old)] = row;
        return row;
      },
      delete: async ({ where }) => {
        const row = find({ where });
        data.items.splice(data.items.indexOf(row), 1);
        return row;
      }
    },
    systemState: {
      findUnique: async () => data.state,
      upsert: async ({ create, update }) => {
        data.state = { id: 1, ...(data.state ? { ...data.state, ...update } : create) };
        return data.state;
      }
    },
    auditLog: {
      create: async ({ data: audit }) => {
        if (data.failAudit) throw new Error("audit unavailable");
        data.audits.push(audit);
      }
    }
  };
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "screen-admin-"));
  process.env.SCREEN_MEDIA_DIR = root;
  process.env.NEXTAUTH_SECRET = testSecret;
  store = { items: [], state: null, audits: [], id: 0 };
  Object.assign(prisma, fakePrisma(store), {
    $transaction: jest.fn(async (operation) => {
      const snapshot = structuredClone(store);
      const result = await operation(fakePrisma(snapshot));
      Object.assign(store, snapshot);
      return result;
    })
  });
});
afterEach(async () => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await rm(root, { recursive: true, force: true });
});

const authorization = (role) => `Bearer ${jwt.sign({ userId: 7, role }, testSecret)}`;
function request(method = "GET", payload, headers = {}, role = "supervisor") {
  return new Request("http://localhost/api/admin/screen-content", {
    method, headers: { authorization: authorization(role), "x-forwarded-for": "192.0.2.1", ...headers },
    body: Buffer.isBuffer(payload) ? payload : (payload === undefined ? undefined : JSON.stringify(payload))
  });
}
const fileRequest = (body = png, headers) => request("POST", body, {
  "Content-Type": "image/png",
  "X-File-Name": encodeURIComponent("  fol/der\\ Lavado de manos.png  "),
  ...headers
});

async function expectData(response, status = 200) {
  expect(response.status).toBe(status);
  const json = await response.json();
  expect(json.success).toBe(true);
  return json.data;
}

async function expectCode(response, status, code) {
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ success: false, code, error: expect.any(String) });
}

test.each([
  ["list", list, false], ["upload", upload, true], ["replace", replace, true], ["patch", patch, false],
  ["delete", remove, false], ["order", reorder, false], ["read config", readConfig, false], ["save config", saveConfig, false]
])("%s denies unauthorized requests without accessing the body", async (_, handler, raw) => {
  for (const [header, status] of [[undefined, 401], [authorization("phlebotomist"), 403]]) {
    const response = await handler({
      headers: new Headers(header ? { authorization: header } : {}),
      get body() { throw new Error("Unexpected body access"); },
      json() { throw new Error("Unexpected JSON read"); }
    }, context());
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ success: false, error: expect.any(String) });
    if (raw) expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  }
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

test("admin flow uploads, lists, patches, reorders, replaces, deletes and audits", async () => {
  const first = await upload(fileRequest());
  expect(first.headers.get("X-Content-Type-Options")).toBe("nosniff");
  const { item, warnings } = await expectData(first, 201);
  expect(warnings).toEqual([]);
  expect(item).toMatchObject({
    title: "folder Lavado de manos", originalName: "folder Lavado de manos.png",
    sortOrder: 0, active: false, createdBy: 7
  });
  expect(await readFile(path.join(root, item.fileName))).toEqual(png);

  const { item: other } = await expectData(await upload(fileRequest(jpeg, {
    "Content-Type": "image/jpeg", "X-Title": encodeURIComponent("  Higiene  ")
  })), 201);
  expect(other).toMatchObject({ sortOrder: 1, title: "Higiene" });
  expect(await expectData(await list(request()))).toMatchObject({ items: [item, other], config });

  const patchBody = { title: "Updated", imageSeconds: 6, active: true };
  expect(await expectData(await patch(request("PATCH", patchBody), context(item.id)))).toMatchObject(patchBody);
  expect(await expectData(await reorder(request("PUT", { ids: [other.id, item.id] })))).toEqual([
    { id: other.id, sortOrder: 0 }, { id: item.id, sortOrder: 1 }
  ]);

  const replacement = await replace(fileRequest(secondPng), context(item.id));
  expect(replacement.headers.get("X-Content-Type-Options")).toBe("nosniff");
  const { item: updated } = await expectData(replacement);
  expect(updated).toMatchObject({ ...patchBody, id: item.id, sortOrder: 1 });
  expect(updated.fileName).not.toBe(item.fileName);
  expect(await readFile(path.join(root, updated.fileName))).toEqual(secondPng);
  await expect(readFile(path.join(root, item.fileName))).rejects.toMatchObject({ code: "ENOENT" });

  expect(await expectData(await remove(request("DELETE"), context(item.id)))).toEqual({ id: item.id });
  expect((await readdir(path.join(root, "trash"))).sort()).toHaveLength(2);
  expect(store.items.map((row) => row.id)).toEqual([other.id]);
  expect(store.audits.map(({ action }) => action)).toEqual([
    "CREATE", "CREATE", "UPDATE", "REORDER", "REPLACE_FILE", "DELETE"
  ]);
  expect(store.audits[0]).toMatchObject({
    userId: 7, entityId: item.id, ipAddress: "192.0.2.1", newValue: { fileName: item.fileName }
  });
  expect(store.audits[4]).toMatchObject({
    oldValue: { fileName: item.fileName }, newValue: { fileName: updated.fileName }
  });
  expect(store.audits[5]).toMatchObject({ oldValue: { fileName: updated.fileName } });
});

test("settings GET and PUT merge and audit changes", async () => {
  expect(await expectData(await readConfig(request()))).toEqual(config);
  const newConfig = { ...config, enabled: false };
  expect(await expectData(await saveConfig(request("PUT", { enabled: false }, {}, "admin")))).toEqual(newConfig);
  expect(await expectData(await readConfig(request()))).toEqual(newConfig);
  expect(store.audits[0]).toMatchObject({ entity: "ScreenContentConfig", oldValue: config, newValue: newConfig });
  expect(store.state.updatedBy).toBe(7);
});

test("duplicate uploads, duplicate replacements and missing replacements remove staged files", async () => {
  await expectData(await upload(fileRequest()), 201);
  await expectData(await upload(fileRequest(secondPng)), 201);
  await expectCode(await upload(fileRequest()), 409, "DUPLICATE_FILE");
  await expectCode(await replace(fileRequest(secondPng), context(1)), 409, "DUPLICATE_FILE");
  await expectCode(await replace(fileRequest(secondPng), context(50)), 404, "NOT_FOUND");
  expect(await readdir(path.join(root, ".incoming"))).toEqual([]);
  expect(store.audits).toHaveLength(2);
});

test("validates ids, patches, ordering and settings before mutation", async () => {
  await expectCode(await patch(request("PATCH", { active: true }), context("1e0")), 400, "INVALID_ID");
  await expectCode(await patch(request("PATCH", { active: true }), context(99)), 404, "NOT_FOUND");
  await expectCode(await remove(request("DELETE"), context(99)), 404, "NOT_FOUND");
  await expectCode(await patch(request("PATCH", { sortOrder: 0 }), context(1)), 400, "UNKNOWN_FIELD");
  await expectCode(await reorder(request("PUT", { ids: [1] })), 409, "STALE_LIST");
  await expectCode(await reorder(request("PUT", { ids: [1, 1] })), 400, "DUPLICATE_ID");
  await expectCode(await saveConfig(request("PUT", { graceSeconds: 121 })), 400, "INVALID_GRACE_SECONDS");
  await expectCode(await upload(fileRequest(png, { "X-File-Name": "%zz" })), 400, "INVALID_FILE_NAME");
  expect(store.audits).toEqual([]);
});

test("repo refuses a file of a different kind without touching metadata", async () => {
  await expectData(await upload(fileRequest()), 201);
  const repo = createAdminRepo(prisma);
  const result = await repo.replaceItemFile(1, { kind: "video" }, { userId: 7 });
  expect(result).toMatchObject({ ok: false, code: "KIND_MISMATCH" });
  expect(store.items[0].kind).toBe("image");
  expect(store.audits).toHaveLength(1);
});

test("audit or publish failures roll back metadata changes and clean staging", async () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    store.failAudit = true;
    expect((await upload(fileRequest())).status).toBe(500);
    store.failAudit = false;
    const { item } = await expectData(await upload(fileRequest(secondPng)), 201);

    // The destination is intentionally a non-regular file.
    const blockedName = item.fileName;
    await rm(path.join(root, blockedName));
    await writeFile(path.join(root, "target"), "unchanged");
    const { symlink } = await import("node:fs/promises");
    await symlink(path.join(root, "target"), path.join(root, blockedName));
    expect((await replace(fileRequest(secondPng), context(item.id))).status).toBe(500);
    expect(store.audits).toHaveLength(1);
    expect(store.items[0].fileName).toBe(blockedName);
    expect(await readdir(path.join(root, ".incoming"))).toEqual([]);
    expect(log).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});
