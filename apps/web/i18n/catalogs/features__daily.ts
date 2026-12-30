import type { AppLocale } from "@/i18n/locales";

type Text = Record<AppLocale, string>;
const text = (ko: string, en: string, ja: string, zhHans: string, zhHant: string, es: string, id: string, vi: string, th: string, pt: string, fr: string, ru: string, mn: string): Text =>
  ({ ko, en, ja, "zh-Hans": zhHans, "zh-Hant": zhHant, es, id, vi, th, pt, fr, ru, mn });

const copy = {
  title: text("일상", "Lifestyle", "ライフスタイル", "日常", "日常", "Día a día", "Keseharian", "Đời thường", "ไลฟ์สไตล์", "Dia a dia", "Quotidien", "Будни", "Өдөр тутам"),
  all: text("전체", "All", "すべて", "全部", "全部", "Todo", "Semua", "Tất cả", "ทั้งหมด", "Tudo", "Tout", "Все", "Бүгд"),
  empty: text("아직 올라온 일상이 없어요", "No posts yet", "まだ投稿がありません", "还没有内容", "尚無內容", "Aún no hay publicaciones", "Belum ada postingan", "Chưa có bài đăng", "ยังไม่มีโพสต์", "Ainda não há publicações", "Aucune publication pour le moment", "Публикаций пока нет", "Одоогоор нийтлэл алга"),
  failed: text("일상을 불러오지 못했어요", "Couldn’t load posts", "投稿を読み込めませんでした", "内容加载失败", "內容載入失敗", "No se pudieron cargar las publicaciones", "Postingan gagal dimuat", "Không tải được bài đăng", "โหลดโพสต์ไม่ได้", "Não foi possível carregar as publicações", "Impossible de charger les publications", "Не удалось загрузить публикации", "Нийтлэлийг ачаалж чадсангүй"),
  more: text("더 보기", "More", "もっと見る", "查看更多", "查看更多", "Ver más", "Lihat lainnya", "Xem thêm", "ดูเพิ่มเติม", "Ver mais", "Voir plus", "Ещё", "Цааш үзэх"),
  places: text("장소 {0}", "Places {0}", "場所 {0}", "地点 {0}", "地點 {0}", "Lugares {0}", "Tempat {0}", "Địa điểm {0}", "สถานที่ {0}", "Lugares {0}", "Lieux {0}", "Места {0}", "Газар {0}"),
  likes: text("좋아요 {0}", "Likes {0}", "いいね {0}", "赞 {0}", "讚 {0}", "Me gusta {0}", "Suka {0}", "Thích {0}", "ถูกใจ {0}", "Curtidas {0}", "J’aime {0}", "Нравится {0}", "Таалагдсан {0}"),
  comments: text("댓글 {0}", "Comments {0}", "コメント {0}", "评论 {0}", "留言 {0}", "Comentarios {0}", "Komentar {0}", "Bình luận {0}", "ความคิดเห็น {0}", "Comentários {0}", "Commentaires {0}", "Комментарии {0}", "Сэтгэгдэл {0}"),
} satisfies Record<string, Text>;

export function dailyCopy(locale: AppLocale) {
  return (key: keyof typeof copy, value?: string | number) => copy[key][locale].replace("{0}", value === undefined ? "" : String(value));
}
