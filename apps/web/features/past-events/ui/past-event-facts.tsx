import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { INSTAGRAM_COUNTS_AS_OF, PAST_EVENT_KEYS, PAST_EVENT_NOTICES, PAST_EVENTS } from "../domain";
import { pastEventDetail, pastEventMetricText, pastEventsText } from "../copy";
import styles from "./past-events.module.css";

/**
 * 지난 이벤트 카드가 여는 공지 화면에, 카드에서 뺀 것 가운데 공지 본문에 없는 것만 적는다(제보 199410 "작은 글씨 상세는 상세페이지에서").
 * 경품 수량·당첨 수는 본문이 이미 적고 있어 다시 적지 않고, 남는 것은 티켓 판매처·장소와 인스타 게시물 수치다. 남는 것이 없으면 그리지 않는다.
 */
export function PastEventFacts({ locale, noticeSlug }: { locale: AppLocale; noticeSlug: string }) {
  const key = PAST_EVENT_KEYS.find(item => PAST_EVENT_NOTICES[item].includes(noticeSlug));
  if (!key) return null;
  const detail = pastEventDetail(locale, key);
  const facts = PAST_EVENTS.find(event => event.key === key)!.facts.filter(fact => fact.kind.startsWith("instagram"));
  if (!detail && facts.length === 0) return null;
  return <div className={styles.facts} data-past-event-facts={key}>
    {detail ? <FanText as="p" role="body">{detail}</FanText> : null}
    {facts.length > 0 ? <FanText as="p" role="body">{facts.map(fact => pastEventMetricText(locale, fact.kind, fact.value)).join(" · ")}</FanText> : null}
    {facts.length > 0 ? <FanText as="p" role="meta">{pastEventsText(locale, "instagramAsOf").replace("{date}", INSTAGRAM_COUNTS_AS_OF)}</FanText> : null}
  </div>;
}
