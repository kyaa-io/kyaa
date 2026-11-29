import type { AppLocale } from "@/i18n/locales";

/**
 * 크리에이터·케미 캐릭터 이름의 언어별 표기(CREATOR-NAME-I18N-1122, FB-1129-I18N-LEAK-LINT).
 * DB(celebrity_localizations)에는 ko·en 두 칸만 있어서, 다른 언어 화면은 여기 표기를 먼저 쓴다.
 * 창하·엘리나·유나 표기는 케미 게임 문구(app/chemi/games)와 board p2c-plan chemi-copy-i18n 기준과 같다.
 * 라틴 문자 언어·중국어는 영문 표기를 쓰고(한자 이름을 지어내지 않음), 일본어는 가타카나, 태국어·러시아어는 음역.
 * 영문 브랜드 표기(NCHIVE·We;Na·ARYEOM·ifew 등)는 음역하지 않고 모든 비한국어 화면에서 영문 표기를 쓴다.
 * 한국어 화면이 아닌데 저장된 이름이 한글이면(영문 칸이 비었거나 한국어 데이터가 섞인 때) 이 표의 영문 표기를 쓴다.
 * 새 크리에이터는 영문 이름을 CMS 에 넣고, 일본어·태국어·러시아어 표기가 필요하면 여기에 한 줄을 더한다.
 */
import { hasHangul } from "@/i18n/hangul";
type NameRow = { ko: string; latin: string; ja?: string; th?: string; ru?: string };

const rows: Readonly<Record<string, NameRow>> = {
  changha: { ko: "창하", latin: "Changha", ja: "チャンハ", th: "ชางฮา", ru: "Чанха" },
  elina: { ko: "엘리나", latin: "Elina", ja: "エリナ", th: "เอลินา", ru: "Элина" },
  yuna: { ko: "유나", latin: "Yuna", ja: "ユナ", th: "ยูนา", ru: "Юна" },
  dosa: { ko: "kyaa 도사", latin: "kyaa Dosa", ja: "kyaa ドサ", th: "kyaa โดซา", ru: "kyaa Доса" },
  "jenny-jeong": { ko: "정제니", latin: "Jenny Jeong", ja: "ジェニー・チョン", th: "เจนนี่ จอง", ru: "Дженни Чон" },
  "park-myungho": { ko: "박명호", latin: "Myungho Park", ja: "パク・ミョンホ", th: "พัก มย็องโฮ", ru: "Пак Мёнхо" },
  hyunji: { ko: "현지", latin: "Hyunji", ja: "ヒョンジ", th: "ฮยอนจี", ru: "Хёнджи" },
  "thisisj-official": { ko: "재희", latin: "Jaehee", ja: "ジェヒ", th: "แจฮี", ru: "Джэхи" },
  hiroro: { ko: "히로로", latin: "Hiroro", ja: "ヒロロ", th: "ฮิโรโระ", ru: "Хироро" },
  "mmnoo-s": { ko: "김민주", latin: "Kim Minju", ja: "キム・ミンジュ", th: "คิม มินจู", ru: "Ким Минджу" },
  "mmnoo-s-dev": { ko: "김민주", latin: "Kim Minju", ja: "キム・ミンジュ", th: "คิม มินจู", ru: "Ким Минджу" },
  knowingstudy: { ko: "아는공부", latin: "Knowing Study" },
  nchive: { ko: "엔카이브", latin: "NCHIVE" },
  wena: { ko: "위나", latin: "We;Na" },
  aryeom: { ko: "아렴", latin: "ARYEOM" },
  ifewknow: { ko: "이퓨", latin: "ifew" },
};

/**
 * 화면에 보일 이름. ko 화면은 늘 한국어 이름이라 한국어 대사(조사 포함)는 그대로다.
 * 그 밖: 일본어·태국어·러시아어는 이 표의 표기, 나머지는 서버가 준 한글 아닌 이름 → 이 표의 영문 → (표에 없으면) 저장된 이름 → slug.
 */
export function creatorName(slug: string, locale: AppLocale, stored?: string | null): string {
  const row = Object.hasOwn(rows, slug) ? rows[slug] : undefined;
  const kept = stored?.trim();
  if (!row) return kept || slug;
  if (locale === "ko") return kept || row.ko;
  if (locale === "ja" || locale === "th" || locale === "ru") return row[locale] ?? row.latin;
  return kept && !hasHangul(kept) ? kept : row.latin;
}

/** 표에 언어별 표기가 있는 slug(시험·누락 검사용). */
export const creatorNameSlugs: readonly string[] = Object.keys(rows);
