import { createNotificationRouteDependencies } from "../../../../server/notification/notification-route-dependencies";
import { createGetWebPushPromptHandler } from "../../../../server/notification/notification-route";
export async function GET(request: Request) {
  return createGetWebPushPromptHandler(createNotificationRouteDependencies())(request);
}
