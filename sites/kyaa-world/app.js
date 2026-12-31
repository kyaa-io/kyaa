import { STAT_KEYS, changedDigits, decorateOutboundUrl, formatCount, formatStamp, isNewerOrSameSnapshot, isTrackedOutboundUrl, loadActivity, loadTotalTrend, outboundClickPayload, parseLiveDashboard, parseMonthlyStats, MONTHLY_STATS_PATH, FALLBACK_HUB_ADDRESS, LEGACY_HUB_ADDRESS, WATCH_MS, liveTotal, loadNewRecords, LATEST_BLOCK_URL, parseBlockNumber } from './lib.mjs';

const POLL_MS = 30000;
const ACTIVITY_MS = 300000;
const STORAGE_KEY = 'kyaa-world-stats-v3';
const stats = document.getElementById('stats');
const badgeText = document.getElementById('stats-badge-text');
const statsPause = stats.querySelector('.stats__pause');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// One visit lasts while the tab is visible. Every request behind the numbers belongs to it and ends with it, so a
// hidden tab asks for nothing and an answer already on its way changes nothing.
let visit = new AbortController();
if (document.visibilityState !== 'visible') visit.abort();

// A JSON answer, or null when the server refused. Throws after `ms` or once the visit is over.
async function requestJson(url, ms, signal, init) {
  const request = new AbortController();
  const stop = () => request.abort();
  const timeout = setTimeout(stop, ms);
  signal.addEventListener('abort', stop);
  try {
    signal.throwIfAborted();
    const response = await fetch(url, { headers: { Accept: 'application/json' }, ...init, signal: request.signal });
    const body = response.ok ? await response.json() : null;
    signal.throwIfAborted();
    return body;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
  }
}
const explorerJson = (signal, ms) => (url) => requestJson(url, ms, signal, { credentials: 'omit' });

// ---- Live stats -----------------------------------------------------------------------
// The text changes at once. The roll from the old value waits until the visitor can see the number,
// plays once, and only for numbers the chain really changed.
const rollFrom = new Map();
const seen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting, intersectionRatio } of entries) {
    // Its first edge on the screen brings a figure in; it rolls only where most of it can be seen.
    if (isIntersecting) enter(target);
    target.dataset.seen = String(intersectionRatio >= 0.5);
    if (intersectionRatio >= 0.5) roll(target);
  }
}, { threshold: [0, 0.5] });
stats.querySelectorAll('[data-stat]').forEach((el) => seen.observe(el));

// The visible digits are hidden from assistive tech; the plain text beside them carries the value once.
function setCount(el, next) {
  const shown = el.textContent;
  if ('missing' in el.dataset) {
    delete el.dataset.missing;
    el.textContent = el.nextElementSibling.textContent = next;
    return;
  }
  if (shown === next) return;
  el.nextElementSibling.textContent = next;
  if (!rollFrom.has(el)) rollFrom.set(el, shown);
  el.textContent = next;
  delete el.dataset.changed;
  if (el.dataset.seen === 'true') roll(el);
}

// A figure that could not be read is said in words, so it never looks like a zero or an unfinished tile.
function setMissing(el) {
  rollFrom.delete(el);
  el.dataset.missing = '';
  el.textContent = el.nextElementSibling.textContent = 'Not available';
}

function roll(el) {
  enter(el);
  const previous = rollFrom.get(el);
  rollFrom.delete(el);
  rollDigits(el, previous);
}

// The first real value comes in whole, once (styles.css), and does not roll. The loading mark and "Not available" just
// stand there.
function enter(el) {
  if ('entered' in el.dataset || !/\d/.test(el.textContent)) return;
  el.dataset.entered = '';
  rollFrom.delete(el);
}

