import { companionRoute } from "@/src/server";

/** { op: "check" | "connect" } → AI status. Claude Code on this computer (v4.1, V-119): look again, or switch it on and choose its models. */
export const POST = companionRoute(async ({ svc, json }) => svc.requireAi().claudeCode(((await json()) as { op?: unknown }).op));
