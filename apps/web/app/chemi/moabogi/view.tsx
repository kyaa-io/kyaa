import { pillarLabel, sajuTerms } from "../saju/terms-i18n";
import { tenGods } from "../saju/chart";
import { reasonView } from "../star/copy";
import { parseAppLocale } from "@/i18n/locales";
import { luckValue } from "../fortune/deep/copy";
import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import type { dailyOverview } from "@/server/chemi-engine/moabogi";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { FortuneHero } from "../fortune/hero";
import styles from "../fortune/result.module.css";
import page from "./page.module.css";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronRight } from "@/components/fan-ui/fan-icons";
import { relationKinds } from "../saju/terms-i18n";
import { tarotDateLabel } from "../tarot/types";

export type OverviewState = { state: "birth" | "error" | "locked" | "draw" | "auth" | "loading" } |
  { state: "result"; day: string; overview: ReturnType<typeof dailyOverview>; summary: string; cardName: string };
export function OverviewView({data, copy, locale, character, retry, login}: {
  data: Exclude<OverviewState, { state: "draw" }>; copy: typeof catalog; locale: string; character: string; retry: () => void; login: () => void;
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
  const reason = r.star.reasons[0];
  const starBasis = reason && reasonView(reason, () => null, data.day, undefined, language);
  const gradeName = (min: number) => [ui.gradeRest, ui.gradeCare, ui.gradeEven, ui.gradeGood, ui.gradePeak][(min - 50) / 10];
  // 합·충·형은 13개 언어 낱말이 있어 일진 줄에 함께 적는다(기획 '십신·합충 한 줄').
  const tie = relationKinds.find(kind => kind === evidence.relation);
  const details = [
    ["fortune", copy.home.fortune, [r.fortune.score, gradeName(r.fortune.grade.min)].join(" · ")],
    ["saju", copy.home.saju, [pillarLabel(evidence.dayPillar, language), godLabel, tie && (language === "ko" ? tie : sajuTerms(language).relation(tie))].filter(Boolean).join(" · ")],
    ["star", copy.home.zodiac, [ui.overallStars.replace("{count}", String(r.star.stars.overall)), starBasis?.title, starBasis?.aspect].filter(Boolean).join(" · ")],
    ["tarot", copy.home.tarot, [data.cardName, r.tarot.reversed ? ui.reversed : ui.upright].join(" · ")],
  ] as const;
  const grade = gradeName(r.grade.min);
  const agreement = copy.home.overviewAgreement.replace("{count}", String(r.agreement));
  return <div className={styles.layout}><div className={styles.main}><header className={styles.head}>
    <FanText role="meta">{tarotDateLabel(data.day, locale)}</FanText><div className={styles.headScore}><FanNumber value={r.score} locale={locale} size="xl" />
    <FanHeading>{grade}</FanHeading></div>
    <FanText role="body">{agreement}</FanText><FanText role="body">{data.summary}</FanText><FortuneHero character={character} /></header>
    <section className={`${styles.section} ${page.contents}`}><nav className={styles.nextList} aria-label={copy.home.overview}>
      {details.map(([path,label,value]) => <FanAction variant="text" key={path} className={styles.nextItem} href={`/chemi/${path}?${query}`}>
        <span className={styles.nextRow}><span className={page.detail}><FanText role="meta">{label}</FanText><FanText role="body">{value}</FanText></span>
          <FanIcon icon={ChevronRight} /></span></FanAction>)}
    </nav>
    <ReadingCopyProvider value={copy}>
      <SaveResultImage title={`${r.score} · ${grade}`}
        detail={[agreement, data.summary, ...details.map(([, label, value]) => `${label} · ${value}`)].join("\n")} />
    </ReadingCopyProvider>
    </section></div>
    <aside className={styles.side}><section className={`${styles.section} ${styles.fieldsSec}`}><FanHeading>{ui.todayFlow}</FanHeading>
    {(["love","money","work","people"] as const).map(key => <div key={key} className={styles.barRow}><FanText role="body">{ui[`star_${key}`]}</FanText><FanNumber locale={locale} value={r.fields[key]} /><span className={styles.bar}><i style={{width:`${r.fields[key]}%`}} /></span></div>)}
    <FanText role="meta">{ui.luckyColor.replace("{color}",luckValue(r.fortune.luck.color, language))} {r.fortune.luck.luckyHour && ` · ${String(r.fortune.luck.luckyHour.start).padStart(2,"0")}:00–${String(r.fortune.luck.luckyHour.end).padStart(2,"0")}:00`}</FanText></section></aside></div>;
}