function rollDigits(el, previous) {
  const next = el.textContent;
  if (!previous || previous === next || reducedMotion.matches) return;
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

// The badge says Live only for an answer received in this visit; otherwise it dates the numbers on screen.
function markStale() {
  stats.dataset.state = 'stale';
  badgeText.textContent = `Updated ${formatStamp(newest.asOf).monthDay}`;
  clearBlock();
}

// Seconds since the figures were last confirmed with kyaa.io, counted up while the badge says Live. Where the line
// must stand still (paused, or less motion asked for) it gives the clock time instead, which stays true as it ages.
let checkedAt = 0;
let stillAt = 0; // the confirmation a still line is showing, kept for the whole visit
let paused = false; // the visitor's own stop for the live line and the figures
const clock = (time) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function tick() {
  if (stats.dataset.state !== 'live') return;
  if (!paused && !reducedMotion.matches) {
    stillAt = 0;
    badgeText.textContent = `Live · Updated ${Math.round((Date.now() - checkedAt) / 1000)}s ago`;
    return;
  }
  stillAt ||= checkedAt;
  badgeText.textContent = `${paused ? 'Paused' : 'Live'} · Updated ${clock(stillAt)}`;
}

// The newest GIWA block, asked for only while the stats are on screen. It is taken away, its place kept, whenever it
// could pass for the newest without being it: no answer, the stats off screen, the tab hidden.
const blockEl = document.getElementById('stats-block');
const liveDot = stats.querySelector('.live__dot');
let ringDue = false; // set when the figures connect, or connect again after they could not be confirmed
// A ring that ran or was cut short (a pause, less motion asked for) is taken away, or it would run again later.
for (const over of ['animationend', 'animationcancel']) liveDot.addEventListener(over, (event) => event.target.remove());
function sendRing() {
  const ring = document.createElement('i');
  liveDot.replaceChildren(ring);
  // Where the stylesheet keeps it still, this connection gets no ring at all.
  if (!ring.getAnimations().length) ring.remove();
}
let onScreen = false;
let blockVisit = null;
let cleared = 0; // counts removals, so an answer asked for before one is dropped
function clearBlock() {
  cleared += 1;
  blockEl.dataset.empty = '';
}
new IntersectionObserver(([entry]) => {
  onScreen = entry.isIntersecting;
  if (!onScreen) clearBlock();
}).observe(stats);

async function watchBlock() {
  const { signal } = visit;
  if (signal.aborted || blockVisit === visit) return;
  blockVisit = visit;
  while (!signal.aborted) {
    // With less motion asked for, one answer each time the stats come into view, and then it stands.
    if (onScreen && stats.dataset.state === 'live' && (!reducedMotion.matches || 'empty' in blockEl.dataset)) {
      const before = cleared;
      let block = null;
      try {
        block = parseBlockNumber(await explorerJson(signal, 8000)(LATEST_BLOCK_URL));
      } catch { /* Explorer unreachable, or the tab was hidden. */ }
      if (signal.aborted) return;
      if (block === null || stats.dataset.state !== 'live') clearBlock();
      else if (before === cleared) {
        const last = 'empty' in blockEl.dataset ? null : blockEl.textContent;
        blockEl.textContent = `GIWA block ${formatCount(block)}`;
        delete blockEl.dataset.empty;
        // One ring goes out from the Live dot with the first block of a connection (styles.css).
        if (ringDue) sendRing();
        ringDue = false;
        rollDigits(blockEl, last);
      }
    }
    await new Promise((done) => setTimeout(done, WATCH_MS));
  }
}

// Transactions seen on the explorer, by hash: those newer than the published figures are added to the total.
const records = new Map();

function paint(snapshot) {
  const values = { ...snapshot.values, total: liveTotal(snapshot, [...records.values()]) };
  for (const key of STAT_KEYS) setCount(stats.querySelector(`[data-stat="${key}"]`), formatCount(values[key]));
}

function readStored() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const parsed = stored && parseLiveDashboard({ onchain: { state: 'available', asOf: stored.asOf, proof: { blockNumber: String(stored.blockNumber), hubAddress: stored.hubAddress }, metrics: { lifecycleTransactions: stored.values.total, uniqueActiveWallets: stored.values.wallets, passportCredentials: stored.values.passports } } });
    return parsed;
  } catch { return null; }
}

// `newest` is the freshest snapshot on screen. It starts from the numbers shipped in the HTML.
let newest = {
  asOf: stats.dataset.asOf,
  blockNumber: Number(stats.dataset.block),
};
const stored = readStored();
if (stored && Date.parse(stored.asOf) > Date.parse(newest.asOf)) {
  newest = stored;
  paint(stored);
  markStale();
}

