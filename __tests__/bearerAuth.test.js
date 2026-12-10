/**
 * Auth helpers for the admin routes: role predicate, header handling and the
 * fail-closed behavior when no JWT secret is configured.
 */
import jwt from "jsonwebtoken";
import {
  authenticateBearer,
  isAdminOrSupervisor,
  requireAdminOrSupervisor,
  resolveJwtSecret,
  clientIp,
  writeAudit
} from "../lib/auth/bearerAuth.js";

const TEST_SECRET = "bearer-auth-test-secret";

const requestWith = (headers = {}) => ({ headers: new Headers(headers) });
const bearer = (token) => requestWith({ authorization: `Bearer ${token}` });
const sign = (payload, secret = TEST_SECRET, options = {}) =>
  jwt.sign(payload, secret, { expiresIn: "1h", ...options });

const savedEnv = { NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET, JWT_SECRET: process.env.JWT_SECRET };

beforeEach(() => {
  process.env.NEXTAUTH_SECRET = TEST_SECRET;
  delete process.env.JWT_SECRET;
});

afterAll(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("isAdminOrSupervisor", () => {
  test.each(["admin", "Admin", "ADMIN", "Administrador", "administrador", "supervisor", "Supervisor"])(
    "%s is allowed",
    (role) => {
      expect(isAdminOrSupervisor({ role })).toBe(true);
    }
  );

  test.each(["Flebotomista", "flebotomista", "", "superadmin", "admin "])("%p is denied", (role) => {
    expect(isAdminOrSupervisor({ role })).toBe(false);
  });

  test("missing or malformed tokens are denied", () => {
    expect(isAdminOrSupervisor(null)).toBe(false);
    expect(isAdminOrSupervisor(undefined)).toBe(false);
    expect(isAdminOrSupervisor({})).toBe(false);
    expect(isAdminOrSupervisor({ role: ["admin"] })).toBe(false);
  });
});

describe("resolveJwtSecret", () => {
  test("prefers NEXTAUTH_SECRET, then JWT_SECRET, else null", () => {
    expect(resolveJwtSecret({ NEXTAUTH_SECRET: "a", JWT_SECRET: "b" })).toBe("a");
    expect(resolveJwtSecret({ JWT_SECRET: "b" })).toBe("b");
    expect(resolveJwtSecret({})).toBeNull();
    expect(resolveJwtSecret({ NEXTAUTH_SECRET: "" })).toBeNull();
  });
});

describe("authenticateBearer", () => {
  test("accepts a valid access token", () => {
    const result = authenticateBearer(bearer(sign({ userId: 5, role: "Admin" })));
    expect(result.error).toBeUndefined();
    expect(result.decoded).toMatchObject({ userId: 5, role: "Admin" });
  });

  test("uses JWT_SECRET when NEXTAUTH_SECRET is not set", () => {
    delete process.env.NEXTAUTH_SECRET;
    process.env.JWT_SECRET = "other-secret";
    expect(authenticateBearer(bearer(sign({ userId: 5 }, "other-secret"))).decoded.userId).toBe(5);
  });

  test.each([
    ["no header", requestWith()],
    ["non-bearer scheme", requestWith({ authorization: "Basic abc" })],
    ["lowercase scheme", requestWith({ authorization: "bearer abc" })]
  ])("%s -> 401 No autorizado", (_label, request) => {
    expect(authenticateBearer(request)).toEqual({ error: { status: 401, message: "No autorizado" } });
  });

  test.each([
    ["garbage token", () => "not-a-jwt"],
    ["wrong secret", () => sign({ userId: 5, role: "Admin" }, "another-secret")],
    ["expired", () => jwt.sign({ userId: 5, role: "Admin", exp: Math.floor(Date.now() / 1000) - 60 }, TEST_SECRET)],
    ["no userId", () => sign({ role: "Admin" })],
    ["refresh token", () => sign({ userId: 5, type: "refresh" })],
    ["HS512 token", () => sign({ userId: 5, role: "Admin" }, TEST_SECRET, { algorithm: "HS512" })]
  ])("%s -> 401 Token inválido", (_label, makeToken) => {
    expect(authenticateBearer(bearer(makeToken()))).toEqual({ error: { status: 401, message: "Token inválido" } });
  });

  test("fails closed when no secret is configured", () => {
    delete process.env.NEXTAUTH_SECRET;
    delete process.env.JWT_SECRET;
    const token = jwt.sign({ userId: 5, role: "Admin" }, "anything");
    const result = authenticateBearer(bearer(token));
    expect(result.decoded).toBeUndefined();
    expect(result.error.status).toBe(500);
  });
});

describe("requireAdminOrSupervisor", () => {
  test("admin and supervisor pass, other roles get 403", () => {
    expect(requireAdminOrSupervisor(bearer(sign({ userId: 1, role: "Supervisor" }))).decoded.userId).toBe(1);
    expect(requireAdminOrSupervisor(bearer(sign({ userId: 2, role: "Flebotomista" })))).toEqual({
      error: { status: 403, message: "Acceso denegado" }
    });
  });

  test("authentication errors are returned unchanged", () => {
    expect(requireAdminOrSupervisor(requestWith())).toEqual({ error: { status: 401, message: "No autorizado" } });
  });
});

describe("clientIp / writeAudit", () => {
  test("clientIp uses x-forwarded-for, then x-real-ip, then unknown", () => {
    expect(clientIp(requestWith({ "x-forwarded-for": "10.0.0.1", "x-real-ip": "10.0.0.2" }))).toBe("10.0.0.1");
    expect(clientIp(requestWith({ "x-real-ip": "10.0.0.2" }))).toBe("10.0.0.2");
    expect(clientIp(requestWith())).toBe("unknown");
  });

  test("writeAudit builds the AuditLog data with the request ip", async () => {
    const create = jest.fn().mockResolvedValue({ id: 1 });
    await writeAudit(
      { auditLog: { create } },
      {
        request: requestWith({ "x-real-ip": "10.0.0.9" }),
        userId: 3,
        action: "SCREEN_CONTENT_UPDATED",
        entity: "ScreenContentItem",
        entityId: "12",
        newValue: { active: true }
      }
    );
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: 3,
        action: "SCREEN_CONTENT_UPDATED",
        entity: "ScreenContentItem",
        entityId: 12,
        newValue: { active: true },
        ipAddress: "10.0.0.9"
      }
    });
  });
});
