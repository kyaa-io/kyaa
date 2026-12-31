import type { AppLocale } from "@/i18n/locales";

type Text = Record<AppLocale, string>;
/** Korean is the source copy; Mongolian is looked up by the English text and stays English where it has no entry. Names of services in `mapApps` are brand names. */
const mongolian: Record<string, string> = {
  "+{0} more": "өөр {0}",
  "Items {0}": "Бараа {0}",
  "Place": "Газар",
  "Fashion": "Загвар",
  "Food": "Хоол",
  "Details": "Дэлгэрэнгүй",
  "Wearing": "Өмссөн",
  "Eating": "Идсэн",
  "Beauty": "Гоо сайхан",
  "Places": "Газрууд",
  "Info edited {0} · Organized by Kyaa": "Мэдээлэл засварласан {0} · Kyaa цэгцэлсэн",
  "Info edited {0} · By the creator": "Мэдээлэл засварласан {0} · Бүтээгч өөрөө",
  "View original on {0}": "{0} дээр эхийг нь үзэх",
  "Ad": "Зар",
  "Where to buy": "Хаанаас авах",
  "Prices follow the seller and may change.": "Үнэ нь худалдагчийнх бөгөөд өөрчлөгдөж болно.",
  "Back to list": "Жагсаалт руу буцах",
  "Creator's note": "Бүтээгчийн үг",
  "View on map": "Газрын зураг дээр үзэх",
  "Directions": "Чиглэл",
  "Choose a map app": "Газрын зургийн апп сонгох",
  "Copy address": "Хаяг хуулах",
  "Address copied.": "Хаяг хуулагдлаа.",
  "Previous place": "Өмнөх газар",
  "Next place": "Дараагийн газар",
  "Close": "Хаах",
  "View on Google Maps": "Google Maps дээр үзэх",
  "{0}'s note": "{0} · Бүтээгчийн үг",
  "Official post": "Албан ёсны нийтлэл",
  "Play {0} video": "{0} бичлэг тоглуулах",
};
const text = (ko: string, en: string, rest: Omit<Text, "ko" | "en" | "mn">): Text => ({ ko, en, mn: mongolian[en] ?? en, ...rest });

