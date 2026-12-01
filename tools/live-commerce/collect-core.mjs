// Live-commerce collector: reads each platform's schedule and hands normalized broadcasts to /api/internal/live-commerce.
// Only sources that may be read without signing in are here. Naver Shopping Live has no reader on purpose: its robots.txt
// refuses every robot and its terms refuse automated access without permission, so its broadcasts are registered by hand
// (--manual) and the creator's public link page is only watched for a new broadcast address.

const DAY = 86_400_000;
const kstDate = at => new Date(at.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
const text = value => typeof value === "string" ? value.trim() : "";
const https = value => typeof value === "string" && value.startsWith("https://") ? value : null;

export class SourceError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function readJson(fetcher, url) {
  let response;
  try { response = await fetcher(url, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20_000) }); }
  catch { throw new SourceError("SOURCE_UNREACHABLE"); }
  if (!response.ok) throw new SourceError(response.status === 403 || response.status === 429 ? "SOURCE_BLOCKED" : "SOURCE_HTTP_ERROR");
  try { return await response.json(); } catch { throw new SourceError("STRUCTURE_CHANGED"); }
}

const CLICKMATE_SHOWN = new Set(["onAir", "toBeBroadcast", "readyToBroadcast"]);

export async function readClickmate(fetcher, source, now = new Date()) {
  const url = `https://prod-broadcast-api.clickmate.link/broadcasts?page=1&size=50&sellerId=${Number(source.sellerId)}`
    + `&liveStatus=onAir,+toBeBroadcast,+readyToBroadcast&startDate=${kstDate(new Date(now.getTime() - DAY))}&endDate=${kstDate(new Date(now.getTime() + 60 * DAY))}`;
  const body = await readJson(fetcher, url);
  const rows = body?.data?.items;
  if (!Array.isArray(rows)) throw new SourceError("STRUCTURE_CHANGED");
  const items = [];
  for (const row of rows) {
    // A row without a post is a broadcast whose registration is not finished.
    if (!CLICKMATE_SHOWN.has(row?.status) || !text(row?.post?.title)) continue;
    if (!Number.isInteger(row.id) || Number.isNaN(Date.parse(row.startTime))) throw new SourceError("STRUCTURE_CHANGED");
    // The seller filter is checked again here: another seller's broadcast must never reach the page.
    if (row.seller?.id !== Number(source.sellerId)) continue;
    items.push({
      externalId: String(row.id), title: text(row.post.title), startsAt: new Date(row.startTime).toISOString(),
      endsAt: Date.parse(row.endTime) > Date.parse(row.startTime) ? new Date(row.endTime).toISOString() : null,
      // A broadcast has no address of its own that was confirmed, so it links to the seller's page.
      url: `https://player.clickmate.kr/seller/${Number(source.sellerId)}`,
      thumbnailUrl: https(row.post.thumbnail?.url), brandSlug: source.brandSlug ?? null,
    });
  }
  return { items, complete: body.data.meta?.isEnd === true };
}

const kakaoInstant = value => {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(value ?? "");
  return match ? new Date(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}+09:00`).toISOString() : null;
};

// The calendar answers at most 200 broadcasts at once (about 15 a day), so two weeks are read in short date windows.
const KAKAO_WINDOW_DAYS = 5, KAKAO_DAYS = 15;

export async function readKakao(fetcher, source, now = new Date(), pause = () => new Promise(done => setTimeout(done, 1_000))) {
  const day = offset => kstDate(new Date(now.getTime() + offset * DAY)).replaceAll("-", "");
  const channels = new Set(source.saleChannelIds ?? []), keywords = (source.keywords ?? []).filter(Boolean);
  const items = new Map();
  let complete = true;
  for (let from = 0; from < KAKAO_DAYS; from += KAKAO_WINDOW_DAYS) {
    if (from) await pause();
    const body = await readJson(fetcher, `https://shoppinglive.kakao.com/api/v2/live-calendar?tabId=ALL&displayFrom=${day(from)}&displayTo=${day(from + KAKAO_WINDOW_DAYS - 1)}&size=200`);
    if (!Array.isArray(body?.contents)) throw new SourceError("STRUCTURE_CHANGED");
    // A window that did not fit is not the whole schedule: nothing may be cancelled from this read.
    if (body.last !== true) complete = false;
    for (const row of body.contents) {
      const title = text(row?.displayTitle).replace(/\s*\n\s*/g, " ");
      if (!channels.has(row?.liveDisplaySaleChannel?.saleChannelId) && !keywords.some(word => title.includes(word))) continue;
      const startsAt = kakaoInstant(row.liveStartAt);
      if (!Number.isInteger(row.liveContentId) || !startsAt || !title) throw new SourceError("STRUCTURE_CHANGED");
      items.set(String(row.liveContentId), { externalId: String(row.liveContentId), title, startsAt, endsAt: null,
        url: `https://shoppinglive.kakao.com/live/${row.liveContentId}`, thumbnailUrl: https(row.imageUrl), brandSlug: source.brandSlug ?? null });
    }
  }
  return { items: [...items.values()], complete };
}

