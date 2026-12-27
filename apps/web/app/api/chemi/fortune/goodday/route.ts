import { rewardRoute } from "@/server/chemi-reading/routes";

export function POST(request: Request) {
  return rewardRoute("pointGoodday", request);
}

export function GET(request: Request) {
  return rewardRoute("datePrice", request);
}
