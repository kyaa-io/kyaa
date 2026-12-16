import { createVolunteerAdminHandler } from "@/server/wave-volunteer/volunteer-admin-route";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return createVolunteerAdminHandler(createFanpageDependencies())(request);
}
