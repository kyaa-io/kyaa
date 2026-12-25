import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI_BOTS, checkAiBotAccess, formatReport, hasTitleInHead, parseRobots, robotsAllows, summarize } from './ai-bot-access.mjs';

const open = 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /connect/\nSitemap: https://kyaa.io/sitemap.xml';

test('the three roles are all covered with the vendors named in the official documents', () => {
  const byRole = (role) => AI_BOTS.filter((bot) => bot.role === role).map((bot) => bot.name);
  assert.deepEqual(byRole('search'), ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot']);
  assert.deepEqual(byRole('user'), ['ChatGPT-User', 'Claude-User', 'Perplexity-User']);
  assert(byRole('training').includes('GPTBot') && byRole('training').includes('ClaudeBot'));
});

test('robots rules: specific group wins, longest rule wins, Allow wins a tie', () => {
  const groups = parseRobots(`${open}\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\nAllow: /guide`);
  assert.equal(robotsAllows(groups, 'OAI-SearchBot', '/'), true);
  assert.equal(robotsAllows(groups, 'OAI-SearchBot', '/api/me'), false);
  assert.equal(robotsAllows(groups, 'GPTBot', '/celebrities'), false);
  assert.equal(robotsAllows(groups, 'GPTBot', '/guide'), true);
  assert.equal(robotsAllows(groups, 'CCBot', '/'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow: /*.json$'), 'ClaudeBot', '/a.json'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow:'), 'ClaudeBot', '/'), true);
});

const withHead = '<html><head><title>kyaa</title></head><body></body></html>';
function transport(robots, answer = () => 200, page = () => withHead) {
  const calls = [];
  return { calls, fetch: async (url, options) => {
    calls.push([url, options]);
    const { pathname } = new URL(url);
    return pathname === '/robots.txt' ? new Response(robots) : new Response(page(options.headers['user-agent'], pathname), { status: answer(options.headers['user-agent'], pathname) });
  } };
}

test('reads only: GET on the fixed host, one request per bot and path, Google-Extended sends none', async () => {
  const t = transport(open);
  const report = await checkAiBotAccess({ transport: t.fetch });
  assert(t.calls.every(([url, options]) => new URL(url).origin === 'https://kyaa.io' && !options.method));
  assert.equal(t.calls.length, 1 + (AI_BOTS.length - 1) * 4);
  assert.deepEqual(summarize(report), []);
  assert.equal(report.bots.find((bot) => bot.name === 'Google-Extended').responses, null);
  assert.match(formatReport(report), /확인할 것 0건/);
  assert.match(formatReport(report), /ChatGPT-User.*robots.txt를 따르지 않을 수 있음/);
});

test('reports a blocked training bot and a bot that is answered with an error', async () => {
  const t = transport(`${open}\n\nUser-agent: GPTBot\nDisallow: /`, (agent, path) => (agent.includes('PerplexityBot') && path === '/live' ? 403 : 200));
  const findings = summarize(await checkAiBotAccess({ transport: t.fetch }));
  assert(findings.includes('GPTBot(학습) robots.txt 차단: /'));
  assert(findings.includes('PerplexityBot(검색) 응답 403: /live'));
});

test('refuses any other host and a failing robots.txt', async () => {
  await assert.rejects(checkAiBotAccess({ site: 'https://example.com' }), /SITE_NOT_ALLOWED/);
  await assert.rejects(checkAiBotAccess({ transport: async () => new Response('', { status: 500 }) }), /ROBOTS_HTTP_500/);
});

test('a title that arrives after </head> is reported for that bot only', async () => {
  assert.equal(hasTitleInHead(withHead), true);
  assert.equal(hasTitleInHead('<html><head></head><body><title>kyaa</title></body></html>'), false);
  assert.equal(hasTitleInHead('<html><body><title>kyaa</title></body></html>'), false);
  const t = transport(open, () => 200, (agent, path) => (agent.includes('GPTBot') && path === '/guide' ? '<html><head></head><body><title>kyaa</title></body></html>' : withHead));
  const findings = summarize(await checkAiBotAccess({ transport: t.fetch }));
  assert.deepEqual(findings, ['GPTBot(학습) <head> 안에 title 없음: /guide']);
});
