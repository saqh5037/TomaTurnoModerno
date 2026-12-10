/**
 * Bearer JWT helpers for admin API routes (App Router).
 * Same secret resolution and role set as src/app/api/admin/pause-calling/route.js,
 * but failing closed when no secret is configured.
 */
import jwt from "jsonwebtoken";
import { buildAuditLogData } from "../auditLogData.js";

const ADMIN_OR_SUPERVISOR_ROLES = ["admin", "administrador", "supervisor"];

const authError = (status, message) => ({ error: { status, message } });

/** NEXTAUTH_SECRET, then JWT_SECRET; null when neither is set. Read per call. */
export function resolveJwtSecret(env = process.env) {
  return env.NEXTAUTH_SECRET || env.JWT_SECRET || null;
}

/**
 * Verify the `Authorization: Bearer <jwt>` header.
 * Returns `{ decoded }` or `{ error: { status, message } }`. Refresh tokens and
 * tokens without a userId are rejected.
 */
export function authenticateBearer(request) {
  const secret = resolveJwtSecret();
  if (!secret) {
    return authError(500, "Autenticación no configurada en el servidor");
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return authError(401, "No autorizado");
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.substring(7), secret, { algorithms: ["HS256"] });
  } catch {
    return authError(401, "Token inválido");
  }

  if (!decoded || typeof decoded !== "object" || !decoded.userId || decoded.type === "refresh") {
    return authError(401, "Token inválido");
  }
  return { decoded };
}

/** Pure role check: admin, administrador or supervisor, case-insensitive. */
export function isAdminOrSupervisor(decoded) {
  const role = typeof decoded?.role === "string" ? decoded.role.toLowerCase() : "";
  return ADMIN_OR_SUPERVISOR_ROLES.includes(role);
}

/** authenticateBearer plus the admin/supervisor role check (403 otherwise). */
export function requireAdminOrSupervisor(request) {
  const result = authenticateBearer(request);
  if (result.error) return result;
  if (!isAdminOrSupervisor(result.decoded)) {
    return authError(403, "Acceso denegado");
  }
  return result;
}

/** Same header precedence as the existing audit entries. */
export function clientIp(request) {
  return request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown";
}

/** Create an AuditLog row; `client` is the prisma client or a transaction client. */
export function writeAudit(client, { request, ...fields }) {
  const data = buildAuditLogData({ ...fields, ipAddress: request ? clientIp(request) : undefined });
  return client.auditLog.create({ data });
}
