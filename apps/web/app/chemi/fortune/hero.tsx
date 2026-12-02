import styles from "./result.module.css";

export function FortuneHero({ character }: { character: string }) {
  const changha = character === "changha";
  return (
    <picture className={styles.hero}>
      {changha && (
        <source media="(min-width: 48rem)" srcSet="/chemi/fortune/fortune-changha-gat-v3.webp" />
      )}
      <img src={changha ? "/chemi/fortune/fortune-changha-gat-v3.webp" : `/chemi/fortune/fortune-${character}-wide-v2.webp`} alt="" data-character={character} />
    </picture>
  );
}