/** Naver broadcast addresses on the creator's public link page. It carries no time, so a new one is only reported. */
export async function readNaverLinks(fetcher, pageUrl) {
  let response;
  try { response = await fetcher(pageUrl, { signal: AbortSignal.timeout(20_000) }); } catch { throw new SourceError("SOURCE_UNREACHABLE"); }
  if (!response.ok) throw new SourceError("SOURCE_HTTP_ERROR");
  const html = await response.text();
  if (!html.includes("__NEXT_DATA__")) throw new SourceError("STRUCTURE_CHANGED");
  return [...new Set([...html.matchAll(/view\.shoppinglive\.naver\.com\/lives\/(\d+)/g)].map(match => match[1]))];
}

export async function send(fetcher, target, body) {
  const response = await fetcher(target.endpoint, { method: "POST", signal: AbortSignal.timeout(60_000),
    headers: { authorization: `Bearer ${target.secret}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new SourceError(typeof answer?.error?.code === "string" ? answer.error.code : "INGEST_FAILED");
  return answer;
}

const readers = { clickmate: readClickmate, kakao: readKakao };

/**
 * One run over every configured source. Each platform is read once and sent to every target. A failed read is reported to
 * the server too (it cancels nothing there). One broken source never stops the others.
 */
export async function collect({ fetcher, sources, targets, state = {}, now = new Date() }) {
  const results = [], notices = [], seen = { ...(state.naverSeen ?? {}) };
  for (const source of sources) {
    for (const platform of Object.keys(readers)) {
      const config = source[platform];
      if (!config || config.enabled === false) continue;
      let request;
      try {
        const { items, complete } = await readers[platform](fetcher, config, now);
        request = { celebritySlug: source.celebritySlug, platform, complete, collectorError: null, items };
      } catch (error) {
        request = { celebritySlug: source.celebritySlug, platform, complete: false, collectorError: error instanceof SourceError ? error.code : "COLLECT_FAILED", items: [] };
      }
      for (const target of targets) {
        try {
          const answer = await send(fetcher, target, request);
          results.push({ source: source.celebritySlug, platform, target: target.name, ok: !request.collectorError, error: request.collectorError, answer });
        } catch (error) {
          results.push({ source: source.celebritySlug, platform, target: target.name, ok: false, error: request.collectorError ?? error.code ?? "INGEST_FAILED" });
        }
      }
    }
    if (source.naverWatch?.linkPage) {
      try {
        const found = await readNaverLinks(fetcher, source.naverWatch.linkPage);
        const known = new Set([...(seen[source.celebritySlug] ?? []), ...(source.naverWatch.registered ?? [])]);
        const fresh = found.filter(id => !known.has(id));
        if (fresh.length) notices.push(...fresh.map(id => `네이버 새 방송 링크(${source.celebritySlug}): https://view.shoppinglive.naver.com/lives/${id} — 시각을 확인해 --manual 로 등록`));
        seen[source.celebritySlug] = [...new Set([...(seen[source.celebritySlug] ?? []), ...found])];
        results.push({ source: source.celebritySlug, platform: "naver-watch", ok: true, error: null, found: found.length, fresh: fresh.length });
      } catch (error) {
        results.push({ source: source.celebritySlug, platform: "naver-watch", ok: false, error: error.code ?? "COLLECT_FAILED" });
      }
    }
  }
  return { results, notices, state: { ...state, naverSeen: seen } };
}

/** Failures in a row per source, so one bad night is quiet and a broken reader is not. */
export const ALERT_AFTER = 2;
export function failureStreaks(previous = {}, results) {
  const streaks = {}, alerts = [];
  for (const result of results) {
    const key = [result.source, result.platform, result.target].filter(Boolean).join("/");
    streaks[key] = result.ok ? 0 : (previous[key] ?? 0) + 1;
    if (streaks[key] >= ALERT_AFTER) alerts.push(`${key} ${result.error} (${streaks[key]}회 연속)`);
  }
  return { streaks, alerts };
}
