// Read-only check of what AI crawlers may fetch from kyaa: the robots.txt rule for each bot and the page answer when the
// request carries that bot's name. GET only, a few public paths, no login. Usage:
//   node scripts/ai-bot-access.mjs [--site https://kyaa.io] [--json]
// A request that only carries the bot's name comes from our own address. It does not show how a CDN treats the real
// crawler's address ranges; that part stays unverified.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

/** Official roles: OpenAI https://developers.openai.com/api/docs/bots, Anthropic https://support.claude.com (crawler article),
 * Perplexity https://docs.perplexity.ai/guides/bots (all read 2026-11-29). Google-Extended and CCBot follow the vendors' public
 * descriptions and were not re-read for this check. */
export const AI_BOTS = [
  { name: 'GPTBot', vendor: 'OpenAI', role: 'training', followsRobots: true },
  { name: 'ClaudeBot', vendor: 'Anthropic', role: 'training', followsRobots: true },
  { name: 'CCBot', vendor: 'Common Crawl', role: 'training', followsRobots: true },
  { name: 'Google-Extended', vendor: 'Google', role: 'training', followsRobots: true, token: true },
  { name: 'OAI-SearchBot', vendor: 'OpenAI', role: 'search', followsRobots: true },
  { name: 'Claude-SearchBot', vendor: 'Anthropic', role: 'search', followsRobots: true },
  { name: 'PerplexityBot', vendor: 'Perplexity', role: 'search', followsRobots: true },
  { name: 'ChatGPT-User', vendor: 'OpenAI', role: 'user', followsRobots: false },
  { name: 'Claude-User', vendor: 'Anthropic', role: 'user', followsRobots: true },
  { name: 'Perplexity-User', vendor: 'Perplexity', role: 'user', followsRobots: false },
];
export const ROLE_LABEL = { training: '학습', search: '검색', user: '사용자 요청' };
export const SAMPLE_PATHS = ['/', '/guide', '/celebrities', '/live'];
const SITES = new Set(['https://kyaa.io', 'https://dev.kyaa.io']);

/** Groups of a robots.txt: [{ agents: [lowercase tokens], rules: [{ allow, pattern }] }]. */
export function parseRobots(text) {
  const groups = [];
  let current = null, collecting = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase(), value = match[2].trim();
    if (key === 'user-agent') {
      if (!collecting) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      collecting = true;
    } else if ((key === 'allow' || key === 'disallow') && current) {
      collecting = false;
      if (value !== '') current.rules.push({ allow: key === 'allow', pattern: value });
    } else collecting = false;
  }
  return groups;
}

function patternMatches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const source = (anchored ? pattern.slice(0, -1) : pattern).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
}

/** RFC 9309: the most specific user-agent group wins (else `*`), then the longest matching rule; Allow wins a tie. */
export function robotsAllows(groups, agent, path) {
  const name = agent.toLowerCase();
  const specific = groups.filter((group) => group.agents.some((token) => token !== '*' && name.includes(token)));
  const chosen = specific.length ? specific : groups.filter((group) => group.agents.includes('*'));
  const rules = chosen.flatMap((group) => group.rules).filter((rule) => patternMatches(rule.pattern, path));
  if (!rules.length) return true;
  const best = rules.reduce((a, b) => (b.pattern.length > a.pattern.length || (b.pattern.length === a.pattern.length && b.allow) ? b : a));
  return best.allow;
}

/** Bots that run no script only see tags sent before </head>; Next streams the title after the body for bots it does not know. */
export function hasTitleInHead(html) {
  const end = html.search(/<\/head>/i);
  return end !== -1 && /<title[\s>]/i.test(html.slice(0, end));
}

export async function checkAiBotAccess({ site = 'https://kyaa.io', transport = fetch } = {}) {
  if (!SITES.has(site)) throw new Error('SITE_NOT_ALLOWED');
  const get = (path, agent) => transport(new URL(path, site).href, {
    redirect: 'manual', headers: agent ? { 'user-agent': `Mozilla/5.0 (compatible; ${agent}/1.0)` } : {}, signal: AbortSignal.timeout(10_000),
  });
  const robotsResponse = await get('/robots.txt');
  if (robotsResponse.status !== 200) throw new Error(`ROBOTS_HTTP_${robotsResponse.status}`);
  const groups = parseRobots(await robotsResponse.text());
  const bots = [];
  for (const bot of AI_BOTS) {
    const robots = Object.fromEntries(SAMPLE_PATHS.map((path) => [path, robotsAllows(groups, bot.name, path)]));
    // Google-Extended is only a robots.txt token: Google never sends a request with that name.
    const answers = bot.token ? null : Object.fromEntries(await Promise.all(SAMPLE_PATHS.map(async (path) => { const response = await get(path, bot.name); return [path, { status: response.status, titleInHead: hasTitleInHead(await response.text()) }]; })));
    const responses = answers && Object.fromEntries(Object.entries(answers).map(([path, answer]) => [path, answer.status]));
    const titleInHead = answers && Object.fromEntries(Object.entries(answers).map(([path, answer]) => [path, answer.titleInHead]));
    bots.push({ ...bot, robots, responses, titleInHead });
  }
  return { site, checkedAt: new Date().toISOString(), bots };
}

/** Findings to read, not a pass/fail gate: a rule that blocks, or an answer other than 200 for a named bot. */
export function summarize(report) {
  return report.bots.flatMap((bot) => [
    ...SAMPLE_PATHS.filter((path) => !bot.robots[path]).map((path) => `${bot.name}(${ROLE_LABEL[bot.role]}) robots.txt 차단: ${path}`),
    ...(bot.responses ? SAMPLE_PATHS.filter((path) => bot.responses[path] !== 200).map((path) => `${bot.name}(${ROLE_LABEL[bot.role]}) 응답 ${bot.responses[path]}: ${path}`) : []),
    ...(bot.titleInHead ? SAMPLE_PATHS.filter((path) => bot.responses[path] === 200 && !bot.titleInHead[path]).map((path) => `${bot.name}(${ROLE_LABEL[bot.role]}) <head> 안에 title 없음: ${path}`) : []),
  ]);
}

export function formatReport(report) {
  const rows = report.bots.map((bot) => {
    const rule = SAMPLE_PATHS.every((path) => bot.robots[path]) ? '허용' : SAMPLE_PATHS.some((path) => bot.robots[path]) ? '일부 차단' : '차단';
    const answer = bot.responses ? [...new Set(Object.values(bot.responses))].join('/') : '요청 없음(robots 표지)';
    return `${ROLE_LABEL[bot.role].padEnd(6)} ${bot.name.padEnd(17)} robots ${rule.padEnd(6)} 응답 ${answer}${bot.followsRobots ? '' : ' (robots.txt를 따르지 않을 수 있음)'}`;
  });
  const findings = summarize(report);
  return [`AI 봇 접근 점검 ${report.site} ${report.checkedAt}`, ...rows, findings.length ? `확인할 것 ${findings.length}건:\n${findings.join('\n')}` : '확인할 것 0건'].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const site = args.includes('--site') ? args[args.indexOf('--site') + 1] : 'https://kyaa.io';
  try {
    const report = await checkAiBotAccess({ site });
    console.log(args.includes('--json') ? JSON.stringify(report, null, 2) : formatReport(report));
    if (summarize(report).length) process.exitCode = 1;
  } catch (error) {
    console.error(`AI bot access check failed: ${error.message}`);
    process.exitCode = 2;
  }
}
