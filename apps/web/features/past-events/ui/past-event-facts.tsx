import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { INSTAGRAM_COUNTS_AS_OF, PAST_EVENT_KEYS, PAST_EVENT_NOTICES, PAST_EVENTS, SERVER_COUNTED_EVENTS } from "../domain";
import { pastEventDetail, pastEventMetricText, pastEventsText } from "../copy";
import styles from "./past-events.module.css";

/**
 * 지난 이벤트 카드가 여는 공지 화면에 그 행사의 경품·방식과 공개 수치를 적는다(제보 199410 "작은 글씨 상세는 상세페이지에서").
 * 공지 본문은 환경마다 DB 에 있어 이 내용이 빠진 곳이 있고 한국어·영어뿐이라, 카드에 있던 줄을 선택 언어 그대로 옮긴다.
 */
export function PastEventFacts({ locale, noticeSlug }: { locale: AppLocale; noticeSlug: string }) {
  const key = PAST_EVENT_KEYS.find(item => PAST_EVENT_NOTICES[item].includes(noticeSlug));
  if (!key) return null;
  const detail = pastEventDetail(locale, key);
  // 카드에 이미 대표 수로 나온 수치는 다시 적지 않는다.
  const facts = PAST_EVENTS.find(event => event.key === key)!.facts.slice(SERVER_COUNTED_EVENTS.includes(key) ? 0 : 1);
  if (!detail && facts.length === 0) return null;
  return <div className={styles.facts} data-past-event-facts={key}>
    {detail ? <FanText as="p" role="body">{detail}</FanText> : null}
    {facts.length > 0 ? <FanText as="p" role="body">{facts.map(fact => pastEventMetricText(locale, fact.kind, fact.value)).join(" · ")}</FanText> : null}
    {facts.some(fact => fact.kind.startsWith("instagram")) ? <FanText as="p" role="meta">{pastEventsText(locale, "instagramAsOf").replace("{date}", INSTAGRAM_COUNTS_AS_OF)}</FanText> : null}
  </div>;
}
