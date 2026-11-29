#!/usr/bin/env node
// 광고 도착 주소가 살아 있는지 본다. 주소 목록(한 줄에 하나, # 은 설명)을 받아 [{ url, status|error }] JSON 을 출력한다.
//   node scripts/ads-funnel/check-links.mjs urls.txt > links.json
// 쿼리(utm·클릭 번호 자리표시자)는 그대로 둔 채 GET 으로 한 번 열고 리다이렉트는 5번까지 따라간다. 본문은 읽지 않는다.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export async function checkLink(url, { fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  let current = url;
  try {
    for (let hop = 0; hop <= 5; hop += 1) {
      const response = await fetchImpl(current, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "kyaa-ads-link-check/1" } });
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) { current = new URL(location, current).href; continue; }
      return { url, status: response.status };
    }
    return { url, error: "리다이렉트가 5번을 넘음" };
  } catch (error) {
    return { url, error: error?.name === "TimeoutError" ? "시간 초과" : String(error?.cause?.code ?? error?.cause?.errors?.[0]?.code ?? error?.message ?? error) };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error("사용법: check-links.mjs <주소 목록 파일>"); process.exit(2); }
  const urls = readFileSync(file, "utf8").split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const results = [];
  for (const url of urls) results.push(await checkLink(url));
  console.log(JSON.stringify(results, null, 2));
}
