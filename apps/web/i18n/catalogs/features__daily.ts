import type { AppLocale } from "@/i18n/locales";

type Text = Record<AppLocale, string>;
const text = (ko: string, en: string, ja: string, zhHans: string, zhHant: string, es: string, id: string, vi: string, th: string, pt: string, fr: string, ru: string, mn: string): Text =>
  ({ ko, en, ja, "zh-Hans": zhHans, "zh-Hant": zhHant, es, id, vi, th, pt, fr, ru, mn });

const copy = {
  title: text("일상", "Lifestyle", "ライフスタイル", "日常", "日常", "Día a día", "Keseharian", "Đời thường", "ไลฟ์สไตล์", "Dia a dia", "Quotidien", "Будни", "Өдөр тутам"),
  all: text("전체", "All", "すべて", "全部", "全部", "Todo", "Semua", "Tất cả", "ทั้งหมด", "Tudo", "Tout", "Все", "Бүгд"),
  empty: text("올라온 일상이 없습니다", "No posts yet", "投稿がありません", "还没有内容", "尚無內容", "No hay publicaciones", "Belum ada postingan", "Chưa có bài đăng", "ยังไม่มีโพสต์", "Não há publicações", "Aucune publication", "Публикаций нет", "Нийтлэл алга"),
  failed: text("게시물을 불러오지 못했습니다", "Couldn’t load posts", "投稿を読み込めませんでした", "内容加载失败", "內容載入失敗", "No se pudieron cargar las publicaciones", "Postingan gagal dimuat", "Không tải được bài đăng", "โหลดโพสต์ไม่ได้", "Não foi possível carregar as publicações", "Impossible de charger les publications", "Не удалось загрузить публикации", "Нийтлэлийг ачаалж чадсангүй"),
  viewFanpage: text("팬페이지 보기", "View fan pages", "ファンページを見る", "查看粉丝页面", "查看粉絲頁面", "Ver páginas de fans", "Lihat halaman fan", "Xem trang fan", "ดูแฟนเพจ", "Ver páginas de fãs", "Voir les pages de fans", "Открыть фан-страницы", "Фэн хуудас үзэх"),
  viewAll: text("전체 보기", "View all", "すべて見る", "查看全部", "查看全部", "Ver todo", "Lihat semua", "Xem tất cả", "ดูทั้งหมด", "Ver tudo", "Tout voir", "Показать все", "Бүгдийг үзэх"),
  others: text("{0}의 다른 일상", "More from {0}", "{0}の他の投稿", "{0}的更多内容", "{0}的更多內容", "Más de {0}", "Lainnya dari {0}", "Bài khác của {0}", "โพสต์อื่นของ {0}", "Mais de {0}", "Plus de {0}", "Ещё от {0}", "{0}-ийн бусад нийтлэл"),
  likes: text("좋아요 {0}", "Likes {0}", "いいね {0}", "赞 {0}", "讚 {0}", "Me gusta {0}", "Suka {0}", "Thích {0}", "ถูกใจ {0}", "Curtidas {0}", "J’aime {0}", "Нравится {0}", "Таалагдсан {0}"),
} satisfies Record<string, Text>;

export function dailyCopy(locale: AppLocale) {
  return (key: keyof typeof copy, value?: string | number) => copy[key][locale].replace("{0}", value === undefined ? "" : String(value));
}
