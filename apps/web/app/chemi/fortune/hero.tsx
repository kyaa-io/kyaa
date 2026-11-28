import styles from "./result.module.css";

export function FortuneHero({ character }: { character: string }) {
  const changha = character === "changha";
  return (
    <picture className={styles.hero}>
      {changha && (
        <source media="(min-width: 48rem)" srcSet="/chemi/fortune/fortune-v1.webp 1x, /chemi/fortune/fortune-v1@2x.webp 2x" />
      )}
      <img src={changha ? "/chemi/fortune/fortune-v1.webp" : `/chemi/fortune/fortune-${character}-wide-v2.webp`} alt="" />
    </picture>
  );
}
