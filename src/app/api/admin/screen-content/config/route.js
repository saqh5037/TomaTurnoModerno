import prisma from "../../../../../../lib/prisma.js";
import { createAdminHandlers } from "../../../../../../lib/screenContent/adminHandlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createAdminHandlers(prisma);
export const GET = handlers.readConfig;
export const PUT = handlers.saveConfig;
