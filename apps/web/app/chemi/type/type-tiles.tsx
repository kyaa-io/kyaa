import { FanAction } from "@/components/fan-ui/fan-action";
import { FanText } from "@/components/fan-ui/fan-text";
import styles from "./type-screen.module.css";

/** 4글자 타일 한 줄. 같은 글자 표시(marks)와 글자별 아래 글·바꾸기 행동을 선택으로 받는다. */
export function LetterTiles({ letters, size, names, captions, marks, onFlip, flipLabel }: Readonly<{
  letters: string;
  size: "sm" | "lg";
  names?: readonly string[];
  captions?: readonly string[];
  /** 자리마다 true 면 채운 타일, false 면 테두리 타일. */
  marks?: readonly boolean[];
  onFlip?: readonly ((() => void) | null)[];
  flipLabel?: string;
}>) {
  return (
    <ul className={styles.tiles} data-size={size} data-labelled={names || captions ? "" : undefined} aria-label={letters}>
      {[...letters].map((letter, index) => (
        <li key={index} data-row="">
          <span className={styles.tile} data-filled={marks ? marks[index] : true}><FanText role="item">{letter}</FanText></span>
          {names && <FanText role="meta">{names[index]}</FanText>}
          {captions && <FanText role="label">{captions[index]}</FanText>}
          {onFlip?.[index] && <FanAction variant="text" size="sm" onClick={onFlip[index]!}>{flipLabel}</FanAction>}
        </li>
      ))}
    </ul>
  );
}
