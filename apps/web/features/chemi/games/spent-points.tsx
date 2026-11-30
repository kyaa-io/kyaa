import { FanText } from "@/components/fan-ui/fan-text";
import { formatMileage } from "@/i18n/format-mileage";

export function SpentPoints({ points, locale }: { points: number; locale: string }) {
  return <FanText role="label"><span role="status">−{formatMileage(points, locale)}</span></FanText>;
}
