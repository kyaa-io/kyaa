import { STAT_KEYS, changedDigits, decorateOutboundUrl, explorerUrl, formatCount, formatStamp, isNewerOrSameSnapshot, isTrackedOutboundUrl, loadActivity, outboundClickPayload, parseLiveDashboard, FALLBACK_HUB_ADDRESS } from './lib.mjs';

const POLL_MS = 30000;
const ACTIVITY_MS = 300000;
const STORAGE_KEY = 'kyaa-world-stats-v2';
const stats = document.getElementById('stats');
const badgeText = document.getElementById('stats-badge-text');
const blockEl = document.getElementById('stats-block');
const timeEl = document.getElementById('stats-time');

// ---- Live stats -----------------------------------------------------------------------
// The text changes at once. The roll from the old value waits until the visitor can see the number,
// plays once, and only for numbers the chain really changed.
const rollFrom = new Map();
const seen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    target.dataset.seen = String(isIntersecting);
    if (isIntersecting) roll(target);
  }
}, { threshold: 1 });
stats.querySelectorAll('[data-stat]').forEach((el) => seen.observe(el));

// The visible digits are hidden from assistive tech; the plain text beside them carries the value once.
function setCount(el, next) {
  const shown = el.textContent;
  if (shown === next) return;
  el.nextElementSibling.textContent = next;
  if (!rollFrom.has(el)) rollFrom.set(el, shown);
  el.textContent = next;
  delete el.dataset.changed;
  if (el.dataset.seen === 'true') roll(el);
}

function roll(el) {
  const previous = rollFrom.get(el);
  rollFrom.delete(el);
  const next = el.textContent;
  if (!previous || previous === next || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.replaceChildren(...changedDigits(previous, next).map(({ char, previous: before, changed }) => {
    if (!changed) return char;
    const digit = Object.assign(document.createElement('span'), { className: 'roll' });
    digit.dataset.prev = before;
    digit.append(Object.assign(document.createElement('span'), { className: 'roll__now', textContent: char }));
    return digit;
  }));
  el.dataset.changed = 'true';
  Promise.allSettled(el.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(() => {
    if (el.textContent !== next) return;
    el.textContent = next;
    delete el.dataset.changed;
  });
}

function paint(snapshot, state) {
  for (const key of STAT_KEYS) {
    const el = stats.querySelector(`[data-stat="${key}"]`);
    if (el) setCount(el, formatCount(snapshot.values[key]));
  }
  blockEl.textContent = formatCount(snapshot.blockNumber);
  const stamp = formatStamp(snapshot.asOf);
  timeEl.dateTime = snapshot.asOf;
  timeEl.replaceChildren(`${stamp.monthDay},`, Object.assign(document.createElement('span'), { className: 'stats__year', textContent: ` ${stamp.year}` }), ` ${stamp.time} KST`);
  stats.dataset.state = state;
  badgeText.textContent = state === 'live' ? 'Live' : 'Updated';
  document.querySelectorAll('[data-explorer-link]').forEach((link) => { link.href = explorerUrl(snapshot.hubAddress); });
}

function readStored() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const parsed = stored && parseLiveDashboard({ onchain: { state: 'available', asOf: stored.asOf, proof: { blockNumber: String(stored.blockNumber), hubAddress: stored.hubAddress }, metrics: { mintedCredentials: stored.values.records, uniqueActiveWallets: stored.values.wallets, passportCredentials: stored.values.passports } } });
    return parsed;
  } catch { return null; }
}

// `newest` is the freshest snapshot on screen. It starts from the numbers shipped in the HTML.
let newest = {
  asOf: timeEl.dateTime,
  blockNumber: Number(blockEl.textContent.replace(/,/g, '')),
};
const stored = readStored();
if (stored && Date.parse(stored.asOf) > Date.parse(newest.asOf)) {
  newest = stored;
  paint(stored, 'stale');
}

// Announce later changes only, not the first paint.
function announceChanges() {
  stats.querySelectorAll('.stat').forEach((tile) => { tile.setAttribute('aria-live', 'polite'); tile.setAttribute('aria-atomic', 'true'); });
}

// Daily transactions and weekly wallets, counted from the GIWA explorer. Until a full count arrives the tile keeps
// its dash (or its last full count).
let counting = false;
async function refreshActivity() {
  if (counting || document.visibilityState !== 'visible') return;
  counting = true;
  try {
    const fetchPage = async (url) => {
      const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit', signal: AbortSignal.timeout(15000) });
      return response.ok ? response.json() : null;
    };
    const activity = await loadActivity(fetchPage, FALLBACK_HUB_ADDRESS);
    if (activity) for (const key of ['daily', 'weekly']) setCount(stats.querySelector(`[data-stat="${key}"]`), formatCount(activity[key]));
  } catch { /* Explorer unreachable: keep what is on screen. */ } finally {
    counting = false;
  }
}

