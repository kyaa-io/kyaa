import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mec65a0eab4d9": {
    "ja": "kyaaを始める",
    "zh-Hans": "开始使用kyaa",
    "zh-Hant": "開始使用kyaa",
    "es": "Empezar con kyaa",
    "id": "Mulai dengan kyaa",
    "vi": "Bắt đầu với kyaa",
    "th": "เริ่มต้นกับ kyaa",
    "pt": "Começar no kyaa",
    "fr": "Commencer avec kyaa",
    ru: "Начните работу с kyaa",
    "mn": "kyaa-г эхлүүлэх"
  },
  "m9bbd915ffa25": {
    "ja": "Google、Apple、またはPrivy Test Accountのメールアドレスでログインしてください。",
    "zh-Hans": "使用 Google、Apple 或 Privy Test Account 电子邮箱登录。",
    "zh-Hant": "使用 Google、Apple 或 Privy Test Account 電子郵件地址登入。",
    "es": "Inicia sesión con Google, Apple o el correo de tu Privy Test Account.",
    "id": "Masuk dengan Google, Apple, atau email Privy Test Account.",
    "vi": "Đăng nhập bằng Google, Apple hoặc email Tài khoản thử nghiệm Privy.",
    "th": "เข้าสู่ระบบด้วย Google, Apple หรืออีเมล Privy Test Account ของคุณ",
    "pt": "Entre com o Google, a Apple ou o e-mail da sua Privy Test Account.",
    "fr": "Connectez-vous avec Google, Apple ou l’e-mail de votre compte de test Privy.",
    ru: "Войдите в систему, используя Google , Apple или адрес электронной почты вашей тестовой учетной записи Privy.",
    "mn": "Google, Apple эсвэл Privy туршилтын бүртгэлийн имэйлээр нэвтэрнэ үү."
  },
  "m842d64f75fa5": {
    "ja": "GoogleアカウントまたはPrivy Test Accountのメールアドレスでログインしてください。",
    "zh-Hans": "使用 Google 账户或 Privy Test Account 电子邮箱登录。",
    "zh-Hant": "使用 Google 帳戶或 Privy Test Account 電子郵件地址登入。",
    "es": "Inicia sesión con Google o el correo de tu Privy Test Account.",
    "id": "Masuk dengan Google atau email Privy Test Account.",
    "vi": "Đăng nhập bằng Google hoặc email Tài khoản thử nghiệm Privy.",
    "th": "เข้าสู่ระบบด้วย Google หรืออีเมล Privy Test Account ของคุณ",
    "pt": "Entre com o Google ou o e-mail da sua Privy Test Account.",
    "fr": "Connectez-vous avec Google ou l’e-mail de votre compte de test Privy.",
    ru: "Войдите в систему, используя Google или адрес электронной почты вашей тестовой учетной записи Privy.",
    "mn": "Google эсвэл Privy туршилтын бүртгэлийн имэйлээр нэвтэрнэ үү."
  },
  "mfad7525856e8": {
    "ja": "GoogleまたはAppleアカウントでログインし、推しとの思い出を記録しましょう。",
    "zh-Hans": "使用 Google 或 Apple 账户登录，记录与喜爱艺人的点滴。",
    "zh-Hant": "使用 Google 或 Apple 帳戶登入，記錄與喜愛藝人的點滴。",
    "es": "Inicia sesión con Google o Apple para guardar momentos con tus favoritos.",
    "id": "Masuk dengan Google atau Apple untuk mencatat momen bersama favorit Anda.",
    "vi": "Đăng nhập bằng Google hoặc Apple để lưu lại những khoảnh khắc bên người bạn yêu thích.",
    "th": "เข้าสู่ระบบด้วย Google หรือ Apple เพื่อเก็บบันทึกช่วงเวลากับคนโปรดของคุณ",
    "pt": "Entre com o Google ou a Apple para guardar um registro dos momentos com seus favoritos.",
    "fr": "Connectez-vous avec Google ou Apple pour conserver les moments avec vos artistes préférés.",
    ru: "Войдите в систему под именем Google или Apple , чтобы сохранить записи о любимых моментах.",
    "mn": "Дуртай хүмүүстэйгээ өнгөрүүлсэн мөчүүдээ тэмдэглэхийн тулд Google эсвэл Apple-ээр нэвтэрнэ үү."
  },
  "mfaf03be529aa": {
    "ja": "Googleアカウントでログインし、推しとの思い出を記録しましょう。",
    "zh-Hans": "使用 Google 账户登录，记录与喜爱艺人的点滴。",
    "zh-Hant": "使用 Google 帳戶登入，記錄與喜愛藝人的點滴。",
    "es": "Inicia sesión con Google para guardar momentos con tus favoritos.",
    "id": "Masuk dengan Google untuk mencatat momen bersama favorit Anda.",
    "vi": "Đăng nhập bằng Google để lưu lại những khoảnh khắc bên người bạn yêu thích.",
    "th": "เข้าสู่ระบบด้วย Google เพื่อเก็บบันทึกช่วงเวลากับคนโปรดของคุณ",
    "pt": "Entre com o Google para guardar um registro dos momentos com seus favoritos.",
    "fr": "Connectez-vous avec Google pour conserver les moments avec vos artistes préférés.",
    ru: "Войдите в систему под ником Google чтобы сохранять записи о любимых моментах.",
    "mn": "Дуртай хүмүүстэйгээ өнгөрүүлсэн мөчүүдээ тэмдэглэхийн тулд Google-ээр нэвтэрнэ үү."
  },
  "mkyaaEmailCodeMail": {
    "ja": "6桁のコードをprivy.ioからメールで送ります。届かないときは迷惑メールも確認してください。",
    "zh-Hans": "6 位验证码将由 privy.io 发到你的邮箱。没收到时请查看垃圾邮件。",
    "zh-Hant": "6 位數驗證碼將由 privy.io 寄到你的信箱。沒收到時請查看垃圾郵件。",
    "es": "Te enviamos un código de 6 dígitos desde privy.io. Si no lo ves, revisa el spam.",
    "id": "Kami kirim kode 6 digit dari privy.io. Kalau tidak ada, cek folder spam.",
    "vi": "Mã 6 số được gửi từ privy.io. Nếu không thấy, hãy xem thư mục spam.",
    "th": "เราส่งรหัส 6 หลักจาก privy.io ถ้าไม่เห็นให้ดูในกล่องสแปม",
    "pt": "Enviamos um código de 6 dígitos por privy.io. Se não chegar, veja o spam.",
    "fr": "Le code à 6 chiffres vient de privy.io. Sinon, vérifiez vos spams.",
    "ru": "Код из 6 цифр придёт с privy.io. Если письма нет, проверьте спам.",
    "mn": "Бид privy.io-оос 6 оронтой код имэйлээр илгээнэ. Харагдахгүй бол спам хавтсаа шалгана уу."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__privy-provider") : messagesSource;
