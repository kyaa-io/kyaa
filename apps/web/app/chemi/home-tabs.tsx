"use client";

import { Suspense, type ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import type { AppLocale } from "@/i18n/locales";
import { chemiTabLabel } from "@/features/chemi/ui/copy";
import { ChemiHome } from "./home";

export function ChemiHomeTabs(props: Omit<ComponentProps<typeof ChemiHome>, "growth" | "locale"> & { locale: AppLocale }) {
  const searchParams = useSearchParams();
  const growth = searchParams.getAll("tab").length === 1 && searchParams.get("tab") === "growth";
  const playParams = new URLSearchParams(searchParams);
  playParams.delete("tab");
  const growthParams = new URLSearchParams(playParams);
  growthParams.set("tab", "growth");
  return (
    <>
      <FanTabs
        label={chemiTabLabel(props.locale)}
        current={growth ? "growth" : "play"}
        items={[
          { key: "play", label: props.copy.play, href: playParams.size ? `/chemi?${playParams}` : "/chemi", shallowReplace: true },
          {
            key: "growth",
            label: <><img alt="" width={24} height={24} src="/chemi/grow/mini-changha-baby-v1.webp" />{props.copy.growth}</>,
            href: `/chemi?${growthParams}`,
            shallowReplace: true,
          },
        ]}
      />
      <Suspense fallback={null}>
        <ChemiHome {...props} growth={growth} />
      </Suspense>
    </>
  );
}