// ---- Charts ---------------------------------------------------------------------------
// Drawn only from transactions the explorer listed. The figures without such a history keep their pattern.
const tiles = stats.querySelector('.stats__tiles');
const shape = (className, d) => {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', className);
  path.setAttribute('d', d);
  return path;
};
const chart = (key, ...shapes) => tiles.querySelector(`[data-chart="${key}"]`).replaceChildren(...shapes);
function drawBars(key, counts) {
  const most = Math.max(...counts, 1);
  const wide = 100 / counts.length;
  chart(key, ...counts.map((count, i) => {
    const tall = count ? Math.max(2, count / most * 36) : 0.6; // an empty hour or day keeps a mark on the ground line
    return shape(`chart__bar${i === counts.length - 1 ? ' chart__bar--last' : ''}`, `M${(i + 0.15) * wide} 40v${-tall}h${wide * 0.7}v${tall}z`);
  }));
}
// How the total grew: the total now, less what came after each point.
function drawGrowth(key, counts) {
  const sum = counts.reduce((all, count) => all + count, 0) || 1;
  let grown = 0;
  const line = [0, ...counts].map((count, i) => `${i * 97 / counts.length} ${34 - (grown += count) / sum * 28}`).join('L');
  chart(key, shape('chart__area', `M${line}V40H0z`), shape('chart__line', `M${line}`), shape('chart__end', `M97 ${34 - grown / sum * 28}h0`));
}

// Announce later changes only, not the first paint.
function announceChanges() {
  stats.querySelectorAll('.stat').forEach((tile) => { tile.setAttribute('aria-live', 'polite'); tile.setAttribute('aria-atomic', 'true'); });
}

// Two counts stand behind the charts: the day and the week of the current hub, and the week of the total over both
// hubs. Each runs on its own, at most once a minute, so neither waits for the other. A count that is not allowed yet
// is booked, not dropped.
const RECOUNT_MS = 60000;
function counter(load, show) {
  let running = null; // the visit a count is running for
  let ranAt = 0;
  let due = false; // records arrived since the last count, or it failed
  let timer;
  async function run() {
    const { signal } = visit;
    if (running || signal.aborted) return;
    running = visit;
    ranAt = Date.now();
    due = false;
    // Explorer unreachable: null.
    const answer = await load(explorerJson(signal, 15000)).catch(() => null);
    if (signal.aborted) return;
    running = null;
    if (!answer) due = true;
    show(answer);
    again();
  }
  function again() {
    clearTimeout(timer);
    if (!due || running || visit.signal.aborted) return;
    const wait = ranAt + RECOUNT_MS - Date.now();
    if (wait > 0) timer = setTimeout(again, wait);
    else run();
  }
  return { run, again, book() { due = true; again(); }, end() { if (running) due = true; running = null; } };
}
const counts = [
  // Daily transactions and weekly wallets. Until a full count arrives the tiles keep their dash, or their last full
  // count with its bars: figure and bars are one answer and stay together.
  counter((fetchJson) => loadActivity(fetchJson, FALLBACK_HUB_ADDRESS), (activity) => {
    if (activity) {
      for (const key of ['daily', 'weekly']) setCount(stats.querySelector(`[data-stat="${key}"]`), formatCount(activity[key]));
      drawBars('daily', activity.hours);
      drawBars('weekly', activity.dayWallets);
      return;
    }
    // A count that never arrived is shown as missing, never as 0 or an endless loading mark.
    for (const key of ['daily', 'weekly']) {
      const el = stats.querySelector(`[data-stat="${key}"]`);
      if (el.textContent === '…') setMissing(el);
    }
  }),
  // The line of the total. Its figure moves on with every new record, so a line that could not be read again from both
  // hubs is taken away, not left standing: the tile has its pattern until a count succeeds.
  counter(loadTotalTrend, (trend) => (trend ? drawGrowth('total', trend) : chart('total'))),
];
const countAll = () => Promise.all(counts.map((count) => count.run()));

