import type { AppLocale } from "@/i18n/locales";
export const shortsTitle: Record<AppLocale, string> = {
  ko: "숏폼", get mn() { return this.en; }, en: "Shorts", ja: "ショート", "zh-Hans": "短视频", "zh-Hant": "短影片",
  es: "Shorts", id: "Shorts", vi: "Shorts", th: "ช็อตส์", pt: "Shorts", fr: "Shorts", ru: "Shorts",
};
export const shortsEmpty: Record<AppLocale, string> = {
  ko: "아직 숏폼 없음", get mn() { return this.en; }, en: "No Shorts yet", ja: "ショートはまだありません", "zh-Hans": "暂无短视频", "zh-Hant": "目前沒有短影片",
  es: "Aún no hay Shorts", id: "Belum ada Shorts", vi: "Chưa có Shorts", th: "ยังไม่มีช็อตส์", pt: "Ainda não há Shorts", fr: "Aucun Short pour l’instant", ru: "Пока нет Shorts",
};
export const shortsNoComments: Record<AppLocale, string> = {
  ko: "아직 댓글 없음", get mn() { return this.en; }, en: "No comments yet", ja: "コメントはまだありません", "zh-Hans": "暂无评论", "zh-Hant": "目前沒有留言",
  es: "Aún no hay comentarios", id: "Belum ada komentar", vi: "Chưa có bình luận", th: "ยังไม่มีความคิดเห็น", pt: "Ainda não há comentários", fr: "Aucun commentaire pour l’instant", ru: "Пока нет комментариев",
};
