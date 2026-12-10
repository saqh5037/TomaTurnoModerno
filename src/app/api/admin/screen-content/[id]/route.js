import prisma from "../../../../../../lib/prisma.js";
import { createAdminHandlers } from "../../../../../../lib/screenContent/adminHandlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createAdminHandlers(prisma);
export const PATCH = handlers.patch;
export const DELETE = handlers.delete;
