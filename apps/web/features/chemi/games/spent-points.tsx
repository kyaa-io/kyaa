import { FanText } from "@/components/fan-ui/fan-text";
import { MileageAmount } from "@/components/fan-ui/mileage-amount";

export function SpentPoints({ points, locale }: { points: number; locale: string }) {
  return <FanText role="label"><span role="status"><MileageAmount value={points} locale={locale} kind="spend" /></span></FanText>;
}