// The explorer loops, one for each hub, so a slow answer about the old hub never holds up the current one.
// A loop has one request out at a time, and a failure changes nothing.
const hubs = [{ address: FALLBACK_HUB_ADDRESS, every: WATCH_MS }, { address: LEGACY_HUB_ADDRESS, every: POLL_MS }];
let watching = null; // the visit the loops are running for

async function watch(hub, signal) {
  while (!signal.aborted) {
    const started = Date.now();
    hub.fromBlock ??= newest.blockNumber + 1;
    try {
      const found = await loadNewRecords(explorerJson(signal, 8000), hub.address, hub.fromBlock, records, Date.parse(newest.blockTimestamp));
      if (found) hub.fromBlock = found.fromBlock;
      if (found?.records.length) {
        for (const record of found.records) records.set(record.hash, record);
        paint(newest);
        for (const count of counts) count.book();
      }
    } catch { /* Explorer unreachable, or the tab was hidden: keep what is on screen. */ }
    await new Promise((done) => setTimeout(done, Math.max(0, started + hub.every - Date.now())));
  }
}

function startWatch() {
  if (!newest.blockTimestamp || visit.signal.aborted || watching === visit) return;
  watching = visit;
  for (const hub of hubs) watch(hub, visit.signal);
}

async function refresh() {
  const { signal } = visit;
  if (signal.aborted) return;
  let snapshot = null;
  try {
    snapshot = parseLiveDashboard(await requestJson('/api/live-dashboard', 15000, signal, { cache: 'no-store' }));
  } catch { /* Unreachable: handled below, like an answer without figures. */ }
  if (signal.aborted) return;
  // No figures, or older ones than on screen (cached or reordered answer): keep the good numbers and say how old
  // they are. Never show 0 or a dash.
  if (!snapshot || !isNewerOrSameSnapshot(snapshot, newest)) return markStale();
  newest = snapshot;
  paint(snapshot);
  // Only a connection made with motion allowed owes a ring: the setting may change before its first block shows.
  if (stats.dataset.state !== 'live') ringDue = !reducedMotion.matches;
  stats.dataset.state = 'live';
  checkedAt = Date.now();
  statsPause.hidden = false;
  tick();
  startWatch();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* private mode: keep going */ }
}

let timer;
function schedule() {
  clearInterval(timer);
  if (!visit.signal.aborted) timer = setInterval(refresh, POLL_MS);
}
function endVisit() {
  visit.abort();
  for (const count of counts) count.end();
}
function startVisit() {
  visit = new AbortController();
  stillAt = 0;
  refresh();
  startWatch();
  watchBlock();
  // What stood while the tab was away is counted again, as soon as the once-a-minute rule allows.
  for (const count of counts) count.book();
  refreshMonthly();
}
document.addEventListener('visibilitychange', () => {
  endVisit();
  clearBlock();
  if (document.visibilityState === 'visible' && !paused) startVisit();
  schedule();
});

// A press anywhere on the panel but its links stops the line and the figures, and the next one starts them again. The
// button does the same from the keyboard.
function setStatsPaused(next) {
  paused = next;
  stats.toggleAttribute('data-paused', paused);
  statsPause.firstChild.data = paused ? 'Resume' : 'Pause';
  endVisit();
  if (!paused) clearBlock();
  if (!paused && document.visibilityState === 'visible') startVisit();
  schedule();
  tick();
}
stats.addEventListener('click', (event) => {
  if (!statsPause.hidden && !event.target.closest('a')) setStatsPaused(!paused);
});
reducedMotion.addEventListener('change', tick);
Promise.allSettled([refresh(), countAll()]).then(() => setTimeout(announceChanges, 1000));
schedule();
setInterval(countAll, ACTIVITY_MS);
setInterval(tick, 1000);
watchBlock();

// ---- Monthly wallets --------------------------------------------------------------------
// Counted on the server every hour (stats-job/). The page only reads that file.
const monthlyEl = stats.querySelector('[data-stat="monthly"]');
let monthlyFile = null;
async function refreshMonthly() {
  const { signal } = visit;
  if (signal.aborted) return;
  try {
    monthlyFile = await requestJson(MONTHLY_STATS_PATH, 6000, signal, { cache: 'no-store' }) ?? monthlyFile;
  } catch { /* Unreachable: the last file stands until it is three hours old. */ }
  if (signal.aborted) return;
  const value = parseMonthlyStats(monthlyFile);
  if (value === null) setMissing(monthlyEl);
  else setCount(monthlyEl, formatCount(value));
}
refreshMonthly();
setInterval(refreshMonthly, 5 * 60000);

