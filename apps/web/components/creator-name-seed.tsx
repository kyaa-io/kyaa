"use client";

import { mergeCreatorNameDirectory, type CreatorNameDirectory } from "@/features/fanpage/domain/creator-names";

/** 서버가 읽은 크리에이터 언어별 이름을 브라우저의 creatorName() 이 쓰게 한다. 화면을 그리기 전에 채워야 해서 렌더 중에 합친다(같은 값이면 결과가 같다). */
export function CreatorNameSeed({ names }: { names: CreatorNameDirectory }) {
  mergeCreatorNameDirectory(names);
  return null;
}
