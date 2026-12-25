import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mdd29ff7d7bcd": {
    "ja": "このPassportにつながる推しのページで、お知らせやファン活動を確認できます。",
    "zh-Hans": "前往此 Passport 关联的创作者页面，查看动态和粉丝活动。",
    "zh-Hant": "前往此 Passport 關聯的創作者頁面，查看動態和粉絲活動。",
    "es": "Visita la página de este creador para ver novedades y momentos conectados con el Passport.",
    "id": "Kunjungi halaman kreator ini untuk melihat kabar dan momen yang terhubung ke Passport.",
    "vi": "Truy cập trang nhà sáng tạo để xem tin mới và khoảnh khắc gắn với Passport.",
    "th": "ไปที่หน้าของครีเอเตอร์คนนี้เพื่อดูข่าวสารและช่วงเวลาของแฟนที่เชื่อมโยงกับ Passport",
    "pt": "Visite a página deste criador para ver novidades e momentos de fãs ligados ao Passport.",
    "fr": "Visitez la page de ce créateur pour découvrir les actualités et les moments de fans liés au Passport.",
    ru: "Посетите страницу этого автора, чтобы узнать об обновлениях и моментах из жизни фанатов, связанных с Passport.",
    "mn": "Энэ бүтээгчийн хуудсаар зочилж, Passport-той холбоотой шинэчлэл болон фэн мөчүүдийг үзээрэй."
  },
  "md4ae0dc90050": {
    "ja": "あなたをここへ導いた推しに会いましょう。",
    "zh-Hans": "去看看让您来到这里的喜爱艺人。",
    "zh-Hant": "去看看讓您來到這裡的喜愛藝人。",
    "es": "Descubre al artista favorito que te trajo hasta aquí.",
    "id": "Temui favorit yang membawa Anda ke sini.",
    "vi": "Khám phá nghệ sĩ yêu thích đã đưa bạn đến đây.",
    "th": "พบกับคนโปรดที่พาคุณมาที่นี่",
    "pt": "Conheça o favorito que trouxe você até aqui.",
    "fr": "Découvrez le favori qui vous a conduit jusqu’ici.",
    ru: "Познакомьтесь с любимым персонажем, который привёл вас сюда.",
    "mn": "Таныг энд авчирсан дуртай хүнтэйгээ танилцаарай."
  },
  "md34e8e8c5c09": {
    "ja": "推しを見る",
    "zh-Hans": "查看喜爱的艺人",
    "zh-Hant": "查看喜愛的藝人",
    "es": "Ver favorito",
    "id": "Lihat favorit",
    "vi": "Xem nghệ sĩ yêu thích",
    "th": "ดูคนโปรด",
    "pt": "Ver favorito",
    "fr": "Voir le favori",
    ru: "Посмотреть избранное",
    "mn": "Дуртай хүнийг үзэх"
  },
  "md5dd382be6cc": {
    "ja": "推しのページを開いています。",
    "zh-Hans": "正在打开创作者页面。",
    "zh-Hant": "正在打開創作者頁面。",
    "es": "Abriendo la página del creador.",
    "id": "Membuka halaman kreator.",
    "vi": "Đang mở trang nhà sáng tạo.",
    "th": "กำลังเปิดหน้าครีเอเตอร์",
    "pt": "Abrindo a página do criador.",
    "fr": "Ouverture de la page du créateur.",
    ru: "Открытие страницы создателя.",
    "mn": "Бүтээгчийн хуудсыг нээж байна."
  },
  "m39775c2edd89": {
    "ja": "ログインして推しを見る",
    "zh-Hans": "登录查看喜爱的艺人",
    "zh-Hant": "登入查看喜愛的藝人",
    "es": "Iniciar sesión para ver favorito",
    "id": "Masuk untuk melihat favorit",
    "vi": "Đăng nhập để xem",
    "th": "เข้าสู่ระบบเพื่อดูคนโปรด",
    "pt": "Entre para ver o favorito",
    "fr": "Connectez-vous pour voir le favori",
    ru: "Войдите в систему, чтобы просмотреть избранное",
    "mn": "Дуртай хүнийг харахын тулд нэвтрэх"
  },
  "mb7d45142b18e": {
    "ja": "推しのページへ移動",
    "zh-Hans": "前往创作者页面",
    "zh-Hant": "前往創作者頁面",
    "es": "Ir a la página del creador",
    "id": "Buka halaman kreator",
    "vi": "Đến trang nhà sáng tạo",
    "th": "ไปที่หน้าครีเอเตอร์",
    "pt": "Ir para a página do criador",
    "fr": "Accéder à la page du créateur",
    ru: "Перейти на страницу создателя",
    "mn": "Бүтээгчийн хуудас руу очих"
  },
  "m08c56b12da41": {
    "ja": "この推しを確認すると、リンクを送った会員に共有スタンプが記録されます。",
    "zh-Hans": "确认此喜爱艺人后，发送链接的会员将获得分享 印章 记录。",
    "zh-Hant": "確認此喜愛藝人後，傳送連結的會員將獲得分享 印章 記錄。",
    "es": "Confirma este favorito y el miembro que envió el enlace recibirá su sello por compartir.",
    "id": "Konfirmasikan favorit ini dan anggota yang mengirim tautan akan menerima stempel Berbagi.",
    "vi": "Xác nhận nghệ sĩ này và thành viên gửi liên kết sẽ nhận con dấu Chia sẻ.",
    "th": "ยืนยันคนโปรดคนนี้ แล้วสมาชิกที่ส่งลิงก์จะได้รับ ตราประทับการแชร์",
    "pt": "Confirme este favorito, e o membro que enviou o link receberá o carimbo de compartilhamento.",
    "fr": "Confirmez ce favori : le membre qui a envoyé le lien recevra son tampon de partage.",
    ru: "Подтвердите добавление этого товара в избранное, и участник, отправивший ссылку, получит свою долю Stamp.",
    "mn": "Энэ дуртай хүнийг баталгаажуулбал холбоосыг илгээсэн гишүүн Хуваалцах Тамгаа авна."
  },
  "mc8797f2333f6": {
    "ja": "推しのページを開けませんでした。もう一度お試しください。",
    "zh-Hans": "无法打开创作者页面，请重试。",
    "zh-Hant": "無法打開創作者頁面，請重試。",
    "es": "No pudimos abrir la página del creador. Inténtalo de nuevo.",
    "id": "Kami tidak dapat membuka halaman kreator. Coba lagi.",
    "vi": "Không thể mở trang nhà sáng tạo. Hãy thử lại.",
    "th": "ไม่สามารถเปิดหน้าครีเอเตอร์ได้ โปรดลองอีกครั้ง",
    "pt": "Não foi possível abrir a página do criador. Tente novamente.",
    "fr": "Impossible d’ouvrir la page du créateur. Réessayez.",
    ru: "Нам не удалось открыть страницу создателя. Пожалуйста, попробуйте еще раз.",
    "mn": "Бүтээгчийн хуудсыг нээж чадсангүй. Дахин оролдоно уу."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__community-stamps__ui__shared-passport-landing") : messagesSource;
