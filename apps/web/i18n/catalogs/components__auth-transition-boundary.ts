import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mba7f1533e68f": {
    "ja": "ログインを完了できませんでした。",
    "zh-Hans": "无法完成登录。",
    "zh-Hant": "無法完成登入。",
    "es": "No pudimos terminar el inicio de sesión.",
    "id": "Kami tidak dapat menyelesaikan proses masuk.",
    "vi": "Không thể hoàn tất đăng nhập.",
    "th": "ดำเนินการเข้าสู่ระบบไม่สำเร็จ",
    "pt": "Não foi possível concluir o login.",
    "fr": "Impossible de terminer la connexion.",
    ru: "Нам не удалось завершить регистрацию.",
    "mn": "Нэвтрэлтийг дуусгаж чадсангүй."
  },
  "m4851f6cbdcd0": {
    "ja": "ログインを完了しています。",
    "zh-Hans": "正在完成登录。",
    "zh-Hant": "正在完成登入。",
    "es": "Terminando el inicio de sesión.",
    "id": "Menyelesaikan proses masuk.",
    "vi": "Đang hoàn tất đăng nhập.",
    "th": "กำลังดำเนินการเข้าสู่ระบบให้เสร็จ",
    "pt": "Concluindo o login.",
    "fr": "Finalisation de la connexion.",
    ru: "Завершение входа в систему.",
    "mn": "Нэвтрэлтийг дуусгаж байна."
  },
  "m54eb080fad51": {
    "ja": "もう一度試す",
    "zh-Hans": "重试",
    "zh-Hant": "重試",
    "es": "Intentar de nuevo",
    "id": "Coba lagi",
    "vi": "Thử lại",
    "th": "ลองอีกครั้ง",
    "pt": "Tentar novamente",
    "fr": "Réessayer",
    ru: "Попробуйте еще раз",
    "mn": "Дахин оролдох"
  },
  "meee354602b88": {
    "ja": "ログイン画面からもう一度試す",
    "zh-Hans": "从登录页面重试",
    "zh-Hant": "從登入頁面重試",
    "es": "Intentarlo de nuevo desde el inicio de sesión",
    "id": "Coba lagi dari halaman masuk",
    "vi": "Thử lại từ trang đăng nhập",
    "th": "ลองอีกครั้งจากหน้าเข้าสู่ระบบ",
    "pt": "Tentar novamente pela tela de login",
    "fr": "Réessayer depuis la connexion",
    ru: "Попробуйте еще раз, войдя в систему.",
    "mn": "Нэвтрэхээс дахин оролдох"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__auth-transition-boundary") : messagesSource;
