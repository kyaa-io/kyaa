import { FanText } from "@/components/fan-ui/fan-text";
import { chartOrder, creatorTypes, matchLevel, matchLevels, personalityCreators, type MatchLevel, type PersonalityCreator } from "@/features/chemi/domain/personality-match";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import styles from "./type-chart.module.css";

const levelKeys = { 4: "level4", 3: "level3", 2: "level2", 1: "level1" } as const;
const favoriteOf = (type: string) => personalityCreators.find((creator) => creatorTypes[creator] === type) ?? null;

/**
 * 16×16 궁합표(코드로 그림). 칸 색은 한 가지 강조색의 네 단계이고, 칸마다 단계 이름이 글자로 들어 있다
 * (390 에서는 보이고 넓은 화면에서는 읽어 주는 글만). 줄 = 내 유형, 열 = 상대 유형이며 표는 대칭이다.
 * 390 은 최애 세 명의 열만 보여 가로 스크롤을 없앤다.
 * 강조: 줄 머리 = rows, 열 머리 = 최애 세 명(선택한 최애가 있으면 그 한 명), 두 줄·열이 만나는 칸에 테두리.
 */
export function TypeChart({ copy, locale, me, creator }: Readonly<{ copy: PersonalityCopy; locale: AppLocale; me: string | null; creator: PersonalityCreator | null }>) {
  const { ui } = copy;
  const levelName = (level: MatchLevel) => ui[levelKeys[level]];
  const columnHits = new Set<string>((creator ? [creator] : personalityCreators).map((value) => creatorTypes[value]));
  const rowHits = new Set<string>(me ? [me] : personalityCreators.map((value) => creatorTypes[value]));
  return (
    <section className={styles.chart} data-type-chart="" aria-label={ui.chartLabel}>
      <table className={styles.table}>
        <thead>
          <tr>
            <td />
            {chartOrder.map((type) => {
              const favorite = favoriteOf(type);
              return (
                <th key={type} scope="col" data-favorite={favorite ? "" : undefined} data-hit={columnHits.has(type) ? "" : undefined}>
                  {favorite && <img className={styles.face} src={`/chemi/grow/face-${favorite}-v1.webp`} width={24} height={24} alt="" />}
                  <FanText role="label">{type}</FanText>
                  {favorite && <FanText role="meta" className={styles.levelText}>{creatorName(favorite, locale)}</FanText>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {chartOrder.map((row) => (
            <tr key={row}>
              <th scope="row" data-hit={rowHits.has(row) ? "" : undefined}><FanText role="label">{row}</FanText></th>
              {chartOrder.map((column) => {
                const level = matchLevel(row, column);
                const hit = rowHits.has(row) && columnHits.has(column);
                return (
                  <td key={column} data-level={level} data-favorite={favoriteOf(column) ? "" : undefined} data-hit={hit ? "" : undefined} aria-current={hit && me && creator ? "true" : undefined}>
                    <FanText role="meta" className={styles.levelText}>{levelName(level)}</FanText>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className={styles.legend}>
        {matchLevels.map((level) => (
          <li key={level} data-row=""><span className={styles.swatch} data-level={level} /><FanText role="meta">{levelName(level)}</FanText></li>
        ))}
      </ul>
    </section>
  );
}
