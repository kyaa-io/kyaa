import { createWebPushClickHandlerFromEnvironment } from "../../../../../../server/notification/web-push-click";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return createWebPushClickHandlerFromEnvironment()(request, (await params).id);
}