let inFlight = null;
async function refresh() {
  // A new request replaces the previous one, so an older answer can never arrive after a newer one.
  if (inFlight) inFlight.abort();
  const controller = new AbortController();
  inFlight = controller;
  try {
    const response = await fetch('/api/live-dashboard', { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const snapshot = parseLiveDashboard(await response.json());
    if (!snapshot) throw new Error('unavailable');
    if (controller.signal.aborted) return;
    if (!isNewerOrSameSnapshot(snapshot, newest)) {
      // Older than what is on screen (cached or reordered response): keep the newer numbers.
      stats.dataset.state = 'stale';
      badgeText.textContent = 'Updated';
      return;
    }
    newest = snapshot;
    paint(snapshot, 'live');
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* private mode: keep going */ }
  } catch {
    if (controller.signal.aborted) return;
    // Keep the last good numbers and say how old they are. Never show 0 or a dash.
    stats.dataset.state = 'stale';
    badgeText.textContent = 'Updated';
  } finally {
    if (inFlight === controller) inFlight = null;
  }
}

let timer;
function schedule() {
  clearInterval(timer);
  if (document.visibilityState === 'visible') timer = setInterval(refresh, POLL_MS);
}
document.addEventListener('visibilitychange', () => { schedule(); if (document.visibilityState === 'visible') refresh(); });
Promise.allSettled([refresh(), refreshActivity()]).then(() => setTimeout(announceChanges, 1000));
schedule();
setInterval(refreshActivity, ACTIVITY_MS);

// ---- Hero video -------------------------------------------------------------------------
// The poster is the page's picture; the loop is loaded on top of it unless the visitor asks for less motion.
const video = document.querySelector('.hero__video');
const toggle = document.querySelector('.hero__toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 600px)');
let pausedByVisitor = false;

function loadVideo() {
  const name = `/assets/hero-loop-${narrow.matches ? '390' : '1440'}`;
  video.replaceChildren(...['webm', 'mp4'].map((type) => Object.assign(document.createElement('source'), { src: `${name}.${type}`, type: `video/${type}` })));
  video.dataset.playing = 'false';
  video.load();
}

function applyMotion() {
  toggle.hidden = reducedMotion.matches;
  if (reducedMotion.matches) {
    video.pause();
    video.replaceChildren();
    video.dataset.playing = 'false';
    video.load();
    return;
  }
  if (!video.firstChild) loadVideo();
  if (!pausedByVisitor) video.play().catch(() => { /* Autoplay refused: the poster stays. */ });
}

video.muted = true;
video.addEventListener('playing', () => { video.dataset.playing = 'true'; });
video.addEventListener('play', () => { toggle.dataset.paused = 'false'; toggle.setAttribute('aria-label', 'Pause background video'); });
video.addEventListener('pause', () => { toggle.dataset.paused = 'true'; toggle.setAttribute('aria-label', 'Play background video'); });
toggle.addEventListener('click', () => {
  pausedByVisitor = !video.paused;
  if (pausedByVisitor) video.pause(); else video.play().catch(() => {});
});
reducedMotion.addEventListener('change', applyMotion);
narrow.addEventListener('change', () => { if (!reducedMotion.matches) { loadVideo(); applyMotion(); } });
// After the first paint, so the loop never competes with the poster.
if (document.readyState === 'complete') applyMotion(); else window.addEventListener('load', applyMotion, { once: true });

// ---- Nav state --------------------------------------------------------------------------
const nav = document.querySelector('.nav');
const onScroll = () => { nav.dataset.scrolled = String(window.scrollY > 8); };
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

const links = [...document.querySelectorAll('.nav__links a')];
const sections = links.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
const visible = new Map();
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
  const current = sections.map((section) => [section.id, visible.get(section.id) || 0]).sort((a, b) => b[1] - a[1])[0];
  if (!current || current[1] === 0) return;
  for (const link of links) link.setAttribute('aria-current', String(link.getAttribute('href') === `#${current[0]}`));
}, { rootMargin: '-72px 0px -40% 0px', threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
sections.forEach((section) => observer.observe(section));

// ---- Outbound links: shared UTM contract + click counting (production host only) -----------
const isProduction = ['kyaa.world', 'www.kyaa.world'].includes(location.hostname);
let anonymousSessionId = null;
try {
  anonymousSessionId = sessionStorage.getItem('kyaa-world-outbound-session');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(anonymousSessionId || '')) anonymousSessionId = crypto.randomUUID();
  sessionStorage.setItem('kyaa-world-outbound-session', anonymousSessionId);
} catch { try { anonymousSessionId = crypto.randomUUID(); } catch { anonymousSessionId = null; } }

const tracked = (anchor) => anchor && anchor.dataset.outboundTracking !== 'off' && !anchor.hasAttribute('download') && isTrackedOutboundUrl(anchor.href, location.hostname);
document.querySelectorAll('a[href]').forEach((anchor) => {
  if (tracked(anchor)) anchor.href = decorateOutboundUrl(anchor.href, anchor.dataset.outboundPlacement, anchor.dataset.outboundKind);
});

function trackOutbound(event) {
  if ((event.type === 'click' && event.button !== 0) || (event.type === 'auxclick' && event.button !== 1)) return;
  const anchor = event.target.closest('a');
  if (!isProduction || !anonymousSessionId || !tracked(anchor)) return;
  try {
    const payload = outboundClickPayload({ href: anchor.href, placement: anchor.dataset.outboundPlacement, kind: anchor.dataset.outboundKind, anonymousSessionId, now: new Date().toISOString(), id: crypto.randomUUID() });
    fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', keepalive: true, body: JSON.stringify(payload) }).catch(() => {});
  } catch { /* Counting must never block navigation. */ }
}
document.addEventListener('click', trackOutbound);
document.addEventListener('auxclick', trackOutbound);