// ---- Hero video -------------------------------------------------------------------------
// The posters are the page's picture; the loops are loaded on top unless the visitor asks for less motion.
const videos = [...document.querySelectorAll('.hero__video')];
const narrow = matchMedia('(max-width: 1023px)');

// The phone frame shows one cut, so the other two are never downloaded there.
const shown = () => videos.filter((video) => !narrow.matches || video.dataset.clip === 'idol');
const play = (video) => video.play().catch(() => { /* Autoplay refused: the poster stays and the next press plays. */ });
const isPlaying = () => shown().some((video) => !video.paused);
const frame = document.querySelector('.hero__frame');
const pauseButton = document.querySelector('.hero__pause');
let videoPaused = false; // the visitor's own choice, kept over a resize

function setPaused(next) {
  videoPaused = next;
  applyMotion();
}

// The button names what a press does now, from the videos themselves: the browser may refuse or stop them on its own.
function labelPause() {
  pauseButton.textContent = isPlaying() ? 'Pause video' : 'Play video';
}

function applyMotion() {
  for (const video of videos) {
    const wanted = !reducedMotion.matches && shown().includes(video);
    if (!wanted) {
      video.pause();
      if (video.firstChild) { video.replaceChildren(); video.dataset.playing = 'false'; video.load(); }
      continue;
    }
    if (videoPaused) { video.pause(); continue; }
    if (!video.firstChild) {
      video.muted = true;
      video.replaceChildren(...['webm', 'mp4'].map((type) => Object.assign(document.createElement('source'), { src: `/assets/hero-${video.dataset.clip}.${type}`, type: `video/${type}` })));
      video.load();
    }
    play(video);
  }
  frame.dataset.motion = reducedMotion.matches ? 'off' : 'on';
  pauseButton.hidden = reducedMotion.matches;
  labelPause();
}

frame.addEventListener('click', (event) => {
  if (!reducedMotion.matches && !event.target.closest('a')) setPaused(isPlaying());
});

for (const video of videos) {
  video.addEventListener('playing', () => { video.dataset.playing = 'true'; });
  for (const change of ['play', 'pause']) video.addEventListener(change, labelPause);
}
reducedMotion.addEventListener('change', applyMotion);
narrow.addEventListener('change', applyMotion);
// After the first paint, so the loops never compete with the posters.
if (document.readyState === 'complete') applyMotion(); else window.addEventListener('load', applyMotion, { once: true });

// ---- Diagram flow -----------------------------------------------------------------------
// The light dots and the GIWA logo shine repeat while the diagram is on screen, until the visitor stops them. With
// less motion asked for the stylesheet never starts them, so there is nothing to stop.
const diagram = document.querySelector('.layers');
const flowPause = document.querySelector('.flow-pause');
let flowOnScreen = false;
let flowPaused = false;
function applyFlow() {
  diagram.classList.toggle('is-flowing', flowOnScreen && !flowPaused);
  diagram.classList.toggle('is-paused', flowPaused);
  flowPause.hidden = reducedMotion.matches;
  flowPause.setAttribute('aria-pressed', String(flowPaused));
  flowPause.textContent = flowPaused ? 'Play motion' : 'Pause motion';
}
new IntersectionObserver(([entry]) => { flowOnScreen = entry.isIntersecting; applyFlow(); }, { threshold: 0.2 }).observe(diagram);
// A press on the diagram, away from its services and their panels, does what the keyboard's button does.
diagram.addEventListener('click', (event) => {
  if (event.target.closest('.service, .panels')) return;
  flowPaused = !flowPaused;
  applyFlow();
});
reducedMotion.addEventListener('change', applyFlow);
applyFlow();

// ---- Ecosystem panels -------------------------------------------------------------------
// A service opens its panel in place of the two lower layers; the arrows walk the five panels.
const layers = document.querySelector('.layers');
const services = [...layers.querySelectorAll('.service')];
const panels = layers.querySelector('.panels');
const strip = panels.querySelector('.panels__strip');
const sheets = [...panels.querySelectorAll('.panel')];
const panelCount = panels.querySelector('.controls__count');
let open = -1;

