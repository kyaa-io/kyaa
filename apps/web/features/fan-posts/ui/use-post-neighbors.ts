"use client";
import { useEffect, useRef } from "react";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postNeighborsSchema } from "../domain/content";

const parse = (value: unknown) => postNeighborsSchema.parse(value);
const retries = new Set<() => void>();

/**
 * 지금 글의 이전글·다음글. 두 줄(`PostNeighbors`)과 '다른 글' 목록이 같은 주소를 함께 읽어 요청 하나를 나눠 갖는다.
 * `retry`는 읽는 곳 모두가 함께 다시 읽는다. 한쪽만 읽으면 줄에는 다시 나온 글이 목록에도 남는다.
 */
export function usePostNeighbors(postId: string, locale: AppLocale) {
  const resource = useCommunityResource(`/api/posts/${postId}/neighbors?locale=${toContentLocale(locale)}`, parse);
  const own = useRef(resource.retry);
  useEffect(() => { own.current = resource.retry; }, [resource.retry]);
  useEffect(() => {
    const again = () => own.current();
    retries.add(again);
    return () => { retries.delete(again); };
  }, []);
  return { state: resource.state, retry: () => { for (const again of retries) again(); } };
}
