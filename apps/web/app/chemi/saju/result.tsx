"use client";

import { AskCount, useAskLeft } from "@/features/chemi/ui/result/ask-count";
import { directionParticle } from "@/features/chemi/domain/korean-particle";

/**
 * 최애 사주 풀이 화면(승인 시안 03-2 결과·03-4 올해·이달·03-5 궁합).
 * 390은 한 열(최애 한마디 + 큰 버튼이 탭바 위에 고정), 1024+는 본문 + 오른쪽 레일.
 * 주 버튼은 이 결과로 질문하기(궁합 풀이는 친구에게 공유하기), 그 아래 보조 행동 한 줄(자랑하기 · 다른 놀이 보기).
 * 조언 이미지 저장과 장면 다시 보기는 자랑하기 판 안에 있다. 유료 주제는 결제가 붙기 전이라 자리를 두지 않는다.
 */
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { ReadingText } from "@/features/chemi/i18n/reading-ui";
import { useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanHanja } from "@/components/fan-ui/fan-hanja";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanAction } from "@/components/fan-ui/fan-action";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { ResultLoop } from "@/features/chemi/ui/result/result-loop";
import { defaultShareVia, useMobileResultAction, ResultActions, ShareSheet, type ShareVia } from "@/features/chemi/ui/result/result-actions";
import { ReadingBasis, ReadingDomains } from "@/features/chemi/ui/result/reading-depth";
import { askVoice } from "@/features/chemi/ask/lines";
import { saveAdviceImage } from "./advice-image";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { useSajuTx } from "./tx-context";
import type { AppLocale } from "@/i18n/locales";
import { controls, pillarKeys, branchHanja, elementRatio, tenGod, stemElement, branchElement, elementName, elements, generates, monthSpanAt, seasonAt, toHanja, type Chart, type Pillar } from "./chart";
import {
  firstReading,
  monthReading,
  pairReading,
  pairJudgments,
  yearReading,
} from "./copy";
import { sajuBasis, sajuDomains } from "./depth";
import { dayLine } from "./first";
import { ChartPanel, ElementBlock, ElementRows, NatureBlock, RelationBlock, RelationList, RelationRow, StrengthBlock, TenGodBlock, YearFlowBlock } from "./first-blocks";
import { sajuOpening, sajuReactIntl, sajuTone, type SajuCharacterId } from "./lines";
import type { PairResult } from "./reading";
import styles from "./result.module.css";
import { useChemiFeatures } from "@/features/chemi/domain/features";
import { creatorName } from "@/features/fanpage/domain/creator-names";

const pillarHanja = (pillar: Pillar) => toHanja(pillar.heavenlyStem + pillar.earthlyBranch, "pillar");

const positions = { hour: "시", day: "일", month: "월", year: "연" };