function select(index) {
  open = index;
  layers.toggleAttribute('data-open', index >= 0);
  panels.hidden = index < 0;
  services.forEach((service, i) => service.setAttribute('aria-expanded', String(i === index)));
  if (index >= 0) panelCount.textContent = `${index + 1} / ${sheets.length}`;
}

// The wide frame shows one panel; the phone frame keeps all five in a strip to swipe.
function show(index) {
  select(index);
  sheets.forEach((sheet, i) => { sheet.hidden = index >= 0 && !narrow.matches && i !== index; });
  if (index >= 0 && narrow.matches) strip.scrollTo({ left: sheets[index].offsetLeft - sheets[0].offsetLeft, behavior: 'instant' });
}

services.forEach((service, i) => service.addEventListener('click', () => show(open === i ? -1 : i)));
panels.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => show((open + Number(button.dataset.step) + sheets.length) % sheets.length)));
// Where a swipe or a sideways scroll comes to rest decides which service is marked open.
function settled(scroller, items, apply) {
  let timer;
  scroller.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!scroller.clientWidth) return;
      const left = scroller.scrollLeft + items[0].offsetLeft;
      const gaps = items.map((item) => Math.abs(item.offsetLeft - left));
      apply(gaps.indexOf(Math.min(...gaps)));
    }, 120);
  }, { passive: true });
}
settled(strip, sheets, (index) => { if (open >= 0 && narrow.matches) select(index); });
narrow.addEventListener('change', () => show(open));
show(-1);

// ---- Wave photos ------------------------------------------------------------------------
const photos = document.querySelector('.card__photo--strip');
const shots = [...photos.querySelectorAll('.shot')];
const photoCount = document.querySelector('.card__media .controls__count');
let photo = 0;
const mark = (index) => { photo = index; photoCount.textContent = `${index + 1} / ${shots.length}`; };
document.querySelectorAll('.card__media [data-step]').forEach((button) => button.addEventListener('click', () => {
  mark((photo + Number(button.dataset.step) + shots.length) % shots.length);
  photos.scrollTo({ left: shots[photo].offsetLeft - shots[0].offsetLeft, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
}));
settled(photos, shots, mark);

// ---- Nav --------------------------------------------------------------------------------
const menuButton = document.querySelector('.nav__menu');
const menu = document.getElementById('menu');
function setMenu(isOpen) {
  menu.dataset.open = String(isOpen);
  menuButton.setAttribute('aria-expanded', String(isOpen));
}
menuButton.addEventListener('click', () => setMenu(menu.dataset.open !== 'true'));
menu.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && menu.dataset.open === 'true') { setMenu(false); menuButton.focus(); } });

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

