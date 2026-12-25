import { cache } from "react";
import { popupStampSlugSchema, popupStampStateSchema } from "../../features/popup-stamp/domain/popup-stamp";
import { createFanpageDependencies } from "../fanpage/dependencies";

/** The public pop-up stamp tour behind /events/popup/[slug], or null. The layout above the loading boundary asks first and the
 * page asks again; React.cache makes it one read per request. */
export const readPopupStampTour = cache(async (slug: string) => {
  const parsed = popupStampSlugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const value = await createFanpageDependencies().rpc("popup_stamp_state", { p_user: null, p_slug: parsed.data });
  return value === null ? null : popupStampStateSchema.parse(value);
});
