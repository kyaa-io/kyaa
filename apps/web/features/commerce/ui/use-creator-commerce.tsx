"use client";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useGroupRequest, useGroupResource } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { brandClickResultSchema, creatorCommerceSchema, type CreatorCommerce } from "../domain/commerce";

/** The fan page server reads the page's brands and broadcasts once, signed out, so they are in the first paint. The browser's
 * own read then adds the member's part. undefined = not read on the server. */
const Seed = createContext<{ slug: string; value: CreatorCommerce } | null>(null);
export function CreatorCommerceSeed({ slug, value, children }: { slug: string; value: CreatorCommerce | undefined; children: ReactNode }) {
  // Always the same element: the server reads the seed only for the home tab, and a different wrapper there would rebuild
  // the whole page when the viewer moves between tabs.
  return <Seed.Provider value={value === undefined ? null : { slug, value }}>{children}</Seed.Provider>;
}

const parse = (value: unknown) => creatorCommerceSchema.parse(value);

export function useCreatorCommerce(slug: string, locale: AppLocale) {
  const seed = useContext(Seed);
  const resource = useGroupResource(`/api/celebrities/${encodeURIComponent(slug)}/commerce?locale=${toContentLocale(locale)}`, parse);
  return { data: resource.data ?? (seed?.slug === slug ? seed.value : undefined), error: Boolean(resource.error), retry: resource.retry };
}

/**
 * The click handler of one brand link. It never stops the link: the click is sent beside it (signed out too, for the count),
 * and a signed-in member's first click of a brand each day comes back with the mileage paid.
 */
export function useBrandClick(slug: string) {
  const { request, ownerKey } = useGroupRequest();
  const [paid, setPaid] = useState<{ ownerKey: string; brands: string[] }>({ ownerKey: "", brands: [] });
  const sending = useRef(new Set<string>());
  const click = useCallback((brand: string, linkKey: string) => {
    const key = `${brand}:${linkKey}`;
    if (sending.current.has(key)) return;
    sending.current.add(key);
    void request(`/api/celebrities/${encodeURIComponent(slug)}/brands/${encodeURIComponent(brand)}/click`, { method: "POST", body: JSON.stringify({ linkKey }), keepalive: true })
      .then(value => {
        const result = brandClickResultSchema.safeParse(value);
        if (result.success && result.data.points > 0) setPaid(current => ({ ownerKey, brands: [...(current.ownerKey === ownerKey ? current.brands : []), brand] }));
      })
      .catch(() => undefined)
      .finally(() => { sending.current.delete(key); });
  }, [ownerKey, request, slug]);
  return { click, paidNow: paid.ownerKey === ownerKey ? paid.brands : [] };
}
