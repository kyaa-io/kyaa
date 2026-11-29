export type PushEnableResult =
  "subscribed" | "denied" | "unsupported" | "failed";
function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.padEnd(
    value.length + ((4 - (value.length % 4)) % 4),
    "=",
  );
  const binary = window.atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
export type PushPromptSource = "raffle" | "favorite" | "settings";
export type WebPushAvailability = "ready" | "install" | "blocked" | "unsupported";

/**
 * 지금 이 브라우저에서 웹 푸시를 켤 수 있는지. iPhone Safari는 홈 화면에 추가한 앱에서만 되므로 그때는 방법 안내('install')를 보이고,
 * 브라우저 설정에서 막은 경우('blocked')와 지원하지 않는 곳(앱 안 브라우저 등)에서는 묻지 않는다.
 */
export function webPushAvailability(): WebPushAvailability {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
  if (ios && !standalone) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

export async function enablePushNotifications(
  getAccessToken: () => Promise<string | null>,
  source?: PushPromptSource,
): Promise<PushEnableResult> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  try {
    const configResponse = await fetch("/api/public/runtime-config", { cache: "no-store" });
    if (!configResponse.ok) return "failed";
    const config: unknown = await configResponse.json();
    const publicKey = config && typeof config === "object" && "webPushVapidPublicKey" in config ? config.webPushVapidPublicKey : undefined;
    if (typeof publicKey !== "string" || !publicKey) return "failed";
    const registration = await navigator.serviceWorker.register("/sw.js");
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(publicKey),
      }));
    const serialized = subscription.toJSON();
    if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth)
      return "failed";
    const token = await getAccessToken();
    if (!token) return "failed";
    const response = await fetch("/api/notifications/subscriptions", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        endpoint: serialized.endpoint,
        keys: {
          p256dh: serialized.keys.p256dh,
          auth: serialized.keys.auth,
        },
        // 최애 새 글·응모 결과 푸시는 허락한 브라우저의 시간대로 밤(22~8시)을 피한다.
        ...(source ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, source } : {}),
      }),
    });
    return response.ok ? "subscribed" : "failed";
  } catch {
    return "failed";
  }
}
