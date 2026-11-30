"use client";
import { useEffect, useState } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useAdminSession } from "@/components/admin/use-admin-session";
import { adClickRate, adName, adReportCsv, adReportSchema, type AdReportRow } from "../domain/ad-report";
import base from "./admin-overview-dashboard.module.css";
import styles from "./web-analytics-dashboard.module.css";

export function BannerMonthReport({ locale, refresh }: { locale: "ko" | "en"; refresh: number }) {
  const session = useAdminSession();
  const owner = session.status === "authorized" ? session.admin.email : null;
  const { getAccessToken } = useByUsAuth();
  const [month, setMonth] = useState(() => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7));
  const [result, setResult] = useState<{ month: string; owner: string; rows: AdReportRow[] | null }>();
  const ko = locale === "ko";
  useEffect(() => {
    if (!owner || !month) return;
    const controller = new AbortController();
    async function read() {
      const token = await getAccessToken();
      if (!token) throw Error();
      const response = await fetch("/api/admin/analytics/banner-month?month=" + month, {
        headers: { Authorization: "Bearer " + token }, signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) throw Error();
      return adReportSchema.parse(await response.json());
    }
    void read().catch(() => null).then(rows => {
      if (!controller.signal.aborted) setResult({ month, owner: owner!, rows });
    });
    return () => controller.abort();
  }, [owner, month, getAccessToken, refresh]);
  if (!owner) return null;
  const rows = result?.owner === owner && result.month === month ? result.rows : undefined;
  const totals = rows?.filter(row => row.day === null) ?? [];
  const days = rows?.filter(row => row.day !== null) ?? [];
  const metrics = ko ? ["본 방문", "클릭", "클릭한 방문", "클릭률"] : ["Visits that saw it", "Clicks", "Visits that clicked", "Click rate"];
  const adHeader = ko ? "광고" : "Ad", dayHeader = ko ? "날짜" : "Date";
  const values = (row: AdReportRow) => [row.exposed_sessions, row.clicks, row.clicked_sessions, adClickRate(row)];
  const csvHeader = [dayHeader, ko ? "광고주" : "Advertiser", ko ? "광고 이름" : "Ad name", ko ? "광고 ID" : "Ad ID", ...metrics];
  return <section className={base.panel}>
    <div className={base.panelHeading}><FanHeading>{ko ? "광고별 성과" : "Ad performance"}</FanHeading>
      <label>{ko ? "조회 월 (한국 시간)" : "Month (KST)"} <input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label></div>
    {totals.length ? <><div className={styles.tableScroll}><table aria-label={ko ? "광고별 월 합계" : "Month totals by ad"} className={`${styles.table} ${styles.bannerMonthTable}`}>
      <thead><tr>{[adHeader, ...metrics].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{totals.map(row => <tr key={row.ad_id}>
        <th scope="row" title={row.ad_id}>{adName(row)}</th>{values(row).map((value, i) => <td key={metrics[i]}>{value}</td>)}
      </tr>)}</tbody>
    </table></div>
    {days.length > 0 && <div className={styles.tableScroll} tabIndex={0}><table aria-label={ko ? "광고별 일별 성과" : "Daily results by ad"} className={`${styles.table} ${styles.bannerDayTable}`}>
      <thead><tr>{[dayHeader, adHeader, ...metrics].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{days.map(row => <tr key={row.day + row.ad_id}>
        <th scope="row">{row.day!.slice(5)}</th><td title={row.ad_id}>{adName(row)}</td>{values(row).map((value, i) => <td key={metrics[i]}>{value}</td>)}
      </tr>)}</tbody>
    </table></div>}
    <p className={styles.measurementNote}>{ko
      ? "방문은 사람 수가 아니라 브라우저 탭 하나의 접속입니다. 클릭률은 광고를 본 방문 가운데 클릭까지 한 방문의 비율입니다."
      : "A visit is one browser tab session, not a person. Click rate is the share of visits that saw the ad and also clicked it."}</p>
    <a download={'ad-report-' + month + '.csv'} href={'data:text/csv;charset=utf-8,' + encodeURIComponent('﻿' + adReportCsv(csvHeader, month + (ko ? " 합계" : " total"), rows!))}>{ko ? "CSV 받기" : "Download CSV"}</a></> :
      rows === undefined ? <FanSkeletonRows rows={2} ariaLabel={ko ? "광고 성과 조회 중" : "Loading ad report"} /> : <p role="status">{rows === null ? (ko ? "광고 성과를 불러오지 못했습니다." : "Could not load report.") : (ko ? "조회할 광고가 없습니다." : "No ads.")}</p>}
  </section>;
}
