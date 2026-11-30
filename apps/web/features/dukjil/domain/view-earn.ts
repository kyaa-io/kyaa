import { z } from "zod";

/** What a signed-in member opened. Each pays 1 mileage through record_view_room_earn; the database owns every rule and limit. */
export const OPEN_EARN_ACTIONS = {
  fan_post: "view_fan_post",
  notice: "view_notice",
  home_notice: "view_home_notice",
  group_post: "view_group_post",
  short: "view_short",
  /** The id is the group page of the chat room. */
  chat_room: "room_enter",
} as const;
export type OpenEarnKind = keyof typeof OPEN_EARN_ACTIONS;

export const VIEW_EARN_PATH = "/api/me/dukjil/view-earn";
export const viewEarnRequestSchema = z.object({ kind: z.enum(Object.keys(OPEN_EARN_ACTIONS) as [OpenEarnKind, ...OpenEarnKind[]]), id: z.uuid() }).strict();
