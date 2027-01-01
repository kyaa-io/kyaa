import type { AppLocale } from "@/i18n/locales";

type Text = Record<AppLocale, string>;
const text = (ko: string, en: string, ja: string, zhHans: string, zhHant: string, es: string, id: string, vi: string, th: string, pt: string, fr: string, ru: string, mn: string): Text =>
  ({ ko, en, ja, "zh-Hans": zhHans, "zh-Hant": zhHant, es, id, vi, th, pt, fr, ru, mn });

const copy = {
  title: text("일상", "Lifestyle", "ライフスタイル", "日常", "日常", "Día a día", "Keseharian", "Đời thường", "ไลฟ์สไตล์", "Dia a dia", "Quotidien", "Будни", "Өдөр тутам"),
  all: text("전체", "All", "すべて", "全部", "全部", "Todo", "Semua", "Tất cả", "ทั้งหมด", "Tudo", "Tout", "Все", "Бүгд"),
  kinds: text("분류", "Categories", "カテゴリー", "分类", "分類", "Categorías", "Kategori", "Danh mục", "หมวดหมู่", "Categorias", "Catégories", "Категории", "Ангилал"),
  introTitle: text("최애의 일상이 궁금해? 💗", "Curious about your favorite’s everyday life? 💗", "推しの日常、気になる？ 💗", "好奇爱豆的日常吗？💗", "好奇愛豆的日常嗎？💗", "¿Quieres saber cómo es el día a día de tu favorito? 💗", "Penasaran sama keseharian idolamu? 💗", "Tò mò về đời thường của idol bạn mê? 💗", "อยากรู้ชีวิตประจำวันของเมนไหม? 💗", "Quer saber como é o dia a dia do seu favorito? 💗", "Curieux du quotidien de ton artiste préféré ? 💗", "Интересно, как живёт твой айдол? 💗", "Дуртай одынхоо өдөр тутмыг мэдмээр байна уу? 💗"),
  introBody: text("최애가 방문한 장소, 즐겨 입는 패션, 사용하는 뷰티 제품까지! 크리에이터의 일상 속 숨은 취향과 정보를 발견해 보세요.", "The places they visit, the fashion they love, even the beauty products they use! Discover the hidden tastes and finds in creators’ everyday lives.", "推しが訪れた場所、お気に入りのファッション、愛用のコスメまで！クリエイターの日常に隠れた好みと情報を見つけてみてください。", "TA去过的地方、爱穿的时尚单品，还有在用的美妆产品！快来发现创作者日常中隐藏的喜好与信息。", "TA去過的地方、愛穿的時尚單品，還有在用的美妝產品！快來發現創作者日常中隱藏的喜好與資訊。", "Los lugares que visita, la moda que le gusta y hasta los productos de belleza que usa. Descubre los gustos y datos escondidos en el día a día de los creadores.", "Tempat yang dikunjungi, fashion favorit, sampai produk kecantikan yang dipakai! Temukan selera dan info tersembunyi di keseharian para kreator.", "Từ nơi đã ghé thăm, thời trang yêu thích đến mỹ phẩm đang dùng! Hãy khám phá gu và thông tin ẩn trong đời thường của các nhà sáng tạo.", "ทั้งสถานที่ที่ไป แฟชั่นที่ชอบใส่ ไปจนถึงบิวตี้ไอเทมที่ใช้! มาค้นพบรสนิยมและข้อมูลที่ซ่อนอยู่ในชีวิตประจำวันของครีเอเตอร์", "Os lugares que visita, a moda que adora e até os produtos de beleza que usa! Descubra os gostos e as dicas escondidos no dia a dia dos criadores.", "Les lieux visités, la mode adorée et même les produits de beauté utilisés ! Découvrez les goûts et les infos cachés dans le quotidien des créateurs.", "Места, где он бывает, любимая одежда и даже косметика! Открывайте скрытые вкусы и находки в буднях креаторов.", "Очсон газар, дуртай загвар, хэрэглэдэг гоо сайхны бүтээгдэхүүн хүртэл! Бүтээгчдийн өдөр тутмын нуугдмал сонирхол, мэдээллийг олж нээгээрэй."),
  empty: text("올라온 일상이 없습니다", "No posts yet", "投稿がありません", "还没有内容", "尚無內容", "No hay publicaciones", "Belum ada postingan", "Chưa có bài đăng", "ยังไม่มีโพสต์", "Não há publicações", "Aucune publication", "Публикаций нет", "Нийтлэл алга"),
  failed: text("게시물을 불러오지 못했습니다", "Couldn’t load posts", "投稿を読み込めませんでした", "内容加载失败", "內容載入失敗", "No se pudieron cargar las publicaciones", "Postingan gagal dimuat", "Không tải được bài đăng", "โหลดโพสต์ไม่ได้", "Não foi possível carregar as publicações", "Impossible de charger les publications", "Не удалось загрузить публикации", "Нийтлэлийг ачаалж чадсангүй"),
  viewFanpage: text("팬페이지 보기", "View fan pages", "ファンページを見る", "查看粉丝页面", "查看粉絲頁面", "Ver páginas de fans", "Lihat halaman fan", "Xem trang fan", "ดูแฟนเพจ", "Ver páginas de fãs", "Voir les pages de fans", "Открыть фан-страницы", "Фэн хуудас үзэх"),
  viewAll: text("전체 보기", "View all", "すべて見る", "查看全部", "查看全部", "Ver todo", "Lihat semua", "Xem tất cả", "ดูทั้งหมด", "Ver tudo", "Tout voir", "Показать все", "Бүгдийг үзэх"),
  count: text("게시물 {0}", "Posts {0}", "投稿 {0}", "帖子 {0}", "貼文 {0}", "Publicaciones {0}", "Postingan {0}", "Bài đăng {0}", "โพสต์ {0}", "Publicações {0}", "Publications {0}", "Публикации {0}", "Нийтлэл {0}"),
  others: text("{0}의 다른 일상", "More from {0}", "{0}の他の投稿", "{0}的更多内容", "{0}的更多內容", "Más de {0}", "Lainnya dari {0}", "Bài khác của {0}", "โพสต์อื่นของ {0}", "Mais de {0}", "Plus de {0}", "Ещё от {0}", "{0}-ийн бусад нийтлэл"),
  likes: text("좋아요 {0}", "Likes {0}", "いいね {0}", "赞 {0}", "讚 {0}", "Me gusta {0}", "Suka {0}", "Thích {0}", "ถูกใจ {0}", "Curtidas {0}", "J’aime {0}", "Нравится {0}", "Таалагдсан {0}"),
} satisfies Record<string, Text>;

export function dailyCopy(locale: AppLocale) {
  return (key: keyof typeof copy, value?: string | number) => copy[key][locale].replace("{0}", value === undefined ? "" : String(value));
}
