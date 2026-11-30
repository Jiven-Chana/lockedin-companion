import { companionRoute } from "@/src/server";

export const dynamic = "force-dynamic";

/** The AI connection, the three model slots, readiness and the catalogue to pick from (F-101). The connect screen asks here, so Claude Code is looked at too (v4.1). */
export const GET = companionRoute(({ svc }) => svc.requireAi().status({ probe: true }));

/** ?provider=chatgpt|anthropic|openai|openrouter|claude-code: sign out, delete the key or switch Claude Code off; slots that used it are cleared. */
export const DELETE = companionRoute(({ svc, url, req }) => svc.requireAi().disconnect(url.searchParams.get("provider"), req));
