"use client";
import { useCallback, useEffect, useState } from "react";
import { useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { myPostsSchema, type MyPosts } from "../domain/my-posts";
import { useDailyCreatorInput } from "./daily-release";

/** The signed-in creator's own posts. Nothing is asked for a visitor or while the switch is off. The number on the line and the
 * numbers on the chips come from this one answer, read again after every write. */
export function useMyPosts(locale: AppLocale) {
  const enabled = useDailyCreatorInput();
  const { request, ready, authenticated, ownerKey } = useGroupRequest();
  const on = enabled && ready && authenticated;
  const [read, setRead] = useState<{ ownerKey: string; data?: MyPosts; failed: boolean }>();
  const reload = useCallback(async () => {
    try {
      const data = myPostsSchema.parse(await request(`/api/daily/mine?locale=${toContentLocale(locale)}`));
      setRead({ ownerKey, data, failed: false });
    } catch {
      // A re-read that fails keeps the line and the open post; the list says it could not be read.
      setRead(current => ({ ownerKey, data: current?.ownerKey === ownerKey ? current.data : undefined, failed: true }));
    }
  }, [locale, ownerKey, request]);
  useEffect(() => { if (on) void reload(); }, [on, reload]);
  const current = on && read?.ownerKey === ownerKey ? read : undefined;
  return { data: current?.data, failed: Boolean(current?.failed), reload, request };
}
export type MyPostsState = ReturnType<typeof useMyPosts>;
