// design-lint 예외 주석(주석 + 이유 + 만료일). DESIGN.md 12절.
//   /* design-lint-allow N27 until=2027-01-31: 책등 모양이라 4px */          (CSS — 위반 줄 또는 바로 윗줄)
//   {/* design-lint-allow C1 until=2027-01-31: 서드파티 위젯이 button 을 요구 */}   (TSX — // 주석도 됨)
// 규칙은 쉼표로 여러 개(값 토큰 검사는 strict-value 로 줄여 써도 된다). 이유·만료일이 없거나, 만료일이 지났거나(최장 180일), 아무 위반도 덮지 않는 예외는 실패한다.
// 덮는 범위는 그 한 줄뿐이다: 그 줄을 지웠을 때 사라지는 위반 중 적은 규칙의 것만 뺀다(스캐너가 줄 번호를 몰라도 된다).
export const MAX_ALLOW_DAYS = 180;
const ALLOW_RE = /design-lint-allow\s+([\w/,-]+)(?:\s+until=(\S+?))?\s*(?::\s*(.*?))?\s*(?:\*\/\}?|$)/;
const SHORT = { 'strict-value': 'scale-unlimited/declaration-strict-value' }; // 기준선·현황 표에 쓰는 짧은 이름도 받는다
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const todayOf = () => process.env.DESIGN_LINT_TODAY || new Date().toISOString().slice(0, 10);

// → [{ at(주석 줄, 1부터), line(덮는 줄), rules, until, reason, problem }]
export function parseAllows(text, today = todayOf()) {
  const last = new Date(Date.parse(today) + MAX_ALLOW_DAYS * 86400000).toISOString().slice(0, 10);
  const out = [];
  text.split('\n').forEach((line, index) => {
    const m = ALLOW_RE.exec(line);
    if (!m) return;
    const own = line.replace(/\/\*.*?\*\/|\{\/\*.*?\*\/\}|\/\/.*$/g, '').trim() !== ''; // 같은 줄에 코드가 있으면 그 줄, 주석만 있으면 다음 줄
    const entry = { at: index + 1, line: own ? index + 1 : index + 2, rules: m[1].split(',').map((rule) => SHORT[rule] || rule), until: m[2] || '', reason: (m[3] || '').trim(), problem: '' };
    if (!DAY.test(entry.until)) entry.problem = '만료일 until=YYYY-MM-DD 가 없다';
    else if (!entry.reason) entry.problem = '이유가 없다';
    else if (entry.until < today) entry.problem = `만료됐다(${entry.until}). 고치거나 기한을 새로 정한다`;
    else if (entry.until > last) entry.problem = `만료일이 ${MAX_ALLOW_DAYS}일보다 멀다(${entry.until})`;
    out.push(entry);
  });
  return out;
}

// 한 줄을 '없던 것'으로 만든다. CSS 는 선언만 지우고 선택자·중괄호는 남겨 문법을 지킨다.
export function blankLine(text, lineNumber, css) {
  const lines = text.split('\n');
  const line = lines[lineNumber - 1];
  if (line === undefined) return text;
  lines[lineNumber - 1] = css ? line.replace(/(^|[{;])(\s*)([\w-]+\s*:[^;{}]+)(?=;|\}|$)/g, (_, lead, gap, decl) => lead + gap + ' '.repeat(decl.length)) : '';
  return lines.join('\n');
}

// scan(text) → Map(규칙|세부 → 개수). → { minus: Map(빼야 할 키 → 개수), problems: [{ line, text }] }
export async function allowDeltas(scan, file, text, today = todayOf()) {
  const minus = new Map();
  const problems = [];
  if (!text.includes('design-lint-allow')) return { minus, problems };
  const css = /\.css$/.test(file);
  let current = text;
  let counts = await scan(current);
  for (const allow of parseAllows(text, today)) {
    if (allow.problem) { problems.push({ line: allow.at, text: `예외 표기 오류: ${allow.problem}` }); continue; }
    const next = blankLine(current, allow.line, css);
    const without = await scan(next);
    let used = 0;
    for (const [key, n] of counts) {
      const gone = n - (without.get(key) ?? 0);
      if (gone > 0 && allow.rules.includes(key.slice(0, key.indexOf('|')))) { minus.set(key, (minus.get(key) ?? 0) + gone); used += gone; }
    }
    if (!used) problems.push({ line: allow.at, text: `쓸모없는 예외(${allow.rules.join(',')}): 그 줄에 그 규칙 위반이 없다. 주석을 지운다` });
    current = next;
    counts = without;
  }
  return { minus, problems };
}
