import { companionRoute } from "@/src/server";

/** Undo of "Remove" on Week (v4.2, V-122): { status: "accepted" | "proposed" } puts a removed block back as it was → StudyBlock. */
export const POST = companionRoute<{ id: string }>(async ({ svc, params, json }) => svc.restoreBlock(params.id, await json()));
