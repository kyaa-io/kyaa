import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "biasChoose": {"ja": "コミュニティに参加してみましょう", "zh-Hans": "加入一个社区吧", "zh-Hant": "加入一個社群吧", "es": "Únete a una comunidad", "id": "Bergabunglah dengan komunitas", "vi": "Tham gia cộng đồng", "th": "เข้าร่วมชุมชนกัน", "pt": "Participe de uma comunidade", "fr": "Rejoignez une communauté", "ru": "Присоединяйтесь к сообществу"},
  "biasMine": { "ja": "私の推し", "zh-Hans": "我的最爱", "zh-Hant": "我的最愛", "es": "Mis favoritos", "id": "Favorit saya", "vi": "Thần tượng của tôi", "th": "คนโปรดของฉัน", "pt": "Meus favoritos", "fr": "Mes favoris", "ru": "Мои кумиры" },
  "biasFindMore": { "ja": "他の推しを探す", "zh-Hans": "寻找更多最爱", "zh-Hant": "尋找更多最愛", "es": "Buscar más favoritos", "id": "Cari favorit lain", "vi": "Tìm thêm thần tượng", "th": "หาคนโปรดเพิ่ม", "pt": "Encontrar mais favoritos", "fr": "Trouver d’autres favoris", "ru": "Найти других кумиров" },
  "biasCurrent": { "ja": "推し {0}、ランク {1}。押して変更", "zh-Hans": "我的最爱 {0}，等级 {1}。点击更改", "zh-Hant": "我的最愛 {0}，等級 {1}。點擊更改", "es": "Favorito {0}, nivel {1}. Pulsa para cambiar", "id": "Favorit {0}, tingkat {1}. Tekan untuk mengganti", "vi": "Thần tượng {0}, hạng {1}. Nhấn để đổi", "th": "คนโปรด {0} ระดับ {1} กดเพื่อเปลี่ยน", "pt": "Favorito {0}, nível {1}. Toque para mudar", "fr": "Favori {0}, niveau {1}. Appuyez pour changer", "ru": "Кумир {0}, уровень {1}. Нажмите, чтобы изменить" },
  "heartsLabel": { "ja": "{1}で集めたハート{0}個", "zh-Hans": "在{1}收集的爱心 {0} 个", "zh-Hant": "在{1}收集的愛心 {0} 個", "es": "Corazones de {1}: {0}", "id": "Hati dari {1}: {0}", "vi": "Tim từ {1}: {0}", "th": "หัวใจจาก {1} {0} ดวง", "pt": "Corações de {1}: {0}", "fr": "Cœurs de {1} : {0}", "ru": "Сердца в {1}: {0}" },
  "biasSaveFailed": { "ja": "推しを変更できませんでした", "zh-Hans": "未能更换最爱", "zh-Hant": "未能更換最愛", "es": "No se pudo cambiar tu favorito", "id": "Favorit gagal diganti", "vi": "Không đổi được thần tượng", "th": "เปลี่ยนคนโปรดไม่สำเร็จ", "pt": "Não foi possível trocar o favorito", "fr": "Impossible de changer votre favori", "ru": "Не удалось сменить кумира" },
  "biasPickTitle": { "ja": "推しを選ぶ", "zh-Hans": "选择我的最爱", "zh-Hant": "選擇我的最愛", "es": "Elige tu favorito", "id": "Pilih favoritmu", "vi": "Chọn thần tượng", "th": "เลือกคนโปรด", "pt": "Escolha seu favorito", "fr": "Choisissez votre favori", "ru": "Выберите кумира" },
  "heartsMenu": { "ja": "{0}で集めたハート", "zh-Hans": "在{0}收集的爱心", "zh-Hant": "在{0}收集的愛心", "es": "Corazones de {0}", "id": "Hati dari {0}", "vi": "Tim từ {0}", "th": "หัวใจจาก {0}", "pt": "Corações de {0}", "fr": "Cœurs de {0}", "ru": "Сердца в {0}" },
} as const satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__selected-bias") : messagesSource;
