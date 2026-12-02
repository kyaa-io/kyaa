import { MileageText } from "@/components/fan-ui/mileage-amount";
import { getExtraPlayTemplates } from "./extra-play-copy";

/** 추가 판 시작 버튼 글자: 값은 코인 그림 + 숫자. */
export function ExtraPlayCta({ locale, cost }: { locale: string; cost: number }) {
  return <MileageText template={getExtraPlayTemplates(locale).cta} locale={locale} amounts={{ cost: { value: cost } }} />;
}
