import { reminderRoute, reminderStatusRoute } from "@/server/chemi-mail/reminders";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => reminderStatusRoute(request);
export const POST = (request: Request) => reminderRoute(request, true);
export const DELETE = (request: Request) => reminderRoute(request, false);