// ---- From 1280 wide a section grows to fill its one screen (DESIGN.md 8-2 E10) -------------------
// Words and boxes are zoomed, never below their own size: lower windows are handled by the compact rules in styles.css.
// The mosaic and the WAVE photos take the height the words leave, cropping their pictures instead of growing past it.
const wide = matchMedia('(min-width: 1280px)');
const part = (selector) => [...document.querySelectorAll(selector)];
const extent = (nodes) => {
  const boxes = nodes.map((node) => node.getBoundingClientRect()).filter((box) => box.height);
  return Math.max(...boxes.map((box) => box.bottom)) - Math.min(...boxes.map((box) => box.top));
};
const zoomTo = (nodes, zoom) => nodes.forEach((node) => { node.style.zoom = zoom === 1 ? '' : zoom.toFixed(3); });
// The largest zoom from 1 that still fits, found by halving.
function grow(nodes, most, fits) {
  let low = 1;
  let high = Math.max(1, most);
  for (let step = 0; step < 10; step += 1) {
    const middle = (low + high) / 2;
    zoomTo(nodes, middle);
    if (fits()) low = middle;
    else high = middle;
  }
  zoomTo(nodes, low);
}
function fitScreens() {
  const root = document.documentElement;
  const zoomed = part('.hero__copy, .stats-screen > *, #ecosystem > *, #creators .section__head, #community .section__head, .card__text');
  zoomTo(zoomed, 1);
  part('#creators, #community').forEach((node) => node.style.removeProperty('--kwc-fit-media'));
  root.toggleAttribute('data-fit', wide.matches);
  if (!wide.matches) return;
  const screen = innerHeight - document.querySelector('.nav').offsetHeight;
  const target = screen - 2 * Math.round(innerHeight * 0.06);
  // The first screen is the picture itself; its words grow with the frame.
  const frame = document.querySelector('.hero__frame');
  zoomTo(part('.hero__copy'), Math.max(1, Math.min(frame.clientHeight / 708, frame.clientWidth / 1280, 2)));
  // Sections of words and boxes. The narrowest width each may be laid out at keeps its rows from breaking.
  const statsScreen = document.querySelector('.stats-screen');
  grow([...statsScreen.children], statsScreen.clientWidth / 960, () => extent([...statsScreen.children]) <= target * 0.94);
  // The diagram takes four fifths of the height it could fill, its title standing clear above it.
  const ecosystem = document.querySelector('#ecosystem');
  const title = ecosystem.querySelector('.section__title');
  zoomTo([title], Math.max(1, Math.min(screen / 828, ecosystem.clientWidth / 960, 2)));
  const diagram = document.querySelector('.layers');
  grow([diagram], ecosystem.clientWidth / 960, () => diagram.getBoundingClientRect().height <= (target - extent([title])) * 0.8);
  const fill = (selector, words, media, range) => {
    const section = document.querySelector(selector);
    const nodes = [...section.children];
    const zoom = Math.max(1, Math.min(screen / 828, section.clientWidth / 960, 2));
    zoomTo(words, zoom);
    // A card's words are laid out at least 560 wide, so the longest title stays on one line.
    zoomTo(words.filter((node) => node.matches('.card__text')), Math.max(1, Math.min(zoom, media.clientWidth / 560)));
    section.style.setProperty('--kwc-fit-media', `${range[0]}px`);
    const rest = extent(nodes) - media.getBoundingClientRect().height;
    section.style.setProperty('--kwc-fit-media', `${Math.round(Math.min(range[1], Math.max(range[0], target - rest)))}px`);
  };
  // A mosaic column is 4.1 times as high as it is wide at its own shape; the pictures may be cropped by a quarter or so.
  const column = document.querySelector('.mosaic--wide .mosaic__column');
  fill('#creators', part('#creators .section__head'), column, [column.clientWidth * 3, column.clientWidth * 5.6]);
  // A WAVE photo stays between square and 2.2 wide.
  const photo = document.querySelector('.card__photo');
  fill('#community', part('#community .section__head, .card__text'), photo, [photo.clientWidth / 2.2, photo.clientWidth]);

}
let fitting = 0;
const fitSoon = () => { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(fitScreens); };
addEventListener('resize', fitSoon);
addEventListener('load', fitSoon);
document.fonts.ready.then(fitSoon);
fitScreens();

// PageDown and PageUp stop at the next section's head on wide screens. The page itself has no scroll snap, which held
// single wheel notches in place. On the way to a head more than a screen away they stop once less than a screen on, 40px
// kept in view: WebKit's own page forgets the fixed header and hid 32px behind it.
document.addEventListener('keydown', (event) => {
  const down = event.key === 'PageDown';
  if (!down && event.key !== 'PageUp') return;
  if (!wide.matches || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const nav = document.querySelector('.nav').offsetHeight;
  const heads = part('.hero, .stats-screen, .section').map((node) => Math.max(0, Math.round(node.getBoundingClientRect().top + scrollY) - nav));
  const next = down ? heads.find((top) => top > scrollY + 1) : heads.findLast((top) => top < scrollY - 1);
  if (next === undefined) return;
  const room = innerHeight - nav;
  // Under 120px the 40px kept in view leaves too small a step, or none or a backward one: the browser pages instead.
  if (room < 120) return;
  event.preventDefault();
  scrollTo({ top: Math.abs(next - scrollY) <= room + 2 ? next : scrollY + (down ? room - 40 : 40 - room), behavior: 'instant' });
});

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
