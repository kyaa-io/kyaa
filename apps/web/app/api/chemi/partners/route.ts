import { chemiProfileRoute } from "@/server/chemi-profile/dependencies";
export const dynamic = "force-dynamic";
export async function GET(request: Request) { return chemiProfileRoute("getSeenToday", request); }
export async function POST(request: Request) { return chemiProfileRoute("postPartner", request); }
export async function PATCH(request: Request) { return chemiProfileRoute("patchPartner", request); }
export async function DELETE(request: Request) { return chemiProfileRoute("deletePartner", request); }
