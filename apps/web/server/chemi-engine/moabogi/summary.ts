import { TAROT_CHARACTERS, type TarotCharacter, type TarotVoice } from "@/features/chemi/tarot/script";
import type { AppLocale } from "@/i18n/locales";

/** 한국어만 말투가 갈린다. 원문(해요체)이 엘리나의 반존대 바탕이고, 창하·유나는 반말, 도사는 하오체로 끝말만 바꾼다. */
const KOREAN: Record<Exclude<TarotVoice, "yo">, Basis> = {
  ban: { overviewPositive: "{items}에서 좋은 흐름이 보여.", overviewQuiet: "오늘은 익숙한 일부터 천천히 해봐." },
  hao: { overviewPositive: "{items}에서 좋은 흐름이 보이오.", overviewQuiet: "오늘은 익숙한 일부터 천천히 해 보시오." },
};

type Basis = { overviewPositive: string; overviewQuiet: string };
type Home = Basis & { fortune: string; zodiac: string; tarot: string };

/**
 * 몰아보기 카드의 최애 한마디. 화면 언어의 원문 한 문장(chemi.json home)을 그대로 쓴다. 저장해서 밖으로 나가는 글이라
 * 실행 중에 다시 쓰지 않는다: AI 가 다시 쓰면 다른 언어 카드에 한국어가 나오고, 원문에 없는 말이 붙고, 카드의 두 줄 칸을 넘었다(11/30 DEV).
 * `signals` 는 사주 · 별자리 · 타로가 각각 좋게 나왔는지다.
 */
export function overviewSummary(character: TarotCharacter, locale: AppLocale, home: Home, signals: readonly boolean[]) {
  const voice = TAROT_CHARACTERS.find(item => item.key === character)!.voice;
  const basis: Basis = locale === "ko" && voice !== "yo" ? KOREAN[voice] : home;
  const items = [home.fortune, home.zodiac, home.tarot].filter((_, index) => signals[index]);
  return items.length ? basis.overviewPositive.replace("{items}", new Intl.ListFormat(locale).format(items)) : basis.overviewQuiet;
}
