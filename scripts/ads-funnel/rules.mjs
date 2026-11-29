// 광고 규칙 엔진: 제안만 낸다(광고 계정·DB·예산을 건드리지 않는다). 부감독 광고 보고(10:14·20:14)가 proposals 를 읽어 실행한다.
// 자율 범위는 끄기·예산 내리기·옮기기뿐이다. 예산 올리기·새 채널은 사용자 결정이므로 이 엔진은 그런 제안을 만들지 못한다(ALLOWED_KINDS).
// 임계값은 rules.config.json 에만 있다. 이 파일과 설정은 광고 결과를 보고 그 자리에서 고치지 않고 따로 바꾼다.

export const ALLOWED_KINDS = Object.freeze(["off_ad", "drop_country", "alert_spend_cap", "alert_arrival_drop", "alert_link_error"]);

const COUNTRY_SUFFIX = /_([a-z]{2})$/;

/** utm_campaign 끝의 `_ph`·`_id` 같은 두 글자 국가 표시. 없으면 null. */
export function countryOf(campaign) {
  return COUNTRY_SUFFIX.exec(campaign ?? "")?.[1] ?? null;
}

const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);

/** 같은 열쇠끼리 합친다. keyOf 가 null 이면 버린다. */
export function groupRows(rows, keyOf, fields) {
  const map = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const entry = map.get(key) ?? { key, ...Object.fromEntries(fields.map((field) => [field, 0])) };
    for (const field of fields) entry[field] += row[field] ?? 0;
    map.set(key, entry);
  }
  return [...map.values()];
}

/**
 * rows: 일·채널(source)·캠페인·광고(content)별 { day, platform, campaign, ad, spend, clicks, arrivals, signups, eligible, returned }
 * links: [{ url, status, error? }] — 광고 링크 검사 결과(없으면 건너뜀)
 */
export function proposeActions({ rows, links = [], config }) {
  const proposals = [];
  const days = [...new Set(rows.map((row) => row.day))].sort();
  const lastDay = days.at(-1) ?? null;
  const prevDay = days.at(-2) ?? null;

  // (a) 광고별: 표본 가입 ≥ 5 이고 다시 온 사람 1명당 비용 > 상한 → 끄기
  const { minSignups, maxCostPerReturnKrw } = config.offAd;
  const ads = groupRows(rows, (row) => (row.ad && row.ad !== "-" ? `${row.platform}|${row.campaign}|${row.ad}` : null),
    ["spend", "clicks", "arrivals", "signups", "eligible", "returned"]);
  for (const ad of ads) {
    const [platform, campaign, name] = ad.key.split("|");
    const stillRunning = lastDay === null || rows.some((row) => row.day === lastDay && row.platform === platform && row.campaign === campaign && row.ad === name && row.spend > 0);
    if (!stillRunning || ad.signups < minSignups) continue;
    const costPerReturn = ad.returned > 0 ? ad.spend / ad.returned : null;
    // 다시 온 사람이 0명이면 지출이 상한 이상일 때만 단정한다(상한보다 적게 쓴 광고는 아직 모른다).
    const over = ad.returned > 0 ? costPerReturn > maxCostPerReturnKrw : ad.spend >= maxCostPerReturnKrw;
    if (!over) continue;
    proposals.push({
      kind: "off_ad", severity: "propose", target: { platform, campaign, ad: name },
      reason: `가입 ${ad.signups}명 중 다시 온 사람 ${ad.returned}명, 다시 온 사람 1명당 ${costPerReturn === null ? "계산 불가(0명)" : `₩${Math.round(costPerReturn).toLocaleString("en-US")}`} > ₩${maxCostPerReturnKrw.toLocaleString("en-US")}`,
      evidence: { spend: ad.spend, signups: ad.signups, eligible: ad.eligible, returned: ad.returned, costPerReturn },
    });
  }

  // (b) 국가별: 클릭 대비 도착 < 15% → 국가 빼기
  const { minClicks, minArrivalRate } = config.dropCountry;
  const countries = groupRows(rows, (row) => (countryOf(row.campaign) ? `${row.platform}|${countryOf(row.campaign)}` : null),
    ["spend", "clicks", "arrivals"]);
  for (const country of countries) {
    if (country.clicks < minClicks) continue;
    const rate = country.arrivals / country.clicks;
    if (rate >= minArrivalRate) continue;
    const [platform, code] = country.key.split("|");
    proposals.push({
      kind: "drop_country", severity: "propose", target: { platform, country: code },
      reason: `클릭 ${country.clicks}건 중 도착 ${country.arrivals}건(${(rate * 100).toFixed(1)}%) < ${(minArrivalRate * 100).toFixed(0)}%`,
      evidence: { spend: country.spend, clicks: country.clicks, arrivals: country.arrivals, arrivalRate: rate },
    });
  }

  // (c) 즉시 경보: 하루 지출 상한 · 도착률 급락 · 광고 링크 오류
  if (lastDay) {
    for (const [platform, cap] of Object.entries(config.alerts.dailySpendCapKrw)) {
      const spend = sum(rows.filter((row) => row.day === lastDay && row.platform === platform), "spend");
      if (spend > cap) {
        proposals.push({ kind: "alert_spend_cap", severity: "alert", target: { platform, day: lastDay },
          reason: `${lastDay} ${platform} 지출 ₩${Math.round(spend).toLocaleString("en-US")} > 승인 상한 ₩${cap.toLocaleString("en-US")}`,
          evidence: { spend, cap } });
      }
    }
  }
  if (lastDay && prevDay) {
    const { minClicksEachDay, maxDropRatio } = config.alerts.arrivalDrop;
    for (const platform of new Set(rows.map((row) => row.platform))) {
      const dayRate = (day) => {
        const picked = rows.filter((row) => row.day === day && row.platform === platform);
        return { clicks: sum(picked, "clicks"), arrivals: sum(picked, "arrivals") };
      };
      const before = dayRate(prevDay);
      const after = dayRate(lastDay);
      if (before.clicks < minClicksEachDay || after.clicks < minClicksEachDay) continue;
      const beforeRate = before.arrivals / before.clicks;
      const afterRate = after.arrivals / after.clicks;
      if (beforeRate > 0 && afterRate <= beforeRate * (1 - maxDropRatio)) {
        proposals.push({ kind: "alert_arrival_drop", severity: "alert", target: { platform, day: lastDay },
          reason: `${platform} 도착률 ${(beforeRate * 100).toFixed(1)}%(${prevDay}) → ${(afterRate * 100).toFixed(1)}%(${lastDay}), ${Math.round(maxDropRatio * 100)}% 이상 떨어짐`,
          evidence: { before: { day: prevDay, ...before, rate: beforeRate }, after: { day: lastDay, ...after, rate: afterRate } } });
      }
    }
  }
  for (const link of links) {
    if (link.error || !(link.status >= 200 && link.status < 400)) {
      proposals.push({ kind: "alert_link_error", severity: "alert", target: { url: link.url },
        reason: link.error ? `광고 링크 열기 실패: ${link.error}` : `광고 링크가 ${link.status} 로 답함`,
        evidence: { status: link.status ?? null, error: link.error ?? null } });
    }
  }

  return proposals.filter((proposal) => ALLOWED_KINDS.includes(proposal.kind))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "alert" ? -1 : 1));
}
