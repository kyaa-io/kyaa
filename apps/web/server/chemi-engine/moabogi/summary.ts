import { unstable_cache } from "next/cache";
import { chemiPersona, type ChemiPersonaId } from "@/features/chemi/persona";
import { askAiReady, askAiText } from "@/server/chemi-ask/ai-provider";
import type { AppLocale } from "@/i18n/locales";

export const overviewSummary = unstable_cache(async (
  character: ChemiPersonaId | "dosa", locale: AppLocale, basis: string,
) => {
  if (!askAiReady()) return basis;
  const manner = character === "dosa" ? "차분한 도사의 하오체" : chemiPersona[character].manner;
  try {
    const reply = await askAiText({
      system: `주어진 운세 한 줄의 뜻과 항목을 유지하고 말투만 바꾼다. 언어: ${locale}. 태도: ${manner}. 숫자나 새 예측을 덧붙이지 말고 짧은 한 문장만 반환한다.`,
      user: basis,
      signal: AbortSignal.timeout(3500),
    });
    return reply.text && reply.text.length <= 200 && !reply.text.includes("\n") ? reply.text : basis;
  } catch {
    return basis;
  }
}, ["chemi-overview-summary-v1"], { revalidate: 86400 });
