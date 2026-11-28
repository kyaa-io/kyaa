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

export type OverviewState = { state: "birth" | "error" | "locked" | "draw" | "auth" | "loading" } |
  { state: "result"; day: string; overview: ReturnType<typeof dailyOverview>; summary: string; cardName: string };
export function OverviewView({data, copy, locale, character, retry, login}: {
  data: OverviewState; copy: typeof catalog; locale: string; character: string; retry: () => void; login: () => void;
}) {
  const ui = copy.readingUi;
  const query = new URLSearchParams({locale, c: character});
  if (data.state !== "result") {
    if (data.state === "birth" || data.state === "locked") return <FanState kind="empty"
      title={data.state === "birth" ? copy.myBirth.none : ui.hourLocked}
      action={{label: copy.myBirth.edit, href: `/my/birth?locale=${locale}`}} />;
    if (data.state === "draw") return <FanState kind="info" title={ui.todayCardLabel}
      actions={<FanAction href={`/chemi/tarot?${query}`}>{copy.home.tarot}</FanAction>} />;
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
  const details = [
    ["fortune", copy.home.fortune, r.fortune.score],
    ["saju", copy.home.saju, [pillarLabel(evidence.dayPillar, language), godLabel].join(" · ")],
    ["star", copy.home.zodiac, [ui.overallStars.replace("{count}", String(r.star.stars.overall)), starBasis?.title, starBasis?.aspect].filter(Boolean).join(" · ")],
    ["tarot", copy.home.tarot, [data.cardName, r.tarot.reversed ? ui.reversed : ui.upright].join(" · ")],
  ] as const;
  const grade = [ui.gradeRest, ui.gradeCare, ui.gradeEven, ui.gradeGood, ui.gradePeak][(r.grade.min - 50) / 10];
  const agreement = `${ui.overall} · ${r.agreement}/3`;
  return <div className={styles.layout}><div className={styles.main}><header className={styles.head}>
    <FanText role="meta">{data.day}</FanText><div className={styles.headScore}><FanNumber value={r.score} locale={locale} size="xl" />
    <FanHeading>{grade}</FanHeading></div>
    <FanText role="body">{agreement}</FanText><FanText role="body">{data.summary}</FanText><FortuneHero character={character} /></header>
    <section className={`${styles.section} ${styles.scorePanel}`}>{details.map(([path,label,value]) => <div className={styles.nextRow} key={path}>
      <FanAction variant="text" href={`/chemi/${path}?${query}`}>{label} · {value}</FanAction></div>)}
    <ReadingCopyProvider value={copy}>
      <SaveResultImage title={`${r.score} · ${grade}`}
        detail={[agreement, data.summary, ...details.map(([, label, value]) => `${label} · ${value}`)].join("\n")} />
    </ReadingCopyProvider>
    </section></div>
    <aside className={styles.side}><section className={`${styles.section} ${styles.fieldsSec}`}><FanHeading>{ui.todayFlow}</FanHeading>
    {(["love","money","work","people"] as const).map(key => <div key={key} className={styles.barRow}><FanText role="body">{ui[`star_${key}`]}</FanText><FanNumber locale={locale} value={r.fields[key]} /><span className={styles.bar}><i style={{width:`${r.fields[key]}%`}} /></span></div>)}
    <FanText role="meta">{ui.luckyColor.replace("{color}",luckValue(r.fortune.luck.color, language))} {r.fortune.luck.luckyHour && ` · ${String(r.fortune.luck.luckyHour.start).padStart(2,"0")}:00–${String(r.fortune.luck.luckyHour.end).padStart(2,"0")}:00`}</FanText></section></aside></div>;
}
