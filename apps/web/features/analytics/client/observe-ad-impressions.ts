import { decorateOutboundUrl } from "../domain/outbound-link";
import { isOwnAdDestination, readAd } from "../domain/banner-ad";
import { recordProductEventV1 } from "./product-event-client";

/** The link of a marked ad: the marked element itself, or the first link inside it. */
export const adAnchor = (node: Element) => node.matches("a[href]") ? node as HTMLAnchorElement : node.querySelector<HTMLAnchorElement>("a[href]");

/** An external ad follows the outbound link exclusions (sensitive, download, opted out). An ad to our own screen is measured too. */
export function measurableAdAnchor(anchor: HTMLAnchorElement, origin: string) {
  if (anchor.hasAttribute("download") || anchor.closest('[data-outbound-tracking="off"]')) return false;
  return isOwnAdDestination(anchor.href, origin)
    || Boolean(decorateOutboundUrl(anchor.href, origin, { campaign: "kyaa", placement: "content", linkKind: "external" }));
}

export function observeAdImpressions(doc: Document) {
  const observed = new Map<Element, { adId: string | null; visible: boolean; timer?: number }>();
  const seen = new Set<string>();
  function schedule(node: Element) {
    const state = observed.get(node);
    if (!state) return;
    window.clearTimeout(state.timer);
    if (!state.visible || doc.hidden) return;
    state.timer = window.setTimeout(() => {
      if (!node.isConnected || doc.hidden || node.closest('[aria-hidden="true"], [inert]')) return;
      const anchor = adAnchor(node);
      if (!anchor || !measurableAdAnchor(anchor, doc.location.origin)) return;
      const ad = readAd(node, anchor, doc.location.origin);
      if (!ad || seen.has(ad.adId)) return;
      const { adId } = ad;
      const key = 'ad-view:' + adId;
      try { if (sessionStorage.getItem(key)) return; } catch { /* memory fallback */ }
      seen.add(adId);
      void recordProductEventV1({ eventName: "ad_impression", source: "web.outbound", idempotencyKey: "ad-view:" + crypto.randomUUID(),
        celebrityId: null, liveEventId: null, benefitId: null, missionId: null, properties: ad }).then(ok => {
        if (!ok) { seen.delete(adId); return; }
        try { sessionStorage.setItem(key, "1"); } catch { /* memory fallback */ }
      });
    }, 1000);
  }
  const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = observed.get(entry.target);
      if (!state) continue;
      state.visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      schedule(entry.target);
    }
  }, { threshold: 0.5 });
  const visibility = () => observed.forEach((_, node) => schedule(node));
  doc.addEventListener("visibilitychange", visibility);
  return {
    scan() {
      // A carousel can put another ad on the same element: watching it again restarts the one second for the new ad.
      for (const [node, state] of observed) if (!node.isConnected || node.getAttribute("data-ad-banner") !== state.adId) {
        window.clearTimeout(state.timer);
        observer?.unobserve(node);
        observed.delete(node);
      }
      doc.querySelectorAll("[data-ad-banner]").forEach(node => {
        if (observed.has(node)) return;
        observed.set(node, { adId: node.getAttribute("data-ad-banner"), visible: false });
        observer?.observe(node);
      });
    },
    stop() {
      observer?.disconnect();
      doc.removeEventListener("visibilitychange", visibility);
      observed.forEach(state => window.clearTimeout(state.timer));
    },
  };
}
