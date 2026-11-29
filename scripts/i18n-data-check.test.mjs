// 로컬 PostgreSQL 이 있을 때만 돈다(PGHOST 가 loopback 일 때). 임시 DB 를 만들고 끝나면 지운다.
//   PGHOST=127.0.0.1 PGPORT=55433 PGUSER=localsuper node --test scripts/i18n-data-check.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const local = ['127.0.0.1', 'localhost'].includes(process.env.PGHOST ?? '') || (process.env.PGHOST ?? '').startsWith('/');
const run = (program, args, input) => execFileSync(program, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });

const schema = `
create table celebrities(id int, slug text, status text, archived_at timestamptz, display_names jsonb not null default '{}');
create table celebrity_localizations(celebrity_id int, locale text, name text);
create table home_notices(id int, slug text, publication_status text, archived_at timestamptz);
create table home_notice_localizations(notice_id int, locale text, title text);
create table celebrity_notices(id int, slug text, publication_status text, archived_at timestamptz);
create table celebrity_notice_localizations(notice_id int, locale text, title text);
create table home_banners(id int, publication_status text);
create table home_banner_localizations(banner_id int, locale text, title text, description text, cta_label text, alt text);
create table live_events(id int, slug text, publication_status text, archived_at timestamptz);
create table live_event_localizations(live_event_id int, locale text, title text);
create table benefits(id int, slug text, publication_status text, archived_at timestamptz);
create table benefit_localizations(benefit_id int, locale text, title text);
insert into celebrities values (1,'elina','published',null,'{"ja":"エリナ"}'),(2,'no-en','published',null,'{}'),(3,'korean-en','published',null,'{}'),(4,'draft','draft',null,'{}'),(5,'archived','published',now(),'{}');
insert into celebrity_localizations values (1,'ko','엘리나'),(1,'en','Elina'),(2,'ko','새 사람'),(3,'ko','김민주'),(3,'en','김민주');
insert into home_notices values (1,'wave','published',null),(2,'guide','published',null);
insert into home_notice_localizations values (1,'ko','개최'),(1,'en','팬덤 플랫폼 꺄, KYAA WAVE 개최'),(2,'ko','안내'),(2,'en','Guide');
insert into home_banners values (1,'published');
insert into home_banner_localizations values (1,'ko','','','','배너'),(1,'en','','','','Banner');
`;

test('missing and untranslated English rows are counted, drafts and archived rows are not', { skip: local ? false : 'no loopback PGHOST' }, () => {
  const name = `i18n_check_${process.pid}_${Date.now()}`;
  run('createdb', [name]);
  try {
    run('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', name], schema);
    const rows = run('psql', ['-X', '-q', '-At', '-F', '|', '-P', 'footer=off', '-v', 'ON_ERROR_STOP=1', '-d', name, '-f', resolve('scripts/i18n-data-check.sql')]).trim().split('\n');
    assert.deepEqual(rows, [
      'creator|3|1|1|0|3|korean-en no-en',
      'home_banner|1|0|0|0|1|',
      'home_notice|2|0|1|0|2|wave',
      'creator_display_names|3|2|1|elina korean-en no-en',
    ]);
  } finally { run('dropdb', ['--if-exists', name]); }
});

test('the check cannot write', () => {
  const sql = execFileSync('cat', [resolve('scripts/i18n-data-check.sql')], { encoding: 'utf8' }).replace(/--.*$/gm, '').toLowerCase();
  assert.match(sql, /begin transaction read only;/);
  assert.match(sql, /rollback;\s*$/);
  assert.doesNotMatch(sql, /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|commit)\b/);
});
