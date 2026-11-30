import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronRight } from "@/components/fan-ui/fan-icons";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { parseAppLocale } from "@/i18n/locales";
import { localizedFieldNote, extremeFields } from "../fortune/more";
import styles from "../fortune/result.module.css";
import { tenGods } from "../saju/chart";
import { sajuTerms } from "../saju/terms-i18n";
import { reasonView } from "../star/copy";
import { fortuneCardModel, type OverviewResult } from "./card-model";
import { FortuneCard } from "./fortune-card";
import { DayFlow } from "./day-flow";
import page from "./page.module.css";

export type OverviewState = { state: "birth" | "error" | "locked" | "draw" | "auth" | "loading" } | OverviewResult;
export function OverviewView({data, copy, locale, character, nickname = null, retry, login}: {
  data: Exclude<OverviewState, { state: "draw" }>; copy: typeof catalog; locale: string; character: string; nickname?: string | null; retry: () => void; login: () => void;
}) {
  const ui = copy.readingUi;
  const query = new URLSearchParams({locale, c: character});
  if (data.state !== "result") {
    if (data.state === "birth" || data.state === "locked") return <FanState kind="empty"
      title={data.state === "birth" ? copy.home.overviewNoBirth : ui.hourLocked}
      action={{label: data.state === "birth" ? copy.christmas.birth : copy.myBirth.edit, href: `/my/birth?locale=${locale}`}} />;
    if (data.state === "auth") return <FanState kind="auth" title={ui.fortuneLogin}
      actions={<FanAction onClick={login}>{ui.login}</FanAction>} />;
    if (data.state === "loading") return <FanSkeletonRows rows={4} ariaLabel={copy.home.overview} />;
    return <FanState kind="error" title={ui.loadFailure} actions={<FanAction onClick={retry}>{ui.retry}</FanAction>} />;
  }
  const {overview: r} = data;
  const language = parseAppLocale(locale);
  const evidence = r.fortune.evidence;
  const god = tenGods.find(name => name === evidence.tenGod);
  const godLabel = language !== "ko" && god ? sajuTerms(language).god(god) : evidence.tenGod;
  const stageLabel = language === "ko" ? evidence.stage : sajuTerms(language).stage(evidence.stage);
  const reason = r.star.reasons[0];
  const starBasis = reason && reasonView(reason, () => null, data.day, undefined, language);
  const say = (key: string) => (ui as Record<string, string>)[key] ?? "";
  const topField = extremeFields(r.fortune.fields)?.highest;
  const card = fortuneCardModel(data, copy, locale, character, nickname);
  // 아래 목록은 카드에 없는 그날의 근거·행동만 적는다. 점수·그림·한 줄은 위 카드가 맡는다.
  const details = [
    ["fortune", copy.home.fortune, [topField ? localizedFieldNote(topField, r.fortune.fields[topField], say) : null]],
    ["saju", copy.home.saju, [[godLabel, ui.lifeStage, stageLabel].join(" · ")]],
    ["star", copy.home.zodiac, [starBasis?.title ?? null, starBasis?.when ?? null]],
    ["tarot", copy.home.tarot, []],
  ] as const;
  return <ReadingCopyProvider value={copy}><div className={page.result}>
    <FortuneCard card={card} locale={locale} loadingLabel={copy.home.overview} />
    <div className={page.more}>
      <nav className={styles.nextList} aria-label={copy.home.overview}>
        {details.map(([path,label,lines]) => <FanAction variant="text" key={path} className={styles.nextItem} href={`/chemi/${path}?${query}`}>
          <span className={styles.nextRow}><span className={page.detail}><FanText role="item">{label}</FanText>{lines.filter(Boolean).map(line => <FanText key={line} role="meta">{line}</FanText>)}</span>
            <FanIcon icon={ChevronRight} /></span></FanAction>)}
      </nav>
      <DayFlow ui={ui} locale={locale} periods={r.fortune.periods} />
    </div>
  </div></ReadingCopyProvider>;
}
