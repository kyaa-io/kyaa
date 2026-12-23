import { PopupStampManager } from "@/components/admin/popup-stamp-manager";
import { NO_INDEX } from "@/seo/metadata";

export const metadata = { title: "Pop-up stamp tour | kyaa Admin", robots: NO_INDEX };
export default async function Page({ searchParams }: { searchParams: Promise<{ tour?: string; lang?: string }> }) {
  const { tour, lang } = await searchParams;
  return <PopupStampManager slug={typeof tour === "string" && /^[a-z0-9-]{1,60}$/.test(tour) ? tour : "fleno-holiday-2026"} locale={lang === "en" ? "en" : "ko"} />;
}
