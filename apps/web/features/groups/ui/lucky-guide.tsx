import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { luckyMileageCost, luckyMileageDailyLimits } from "@/features/benefit/lucky-mileage";
import { capsuleMachineCopy } from "@/features/capsule-machine/copy";
import { formatMileage } from "@/i18n/format-mileage";
import type { AppLocale } from "@/i18n/locales";
import { luckyGuideLines, luckyGuidePrizes } from "./lucky-guide-copy";
import styles from "./lucky-guide.module.css";

/** 럭키드로우 카드 아래의 작은 안내(대표 11/30, 196121): 응모 방법·확률과 아직 후보인 상품 표. 응모 버튼 상태는 바꾸지 않는다. */
export function LuckyGuide({ locale }: { locale: AppLocale }) {
  const text = luckyGuideLines(locale), { products, fanGoods } = luckyGuidePrizes(locale);
  const limits = Object.values(luckyMileageDailyLimits);
  const methods = [
    text.exchange,
    text.cost.replace("{one}", formatMileage(luckyMileageCost(1), locale)).replace("{ten}", formatMileage(luckyMileageCost(10), locale)),
    text.limit.replace("{min}", String(Math.min(...limits))).replace("{max}", String(Math.max(...limits))),
    text.odds,
  ];
  return <div className={styles.guide} data-lucky-guide="">
    <div className={styles.columns}>
      <div className={styles.how}>
        <FanText as="p" role="label">{text.how}</FanText>
        <ul className={styles.methods}>{methods.map(line => <li data-row key={line}><FanText role="meta">{line}</FanText></li>)}</ul>
      </div>
      <div className={styles.prizes}>
        <table className={styles.table}>
          <caption><span className={styles.caption}><FanText role="label">{text.candidates}</FanText><FanTag tone="neutral">{capsuleMachineCopy(locale).text("soon")}</FanTag></span></caption>
          <thead><tr><th scope="col"><FanText role="label">{text.product}</FanText></th><th scope="col"><FanText role="label">{text.fanGoods}</FanText></th></tr></thead>
          <tbody>{fanGoods.map((goods, index) => <tr key={goods}>
            <td>{products[index] ? <FanText role="meta">{products[index]}</FanText> : null}</td>
            <td><FanText role="meta">{goods}</FanText></td>
          </tr>)}</tbody>
        </table>
        <FanText as="p" role="meta">{text.notFinal}</FanText>
      </div>
    </div>
  </div>;
}