function PairEvidence({ result, name, locale }: { result: PairResult; name: string; locale: AppLocale }) {
  const tx = useSajuTx();
  const uiText = useReadingCopy();
  const charts = result.charts;
  if (!charts) return null;
  const [a, b] = result.dayStems;
  const ea = stemElement[a],
    eb = stemElement[b];
  const owners = [
    [tx ? uiText("me") : "나", charts.self],
    [name, charts.partner],
  ] as const;
  const counts = owners.map(([, pillars]) =>
    Object.values(pillars).flatMap((p) =>
      p ? [stemElement[p.heavenlyStem], branchElement[p.earthlyBranch]] : [],
    ),
  );
  const directionKey =
    ea === eb ? "pairSame" : generates[ea] === eb ? "pairIGive" : generates[eb] === ea ? "pairTheyGive" : controls[ea] === eb ? "pairIPress" : "pairTheyPress";
  const direction = tx
    ? tx.f(directionKey)
    : {
        pairSame: "두 일간의 오행이 같아요.",
        pairIGive: "내 기운이 상대의 기운을 낳아요.",
        pairTheyGive: "상대의 기운이 내 기운을 낳아요.",
        pairIPress: "내 기운이 상대의 기운을 눌러요.",
        pairTheyPress: "상대의 기운이 내 기운을 눌러요.",
      }[directionKey];
  const stemMerge = ["갑기", "을경", "병신", "정임", "무계"].some((pair) => pair === a + b || pair === b + a);
  const word = (element: (typeof elements)[number]) => (tx ? tx.t.element(element) : elementName[element]);
  return (
    <div className={styles.block} data-pair-evidence>
      <style>{`
        [data-pair-evidence] { grid-column: 1 / -1; }
        [data-pair-evidence] .charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
        [data-pair-evidence] .charts table { width: 100%; table-layout: fixed; text-align: center; overflow-wrap: anywhere; }
        [data-pair-evidence] [data-day] { border: 1px solid currentColor; }
      `}</style>
      <FanHeading>{tx ? tx.f("pairCharts") : "두 사람의 명식"}</FanHeading>
      <div className="charts">
        {owners.map(([owner, pillars], index) => (
          <table key={index}>
            <caption>
              <FanText role="label">{owner}</FanText>
            </caption>
            <thead>
              <tr>
                {pillarKeys.map((k) => (
                  <th key={k}>
                    <FanText role="meta">{tx ? tx.t.pillar(k) : `${positions[k]}주`}</FanText>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {pillarKeys.map((k) => (
                  <td key={k} data-day={k === "day" || undefined}>
                    {pillars[k] ? (
                      <>
                        <FanHanja role="glyph">
                          {pillarHanja(pillars[k]!)[0]}
                        </FanHanja><br />
                        <FanHanja role="glyph">{pillarHanja(pillars[k]!)[1]}</FanHanja>
                        <br />
                        {!tx && (
                          <FanText role="meta">
                            {pillars[k]!.heavenlyStem}
                            {pillars[k]!.earthlyBranch}
                          </FanText>
                        )}
                      </>
                    ) : (
                      <FanText role="meta">{tx ? tx.f("unknown") : "모름"}</FanText>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        ))}
      </div>
      {owners.some(([, pillars]) => !pillars.month) && (
        <FanText as="p" role="meta">
          {tx ? tx.f("pairTermNote") : "절기가 바뀌는 날에는 태어난 시간에 따라 월주가 달라져요. 모르는 칸은 풀이에서 뺐어요."}
        </FanText>
      )}
      <FanHeading>{tx ? tx.f("pairStemTitle") : "일간 관계"}</FanHeading>
      <FanText as="p" role="body">
        {tx ? (
          tx.join([
            tx.f("pairStemBody", { a: toHanja(a, "stem"), ea: word(ea), b: toHanja(b, "stem"), eb: word(eb), direction, god: tx.t.god(tenGod(a, b)) }),
            stemMerge ? tx.f("pairStemMerge") : "",
          ])
        ) : (
          <>
            {a}({elementName[ea]}) · {b}({elementName[eb]}) — {direction} 상대 일간의 십신은 ‘{tenGod(a, b)}’{directionParticle(tenGod(a, b))} 읽어요.
            {stemMerge && " 두 일간은 천간합을 이뤄요."}
          </>
        )}
      </FanText>
      <FanHeading>{tx ? tx.f("pairElementTitle") : "오행 보완"}</FanHeading>
      <FanText as="p" role="meta">{tx ? tx.f("pairElementNote") : "지장간을 포함한 오행 비율"}</FanText>
      <div className={styles.cols}>
        {owners.map(([owner, pillars], index) => {
          const ratio = elementRatio({ pillars });
          const values = elements.map((element) => ratio[element]);
          const top = values.indexOf(Math.max(...values));
          return (
            <section key={index} className={styles.block}>
              <FanHeading as="h3">{owner}</FanHeading>
              <ElementRows locale={locale} rows={elements.map((element, i) => ({
                element,
                name: word(element),
                count: counts[index].filter((value) => value === element).length,
                percent: values[i],
                top: i === top && values[i] > 0,
              }))} />
            </section>
          );
        })}
      </div>
      {owners.map(([owner], i) => {
        const other = owners[1 - i][0];
        const missing = elements.filter((e) => !counts[i].includes(e) && counts[1 - i].includes(e));
        return (
          missing.length > 0 && (
            <FanText key={i} as="p" role="body">
              {tx
                ? tx.f("pairMissing", { owner, names: missing.map(word).join(" · "), other })
                : `${owner} 쪽에 보이지 않는 ${missing.map((e) => elementName[e]).join("·")} 기운이 ${other} 쪽에 있어요.`}
            </FanText>
          )
        );
      })}
      <FanHeading>{tx ? tx.f("pairBranchTitle") : "지지 합·충"}</FanHeading>
      {result.relations?.length ? (
        <RelationList>
          {result.relations.map((r) => {
            const self = charts.self[r.selfKey]!.earthlyBranch;
            const partner = charts.partner[r.partnerKey]!.earthlyBranch;
            return (
              <RelationRow
                key={`${r.selfKey}:${r.partnerKey}:${r.kind}`}
                kind={tx ? tx.t.relation(r.kind) : r.kind}
                rough={r.kind === "충"}
                letters={[branchHanja[self], branchHanja[partner]]}
                where={
                  tx
                    ? tx.f("pairWhere", {
                        mine: `${tx.t.branchSeat(r.selfKey)} ${branchHanja[self]}`,
                        theirs: `${tx.t.branchSeat(r.partnerKey)} ${branchHanja[partner]}`,
                      })
                    : `내 ${positions[r.selfKey]}지 ${self}(${branchHanja[self]}) · 상대 ${positions[r.partnerKey]}지 ${partner}(${branchHanja[partner]})`
                }
              />
            );
          })}
        </RelationList>
      ) : (
        <FanText as="p" role="item">
          {tx ? tx.f("pairNoRelation") : "확인된 지지 사이에는 육합이나 충이 없어요."}
        </FanText>
      )}
    </div>
  );
}

export type ResultView = "first" | "year" | "month" | "pair";

export type Pair = {
  /** 궁합 풀이 번호(주소의 p) */
  id: string;
  name: string;
  result: PairResult;
  /** 상대 출생 시간을 알고 본 궁합인가 */
  timeKnown: boolean;
};

const hero = (character: SajuCharacterId) =>
  character === "changha"
    ? "/chemi/saju/saju-changha-wide-v1.webp"
    : `/chemi/saju/saju-${character}-wide-v2.webp`;

const levelWidth = { 많이: 92, 보통: 56, 조금: 28 } as const;

export function SajuResult({
  locale,
  character,
  readingId,
  view,
  chart,
  at,
  points,
  exp,
  pair,
  sharing,
  backLabel,
  onBack,
  onShare,
  onAsk: askHandler,
  onTopics,
  onGo,
  onScene,
  onPair,
  onBirthTime,
}: {
  locale: AppLocale;
  character: SajuCharacterId;
  /** 저장된 내 풀이 id: 주 버튼 옆 남은 질문 수를 읽는다. */
  readingId: string;
  view: ResultView;
  chart: Chart;
  at: number;
  points: number;
  exp: number;
  pair?: Pair;
  sharing: boolean;
  backLabel?: string;
  onBack: () => void;
  onShare: (via: ShareVia) => void;
  onAsk: () => void;
  onTopics: () => void;
  onGo: (view: ResultView) => void;
  onScene: () => void;
  onPair: () => void;
  /** 태어난 시간을 넣으면 열리는 칸에서 시간 입력으로 간다. */
  onBirthTime: () => void;
}) {
  const uiText = useReadingCopy();
  const mobileAction = useMobileResultAction();
  const onAsk = useChemiFeatures().ask ? askHandler : undefined;
  const askLeft = useAskLeft(readingId, character, Boolean(onAsk) && view !== "pair");
  const [shareOpen, setShareOpen] = useState(false);
  const tx = useSajuTx();
  const name = creatorName(character, locale);
  const first = { ...firstReading(chart, at, tx), day: dayLine(chart, tx) };
  const year = yearReading(chart, at, tx);
  const month = monthReading(chart, at, tx);
  const compat =
    view === "pair" && pair
      ? pairReading(
          pair.result.dayStems[0],
          pair.result.dayStems[1],
          pair.result.combinations.length,
          pair.result.clashes.length,
          tx,
        )
      : null;
  const tone = sajuTone(character);
  const sayLine =
    view === "year"
      ? year.line[askVoice[character]]
      : view === "month"
        ? month.line[askVoice[character]]
        : compat && pair
          ? tx ? compat.line(pair.name) : tone.pairReact(compat.line(pair.name))
          : tx ? sajuReactIntl(tx, character, first.stem, year.title) : tone.react({
              image: first.image,
              trait: first.trait,
              strengthN: first.strengthN,
              cautionN: first.cautionN,
              bond: first.bond,
              yearTitle: year.title,
            });

  const kicker =
    view === "pair" && pair
      ? uiText("pairTitle", { name, partner: pair.name })
      : uiText("readingTitle", { name, topic: uiText(view === "year" ? "year" : view === "month" ? "month" : "sajuName") });
  const title =
    view === "first" ? first.headline : view === "year" ? year.title : view === "month" ? month.title : compat!.title;
  const bondKicker = { first: uiText("bondFirst", { name }), year: uiText("bondYear", { name }), month: uiText("bondMonth", { name }), pair: "" }[view];
  const bond = view === "first" ? first.bond : view === "year" ? year.bond : view === "month" ? month.bond : "";

  const bar = (label: string, value: number, top = false) => (
    <span
      className={styles.bar}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      data-top={top || undefined}
    >
      <i style={{ width: `${value}%` }} />
    </span>
  );
  const kv = (rows: readonly (readonly [string, string])[], layout?: "cols" | "stack") => (
    <dl className={styles.kv} data-layout={layout}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <FanText as="dt" role="meta">
            {label}
          </FanText>
          <FanText as="dd" role="item">
            {value}
          </FanText>
        </div>
      ))}
    </dl>
  );
  const chips = (
    items: readonly { label: string; mark?: "good" | "rest"; current: boolean }[],
    names: { good: string; rest: string },
  ) => (
    <ol className={styles.chips} style={{ "--n": items.length } as CSSProperties}>
      {items.map((item) => (
        <li
          key={item.label}
          data-row=""
          data-mark={item.mark}
          data-current={item.current || undefined}
          aria-current={item.current ? "date" : undefined}
        >
          <FanText role={item.mark || item.current ? "label" : "meta"}>{item.label}</FanText>
          {item.mark && <span className={styles.srOnly}>{`, ${names[item.mark]}`}</span>}
        </li>
      ))}
    </ol>
  );
  const stats = (items: readonly (readonly [string, string])[]) => (
    <div className={styles.stats} style={{ "--cols": items.length } as CSSProperties}>
      {items.map(([label, value]) => (
        <div key={label}>
          <FanText role="meta">{label}</FanText>
          <FanText role="item">{value}</FanText>
        </div>
      ))}
    </div>
  );
  // 풀이 근거(계산 값 + 쉬운 풀이)와 영역별 풀이. 궁합은 두 사람 값이라 여기서 다루지 않는다.
  const depth =
    view === "pair" ? null : (
      <>
        {view !== "first" && (
          <ReadingBasis className={styles.section} title={uiText("basis")} rows={sajuBasis(chart, at, view, tx)} />
        )}
        <ReadingDomains
          className={styles.section}
          openWide={view === "first"}
          title={uiText("areas")}
          items={sajuDomains(chart, at, view, tx).map((item) => ({
            key: item.key,
            label: uiText(item.key),
            meta: item.levelName,
            basis: item.basis,
            sentences: item.sentences,
          }))}
        />
      </>
    );
  const bondCard =
    view !== "pair" ? (
      <section className={`${styles.panel} ${styles.bondPanel}`}>
        <FanText as="p" role="meta">
          {bondKicker}
        </FanText>
        <FanHeading>{bond}</FanHeading>
        <Rewards locale={locale} points={points} exp={exp} />
      </section>
    ) : (
      <div className={styles.pairReward}>
        <Rewards locale={locale} points={points} exp={exp} />
      </div>
    );

  async function saveAdvice() {
    try {
      const advice = view === "first" ? first.keywords[0].act : compat?.together ?? sayLine;
      await saveAdviceImage(hero(character), new Intl.DateTimeFormat(locale).format(at), advice);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        showFanToast({ title: uiText("retry"), tone: "error" });
      }
    }
  }

  const actions =
    view === "pair" ? (
      <ResultActions locale={locale} lead={<FanAction onClick={onPair}>{uiText("otherPartner")}</FanAction>} />
    ) : (
      <ResultActions locale={locale} sharing={sharing} onShare={() => setShareOpen(true)} />
    );

  const primaryAction = (
    <FanAction variant="primary" fullWidth {...(view === "pair" ? { disabled: sharing, onClick: () => onShare(defaultShareVia()) } : onAsk ? { onClick: onAsk } : { href: `/chemi?locale=${locale}` })}>
      <ReadingText id={view === "pair" ? "shareFriend" : onAsk ? "askFromResult" : "otherFortunes"} />
      {view !== "pair" && onAsk ? <AskCount left={askLeft} /> : null}
    </FanAction>
  );

  return (
    <article data-saju-result={view} className={styles.layout}>
      <div className={styles.toolbar}>
        <FanAction
          onClick={view === "first" ? onScene : onBack}
          ariaLabel={backLabel ?? uiText("back")}
          leadingIcon={<FanIcon icon={ChevronLeft} />}
          className={styles.round}
        />
        <FanText role="label" className={styles.chip}>
          {name}
        </FanText>
      </div>
      <div className={styles.main}>
        <header className={styles.head}>
          <FanText as="p" role="meta">
            {kicker}
          </FanText>
          <FanHeading as="h1">{title}</FanHeading>
          {view === "first" && (
            <>
              <picture className={`${styles.hero} ${styles.mobileHero}`}>
                <img src={hero(character)} alt="" />
              </picture>
              <FanText as="p" role="label" className={styles.dayLine}>
                <FanHanja role="inline">{first.day.hanja}</FanHanja> · {first.day.read}
              </FanText>
              <FanText as="p" role="body" className={styles.opening}>
                {sajuOpening(character, first.stem, tx)}
              </FanText>
            </>
          )}
          {view === "pair" && pair && !pair.timeKnown && (
            <FanText as="p" role="meta">
              {uiText("pairNoTime", { name: pair.name })}
            </FanText>
          )}
          {view !== "first" && (
            <picture className={styles.hero}>
              <img src={hero(character)} alt="" />
            </picture>
          )}
        </header>

        {view === "first" && (
          <>
            <ChartPanel chart={chart} art={hero(character)} onBirthTime={onBirthTime} />
            <div className={styles.firstLead}>
              <dl className={`${styles.kv} ${styles.keywords}`} data-layout="cols">
                {first.keywords.map((item) => (
                  <div key={item.kind} data-keyword={item.kind}>
                    <FanText as="dt" role="meta">
                      {item.label}
                    </FanText>
                    <dd>
                      <FanText as="strong" role="item">
                        {item.name}
                      </FanText>
                      <FanText as="span" role="meta">
                        {item.act}
                      </FanText>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className={styles.cols}>
              <ElementBlock chart={chart} locale={locale} />
              <NatureBlock chart={chart} />
            </div>
            <div className={styles.cols}>
              <StrengthBlock chart={chart} locale={locale} />
              <TenGodBlock chart={chart} />
            </div>
            <div className={styles.cols}>
              <RelationBlock chart={chart} />
              <YearFlowBlock chart={chart} at={at} />
            </div>
          </>
        )}

        {view === "year" && (
          <>
            <div className={styles.summary}>
              <section className={`${styles.panel} ${styles.split}`}>
                <div className={styles.block}>
                  <FanHeading>{year.name}</FanHeading>
                  <FanText as="p" role="meta">
                    {year.span}
                  </FanText>
                  {year.beforeSpring && (
                    <FanText as="p" role="meta">
                      <ReadingText id="springNote" />
                    </FanText>
                  )}
                  {stats([[uiText("yearGrade"), year.grade]])}
                  {stats(year.rate.map((item) => [item.label, item.level] as const))}
                </div>
              </section>
            </div>
            <section className={styles.section}>
              <FanHeading><ReadingText id="months" /></FanHeading>
              {chips(year.months, { good: uiText("goodMonth"), rest: uiText("restMonth") })}
            </section>
            <section className={styles.section}>
              {kv(
                [
                  [uiText("goodMonth"), year.good],
                  ...(year.rest ? [[uiText("restMonth"), year.rest] as const] : []),
                  ...(year.past ? [[uiText("pastFlow"), year.past] as const] : []),
                  [uiText("helpEnergy"), year.help],
                ],
                "cols",
              )}
            </section>
          </>
        )}

        {view === "month" && (
          <>
            <div className={styles.summary}>
              <section className={`${styles.panel} ${styles.split}`}>
                <div className={styles.block}>
                  <FanHeading>{month.name}</FanHeading>
                  <FanText as="p" role="meta">
                    {month.span}
                  </FanText>
                  {stats(month.rate.map((item) => [item.label, item.level] as const))}
                </div>
              </section>
            </div>
            <section className={styles.section}>
              <FanHeading><ReadingText id="weekly" /></FanHeading>
              {chips(month.weeks, { good: uiText("strongWeek"), rest: uiText("restWeek") })}
            </section>
            <section className={styles.section}>
              {kv(
                [
                  [uiText("strongWeek"), month.strong],
                  ...(month.rest ? [[uiText("restWeek"), month.rest] as const] : []),
                  ...(month.past ? [[uiText("pastFlow"), month.past] as const] : []),
                  [uiText("freshEnergy"), month.nextTerm],
                ],
                "cols",
              )}
            </section>
          </>
        )}

        {view === "pair" && compat && pair && (
          <section className={`${styles.panel} ${styles.pairPanel}`}>
            <PairEvidence result={pair.result} name={pair.name} locale={locale} />
            <div className={styles.block}>
              <FanHeading>{uiText("pairMe", { name: pair.name })}</FanHeading>
              <div className={styles.bars}>
                {pair.result.charts
                  ? pairJudgments(
                      ...pair.result.dayStems,
                      pair.result.combinations.length,
                      pair.result.clashes.length,
                      tx,
                    ).map((row) => (
                      <div className={styles.barRowWide} key={row.label}>
                        <FanText role="label">{row.label}</FanText>
                        <FanText role="item">{row.level}</FanText>
                      </div>
                    ))
                  : compat.rows.map((row) => (
                      <div className={styles.barRowWide} key={row.label}>
                        <FanText
                          role={row.top ? "label" : "meta"}
                          className={styles.topLabel}
                          data-top={row.top || undefined}
                        >
                          {row.label}
                        </FanText>
                        <FanText role="item">{row.levelName ?? row.level}</FanText>
                        {bar(row.label, levelWidth[row.level], row.top)}
                      </div>
                    ))}
              </div>
              {!pair.result.charts &&
                compat.notes.map((note) => (
                  <FanText as="p" role="meta" className={styles.pairNote} key={note.label}>
                    {note.label}: {note.text}
                  </FanText>
                ))}
            </div>
            {kv(
              [
                [uiText("bothEnergy"), compat.powers],
                [uiText("clash"), compat.clash],
                [uiText("togetherWhen"), compat.together],
              ],
              "stack",
            )}
          </section>
        )}

        {depth}

        <div className={styles.mobileActions}>{actions}</div>
        <footer className={styles.legal}>
          <FanText as="p" role="meta">
            <ReadingText id="outlookNote" />
          </FanText>
          {view === "pair" && (
            <FanText as="p" role="meta">
              <ReadingText id="relationshipNote" />
            </FanText>
          )}
        </footer>
      </div>

      <aside className={styles.side}>
        <div className={styles.dock}>
          <section className={styles.reaction}>
            <img src={`/chemi/saju/avatar-${character}-v1.jpg`} alt="" />
            <FanText as="strong" role="item" className={styles.said}>
              {name}
            </FanText>
            <FanText as="p" role="body">
              {sayLine}
            </FanText>
          </section>
          {!mobileAction && <div className={styles.cta}>{primaryAction}</div>}
          <div className={styles.desktopOnly}>{actions}</div>
        </div>
        {view !== "pair" && bondCard}
        {(view === "year" || view === "month") && (
          <nav className={styles.nextList} aria-label={uiText("deeper")}>
            <FanAction variant="text" className={styles.nextItem} onClick={onTopics}>
              <span className={styles.nextRow}>
                <FanText role="item">{uiText("otherTopics")}</FanText>
                <FanIcon icon={ChevronRight} />
              </span>
            </FanAction>
          </nav>
        )}
        {view === "first" && (
          <nav className={styles.nextList} aria-label={uiText("deeper")}>
            <FanText as="p" role="item" className={styles.nextTitle}>
              {uiText("deeper")}</FanText>
            {(
              [
                [uiText("year"), "year"],
                [uiText("month"), "month"],
              ] as const
            ).map(([label, target]) => (
              <FanAction variant="text" key={label} className={styles.nextItem} onClick={() => onGo(target)}>
                <span className={styles.nextRow}>
                  <FanText role="item">{label}</FanText>
                  <FanText role="meta">{uiText("free")}</FanText>
                  <FanIcon icon={ChevronRight} />
                </span>
              </FanAction>
            ))}
            <FanAction variant="text" className={styles.nextItem} onClick={onPair}>
              <span className={styles.nextRow}>
                <FanText role="item">{uiText("match")}</FanText>
                <FanText role="meta"><ReadingText id="dailyFree" /></FanText>
                <FanIcon icon={ChevronRight} />
              </span>
            </FanAction>
          </nav>
        )}
      </aside>
      {mobileAction && <div className={styles.mobileCta}>{primaryAction}</div>}
      <ResultLoop locale={locale} content="saju" character={character} />
      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        sharing={sharing}
        onShare={(via) => {
          setShareOpen(false);
          onShare(via);
        }}
      >
        <FanAction onClick={saveAdvice}><ReadingText id="saveAdvice" /></FanAction>
        {view === "first" && (
          <FanAction
            onClick={() => {
              setShareOpen(false);
              onScene();
            }}
          >
            <ReadingText id="replay" />
          </FanAction>
        )}
      </ShareSheet>
    </article>
  );
}

function Rewards({ locale, points, exp }: { locale: AppLocale; points: number; exp: number }) {
  const uiText = useReadingCopy();
  return (
    <div className={styles.rewardRow}>
      {points > 0 && <EarnBadge locale={locale} points={points} variant="inline" />}
      {exp > 0 && <FanText role="meta">{uiText("affinityGain", { exp: exp })}</FanText>}
    </div>
  );
}
