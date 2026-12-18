"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useGroupResource } from "@/features/groups/ui/use-group-resource";
import { brandShopSchema, type BrandShop } from "../domain/shop";

/** The fan page layout reads the page's mirrored store once, signed out. Its products decide whether the '상품' tab is drawn,
 * so the tab is in the first paint. undefined = not read on the server (no tab). */
const Seed = createContext<{ slug: string; value: BrandShop } | null>(null);
export function BrandShopSeed({ slug, value, children }: { slug: string; value: BrandShop | undefined; children: ReactNode }) {
  return <Seed.Provider value={value === undefined ? null : { slug, value }}>{children}</Seed.Provider>;
}

/** True when the server found products for this page. */
export function useHasBrandShop(slug: string | null | undefined) {
  const seed = useContext(Seed);
  return Boolean(slug && seed?.slug === slug && seed.value.products.length > 0);
}

const parse = (value: unknown) => brandShopSchema.parse(value);

export function useBrandShop(slug: string) {
  const seed = useContext(Seed);
  const resource = useGroupResource(`/api/celebrities/${encodeURIComponent(slug)}/shop`, parse, { nameLocale: false });
  return { data: resource.data ?? (seed?.slug === slug ? seed.value : undefined), error: Boolean(resource.error), retry: resource.retry };
}
