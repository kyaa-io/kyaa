import type { AppLocale } from "@/i18n/locales";

/** The '상품' tab (FLENO-SHOP-MIRROR-1218). Product names and prices are the store's own words and are never translated. */
type ShopText = { tab: string; store: string; go: string; view: string; soldOut: string; empty: string; error: string; retry: string; newWindow: string; basis: string };

const text = {
  ko: { tab: "상품", store: "공식몰", go: "공식몰 가기", view: "공식몰에서 보기", soldOut: "품절", empty: "아직 가져온 상품이 없어요", error: "상품을 불러오지 못했어요", retry: "다시 시도", newWindow: "새 창", basis: "가격·재고 기준" },
  en: { tab: "Shop", store: "Official store", go: "Go to the official store", view: "View at the official store", soldOut: "Sold out", empty: "No products imported yet", error: "Couldn't load the products", retry: "Retry", newWindow: "new window", basis: "Prices and stock as of" },
  ja: { tab: "商品", store: "公式ストア", go: "公式ストアへ", view: "公式ストアで見る", soldOut: "売り切れ", empty: "まだ取り込んだ商品はありません", error: "商品を読み込めませんでした", retry: "再試行", newWindow: "新しいウィンドウ", basis: "価格・在庫の確認時点" },
  "zh-Hans": { tab: "商品", store: "官方商城", go: "前往官方商城", view: "在官方商城查看", soldOut: "售罄", empty: "还没有导入商品", error: "无法加载商品", retry: "重试", newWindow: "新窗口", basis: "价格和库存截至" },
  "zh-Hant": { tab: "商品", store: "官方商城", go: "前往官方商城", view: "在官方商城查看", soldOut: "售完", empty: "還沒有匯入商品", error: "無法載入商品", retry: "重試", newWindow: "新視窗", basis: "價格與庫存截至" },
  es: { tab: "Tienda", store: "Tienda oficial", go: "Ir a la tienda oficial", view: "Ver en la tienda oficial", soldOut: "Agotado", empty: "Aún no hay productos importados", error: "No se pudieron cargar los productos", retry: "Reintentar", newWindow: "ventana nueva", basis: "Precios y stock a" },
  id: { tab: "Produk", store: "Toko resmi", go: "Ke toko resmi", view: "Lihat di toko resmi", soldOut: "Habis", empty: "Belum ada produk yang diambil", error: "Gagal memuat produk", retry: "Coba lagi", newWindow: "jendela baru", basis: "Harga dan stok per" },
  vi: { tab: "Sản phẩm", store: "Cửa hàng chính thức", go: "Đến cửa hàng chính thức", view: "Xem tại cửa hàng chính thức", soldOut: "Hết hàng", empty: "Chưa có sản phẩm nào được lấy về", error: "Không tải được sản phẩm", retry: "Thử lại", newWindow: "cửa sổ mới", basis: "Giá và tồn kho tính đến" },
  th: { tab: "สินค้า", store: "ร้านค้าทางการ", go: "ไปที่ร้านค้าทางการ", view: "ดูที่ร้านค้าทางการ", soldOut: "สินค้าหมด", empty: "ยังไม่มีสินค้าที่ดึงมา", error: "โหลดสินค้าไม่ได้", retry: "ลองอีกครั้ง", newWindow: "หน้าต่างใหม่", basis: "ราคาและสต็อก ณ" },
  pt: { tab: "Loja", store: "Loja oficial", go: "Ir para a loja oficial", view: "Ver na loja oficial", soldOut: "Esgotado", empty: "Ainda não há produtos importados", error: "Não foi possível carregar os produtos", retry: "Tentar de novo", newWindow: "nova janela", basis: "Preços e estoque em" },
  fr: { tab: "Boutique", store: "Boutique officielle", go: "Aller à la boutique officielle", view: "Voir sur la boutique officielle", soldOut: "Épuisé", empty: "Aucun produit importé pour le moment", error: "Impossible de charger les produits", retry: "Réessayer", newWindow: "nouvelle fenêtre", basis: "Prix et stock au" },
  ru: { tab: "Товары", store: "Официальный магазин", go: "Перейти в официальный магазин", view: "Смотреть в официальном магазине", soldOut: "Нет в наличии", empty: "Товары ещё не загружены", error: "Не удалось загрузить товары", retry: "Повторить", newWindow: "новое окно", basis: "Цены и наличие на" },
  mn: { tab: "Бараа", store: "Албан ёсны дэлгүүр", go: "Албан ёсны дэлгүүр рүү", view: "Албан ёсны дэлгүүрт үзэх", soldOut: "Дууссан", empty: "Одоогоор татсан бараа алга", error: "Барааг ачаалж чадсангүй", retry: "Дахин оролдох", newWindow: "шинэ цонх", basis: "Үнэ, үлдэгдэл" },
} satisfies Record<AppLocale, ShopText>;

export const shopCopy = (locale: AppLocale): ShopText => text[locale];
