import { ListScrollReturn } from "@/features/dukjil/ui/list-scroll-return";
import { FanRouteSkeleton } from "@/components/fan-ui/fan-route-skeleton";

export default function Loading() {
  return <><ListScrollReturn loading /><FanRouteSkeleton layout="list" /></>;
}
