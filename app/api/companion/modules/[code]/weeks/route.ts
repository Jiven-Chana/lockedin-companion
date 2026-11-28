import { companionRoute } from "@/src/server";

/** A module's weeks sheet (v4.0, V-107): its units made from material, how many week columns, and which is this week. */
export const GET = companionRoute<{ code: string }>(({ svc, params }) => svc.moduleWeeks(params.code));

/** Save the sheet. Body: { units: [{ id, weeks: [1–52…] }] } → the sheet as it now is. */
export const PUT = companionRoute<{ code: string }>(async ({ svc, params, json }) => svc.setModuleWeeks(params.code, await json()));
