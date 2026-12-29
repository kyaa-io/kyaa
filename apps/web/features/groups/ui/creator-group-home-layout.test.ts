import{readFileSync}from'node:fs';
import{join}from'node:path';
import{describe,expect,it}from'vitest';

const css=readFileSync(join(__dirname,'creator-group-home.module.css'),'utf8');

describe('group home stories column',()=>{
 it('keeps the empty-state box under the chips instead of pushing it to the column bottom',()=>{
  // 마지막 칸을 아래로 미는 margin-top:auto 는 없고, 마지막 칸 규칙은 빈 상태 상자를 건드리지 않는다.
  const rules=[...css.matchAll(/\.stories\s*>\s*:last-child([^{]*)\{([^}]*)\}/g)];
  expect(rules.length).toBeGreaterThan(0);
  for(const rule of rules){expect(rule[2]).not.toMatch(/margin-top:\s*auto/);expect(rule[1]).toContain(':not(.emptyStories)');}
 });
 it('raises the stories title row to 44px only when the side column starts with the attendance and passport buttons',()=>{
  const rules=[...css.matchAll(/([^{}]*)\.storiesHeader\s*\{[^}]*min-height:\s*var\(--min-target\)/g)];
  expect(rules).toHaveLength(1);
  expect(rules[0]![1]).toContain(':has(~ aside > .shortcutRow:first-child)');
 });
});