const copy = {
  items: text("아이템 {0}", "Items {0}", { ja: "アイテム {0}", "zh-Hans": "单品 {0}", "zh-Hant": "單品 {0}", es: "Artículos {0}", id: "Item {0}", vi: "Món đồ {0}", th: "ไอเทม {0}", pt: "Itens {0}", fr: "Articles {0}", ru: "Предметы {0}" }),
  morePlaces: text("외 {0}곳", "+{0} more", { ja: "ほか{0}か所", "zh-Hans": "另有 {0} 处", "zh-Hant": "另有 {0} 處", es: "+{0} más", id: "+{0} lagi", vi: "+{0} nơi", th: "อีก {0} แห่ง", pt: "+{0} mais", fr: "+{0} de plus", ru: "ещё {0}" }),
  details: text("상세 정보", "Details", { ja: "詳細情報", "zh-Hans": "详细信息", "zh-Hant": "詳細資訊", es: "Detalles", id: "Detail", vi: "Chi tiết", th: "รายละเอียด", pt: "Detalhes", fr: "Détails", ru: "Подробности" }),
  fashion: text("입은 것", "Wearing", { ja: "着ていたもの", "zh-Hans": "穿搭", "zh-Hant": "穿搭", es: "Ropa", id: "Dipakai", vi: "Trang phục", th: "ที่สวมใส่", pt: "Roupas", fr: "Tenue", ru: "Одежда" }),
  food: text("먹은 것", "Eating", { ja: "食べたもの", "zh-Hans": "吃的", "zh-Hant": "吃的", es: "Comida", id: "Dimakan", vi: "Đồ ăn", th: "ที่กิน", pt: "Comida", fr: "Repas", ru: "Еда" }),
  beauty: text("뷰티", "Beauty", { ja: "ビューティー", "zh-Hans": "美妆", "zh-Hant": "美妝", es: "Belleza", id: "Kecantikan", vi: "Làm đẹp", th: "ความงาม", pt: "Beleza", fr: "Beauté", ru: "Красота" }),
  place: text("간 곳", "Places", { ja: "行った場所", "zh-Hans": "去过的地方", "zh-Hant": "去過的地方", es: "Lugares", id: "Tempat", vi: "Địa điểm", th: "สถานที่", pt: "Lugares", fr: "Lieux", ru: "Места" }),
  // One short name per kind, for the filter chips and the counts over a photo ("장소 1 · 패션 2").
  kindPlace: text("장소", "Place", { ja: "場所", "zh-Hans": "地点", "zh-Hant": "地點", es: "Lugar", id: "Tempat", vi: "Địa điểm", th: "สถานที่", pt: "Lugar", fr: "Lieu", ru: "Место" }),
  kindFashion: text("패션", "Fashion", { ja: "ファッション", "zh-Hans": "时尚", "zh-Hant": "時尚", es: "Moda", id: "Fashion", vi: "Thời trang", th: "แฟชั่น", pt: "Moda", fr: "Mode", ru: "Мода" }),
  kindFood: text("푸드", "Food", { ja: "フード", "zh-Hans": "美食", "zh-Hant": "美食", es: "Comida", id: "Makanan", vi: "Ẩm thực", th: "อาหาร", pt: "Comida", fr: "Cuisine", ru: "Еда" }),
  editedKyaa: text("정보 수정 {0} · Kyaa 정리", "Info edited {0} · Organized by Kyaa", { ja: "情報更新 {0} · Kyaa整理", "zh-Hans": "信息更新 {0} · Kyaa 整理", "zh-Hant": "資訊更新 {0} · Kyaa 整理", es: "Info editada {0} · Organizada por Kyaa", id: "Info diubah {0} · Disusun Kyaa", vi: "Sửa thông tin {0} · Kyaa tổng hợp", th: "แก้ไขข้อมูล {0} · Kyaa รวบรวม", pt: "Info editada {0} · Organizada pela Kyaa", fr: "Infos modifiées {0} · Organisées par Kyaa", ru: "Данные обновлены {0} · Собрано Kyaa" }),
  editedCreator: text("정보 수정 {0} · 크리에이터 직접", "Info edited {0} · By the creator", { ja: "情報更新 {0} · クリエイター本人", "zh-Hans": "信息更新 {0} · 创作者本人", "zh-Hant": "資訊更新 {0} · 創作者本人", es: "Info editada {0} · Por el creador", id: "Info diubah {0} · Oleh kreator", vi: "Sửa thông tin {0} · Do nhà sáng tạo", th: "แก้ไขข้อมูล {0} · โดยครีเอเตอร์", pt: "Info editada {0} · Pelo criador", fr: "Infos modifiées {0} · Par le créateur", ru: "Данные обновлены {0} · Автором" }),
  original: text("{0} 원본 보기", "View original on {0}", { ja: "{0}で元の投稿を見る", "zh-Hans": "在 {0} 查看原帖", "zh-Hant": "在 {0} 查看原文", es: "Ver original en {0}", id: "Lihat asli di {0}", vi: "Xem bài gốc trên {0}", th: "ดูต้นฉบับบน {0}", pt: "Ver original no {0}", fr: "Voir l’original sur {0}", ru: "Открыть оригинал в {0}" }),
  ad: text("광고", "Ad", { ja: "広告", "zh-Hans": "广告", "zh-Hant": "廣告", es: "Anuncio", id: "Iklan", vi: "Quảng cáo", th: "โฆษณา", pt: "Anúncio", fr: "Publicité", ru: "Реклама" }),
  buy: text("구매처 보기", "Where to buy", { ja: "購入先を見る", "zh-Hans": "查看购买处", "zh-Hant": "查看購買處", es: "Dónde comprar", id: "Lihat tempat beli", vi: "Xem nơi mua", th: "ดูแหล่งซื้อ", pt: "Onde comprar", fr: "Où acheter", ru: "Где купить" }),
  priceNote: text("가격은 판매처 기준이며 달라질 수 있어요", "Prices follow the seller and may change.", { ja: "価格は販売店基準で、変わることがあります", "zh-Hans": "价格以销售方为准，可能会有变动", "zh-Hant": "價格以販售方為準，可能有所變動", es: "El precio depende del vendedor y puede cambiar.", id: "Harga mengikuti penjual dan dapat berubah.", vi: "Giá theo nơi bán và có thể thay đổi.", th: "ราคาตามผู้ขายและอาจเปลี่ยนแปลงได้", pt: "O preço é do vendedor e pode mudar.", fr: "Prix fixés par le vendeur, susceptibles de changer.", ru: "Цена зависит от продавца и может измениться." }),
  backToList: text("목록으로", "Back to list", { ja: "一覧に戻る", "zh-Hans": "返回列表", "zh-Hant": "返回清單", es: "Volver a la lista", id: "Kembali ke daftar", vi: "Về danh sách", th: "กลับไปที่รายการ", pt: "Voltar à lista", fr: "Retour à la liste", ru: "К списку" }),
  note: text("크리에이터 한마디", "Creator's note", { ja: "クリエイターのひとこと", "zh-Hans": "创作者的话", "zh-Hant": "創作者的話", es: "Nota del creador", id: "Catatan kreator", vi: "Lời của nhà sáng tạo", th: "คำของครีเอเตอร์", pt: "Nota do criador", fr: "Mot du créateur", ru: "Слово автора" }),
  noteBy: text("{0}의 한마디", "{0}'s note", { ja: "{0}のひとこと", "zh-Hans": "{0}的话", "zh-Hant": "{0}的話", es: "Nota de {0}", id: "Catatan {0}", vi: "Lời của {0}", th: "คำของ {0}", pt: "Nota de {0}", fr: "Note de {0}", ru: "{0} · комментарий" }),
  officialPost: text("공식 게시물", "Official post", { ja: "公式投稿", "zh-Hans": "官方帖子", "zh-Hant": "官方貼文", es: "Publicación oficial", id: "Postingan resmi", vi: "Bài đăng chính thức", th: "โพสต์ทางการ", pt: "Publicação oficial", fr: "Publication officielle", ru: "Официальная публикация" }),
  more: text("외 {0}", "+{0}", { ja: "+{0}", "zh-Hans": "+{0}", "zh-Hant": "+{0}", es: "+{0}", id: "+{0}", vi: "+{0}", th: "+{0}", pt: "+{0}", fr: "+{0}", ru: "+{0}" }),
  viewGoogle: text("Google 지도에서 보기", "View on Google Maps", { ja: "Google マップで見る", "zh-Hans": "在 Google 地图中查看", "zh-Hant": "在 Google 地圖中查看", es: "Ver en Google Maps", id: "Lihat di Google Maps", vi: "Xem trên Google Maps", th: "ดูบน Google Maps", pt: "Ver no Google Maps", fr: "Voir sur Google Maps", ru: "Открыть в Google Картах" }),
  viewMap: text("지도에서 보기", "View on map", { ja: "地図で見る", "zh-Hans": "在地图中查看", "zh-Hant": "在地圖中查看", es: "Ver en el mapa", id: "Lihat di peta", vi: "Xem trên bản đồ", th: "ดูบนแผนที่", pt: "Ver no mapa", fr: "Voir sur la carte", ru: "Показать на карте" }),
  directions: text("길찾기", "Directions", { ja: "経路を見る", "zh-Hans": "路线", "zh-Hant": "路線", es: "Cómo llegar", id: "Rute", vi: "Chỉ đường", th: "เส้นทาง", pt: "Como chegar", fr: "Itinéraire", ru: "Маршрут" }),
  mapTitle: text("지도 앱 선택", "Choose a map app", { ja: "地図アプリを選ぶ", "zh-Hans": "选择地图应用", "zh-Hant": "選擇地圖應用程式", es: "Elegir app de mapas", id: "Pilih aplikasi peta", vi: "Chọn ứng dụng bản đồ", th: "เลือกแอปแผนที่", pt: "Escolher app de mapas", fr: "Choisir une appli de cartes", ru: "Выберите карту" }),
  copyAddress: text("주소 복사", "Copy address", { ja: "住所をコピー", "zh-Hans": "复制地址", "zh-Hant": "複製地址", es: "Copiar dirección", id: "Salin alamat", vi: "Sao chép địa chỉ", th: "คัดลอกที่อยู่", pt: "Copiar endereço", fr: "Copier l’adresse", ru: "Скопировать адрес" }),
  copied: text("주소를 복사했어요.", "Address copied.", { ja: "住所をコピーしました。", "zh-Hans": "已复制地址。", "zh-Hant": "已複製地址。", es: "Dirección copiada.", id: "Alamat disalin.", vi: "Đã sao chép địa chỉ.", th: "คัดลอกที่อยู่แล้ว", pt: "Endereço copiado.", fr: "Adresse copiée.", ru: "Адрес скопирован." }),
  prevPlace: text("이전 장소", "Previous place", { ja: "前の場所", "zh-Hans": "上一个地点", "zh-Hant": "上一個地點", es: "Lugar anterior", id: "Tempat sebelumnya", vi: "Địa điểm trước", th: "สถานที่ก่อนหน้า", pt: "Lugar anterior", fr: "Lieu précédent", ru: "Предыдущее место" }),
  nextPlace: text("다음 장소", "Next place", { ja: "次の場所", "zh-Hans": "下一个地点", "zh-Hant": "下一個地點", es: "Lugar siguiente", id: "Tempat berikutnya", vi: "Địa điểm tiếp theo", th: "สถานที่ถัดไป", pt: "Próximo lugar", fr: "Lieu suivant", ru: "Следующее место" }),
  close: text("닫기", "Close", { ja: "閉じる", "zh-Hans": "关闭", "zh-Hant": "關閉", es: "Cerrar", id: "Tutup", vi: "Đóng", th: "ปิด", pt: "Fechar", fr: "Fermer", ru: "Закрыть" }),
  play: text("{0} 영상 재생", "Play {0} video", { ja: "{0}の動画を再生", "zh-Hans": "播放 {0} 视频", "zh-Hant": "播放 {0} 影片", es: "Reproducir video de {0}", id: "Putar video {0}", vi: "Phát video {0}", th: "เล่นวิดีโอ {0}", pt: "Reproduzir vídeo do {0}", fr: "Lire la vidéo {0}", ru: "Смотреть видео {0}" }),
} satisfies Record<string, Text>;

export type PostItemCopyKey = keyof typeof copy;
export function postItemCopy(locale: AppLocale) {
  return (key: PostItemCopyKey, ...values: readonly (string | number)[]) =>
    copy[key][locale].replace(/\{(\d+)\}/g, (token, index: string) => values[Number(index)] === undefined ? token : String(values[Number(index)]));
}
/** Map services. Korean addresses open Naver and Kakao; every other language starts with Google. */
export const mapAppNames = { naver: { ko: "네이버 지도", other: "Naver Map" }, kakao: { ko: "카카오맵", other: "KakaoMap" }, google: { ko: "Google 지도", other: "Google Maps" } } as const;
