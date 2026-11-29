-- Creator names for the 11 app languages other than ko and en (FB-1129-I18N-LEAK-LINT).
-- celebrity_localizations keeps the Korean and English rows (content_locale is ko|en); the other languages' spelling lives here as
-- {locale: name}, so a screen in ja/th/ru/... no longer needs a code table to show a creator without Hangul. A language left out shows the English name.
-- Values must not contain Hangul (the same rule the screen check enforces). save_admin_celebrity does not touch this column.
begin;
set local lock_timeout = '5s';

-- Idempotent: an earlier numbering of this change may already be on DEV, so the column, the check and the functions are re-created safely.
alter table public.celebrities add column if not exists display_names jsonb not null default '{}'::jsonb;
alter table public.celebrities drop constraint if exists celebrities_display_names_valid;
alter table public.celebrities add constraint celebrities_display_names_valid check (
  jsonb_typeof(display_names) = 'object'
  and display_names - array['ja','zh-Hans','zh-Hant','es','id','vi','th','pt','fr','ru','mn'] = '{}'::jsonb
  and display_names::text !~ '[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힣ힰ-퟿]'
);

-- Admin read, one creator or all (p_celebrity null). Volatile on purpose: require_content_editor locks the actor row.
create or replace function public.read_admin_celebrity_display_names(p_actor uuid, p_celebrity uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_content_editor(p_actor, false);
  return coalesce((
    select jsonb_agg(jsonb_build_object('celebrityId', c.id, 'names', c.display_names) order by c.display_order, c.slug)
    from public.celebrities c
    where c.archived_at is null and (p_celebrity is null or c.id = p_celebrity)
  ), '[]'::jsonb);
end $$;

-- Admin write. p_names = {locale: name}; an empty or null value removes that language (it falls back to English). Only the languages named change.
create or replace function public.save_admin_celebrity_display_names(p_actor uuid, p_correlation uuid, p_celebrity uuid, p_names jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item record;
  v_next jsonb;
  v_before jsonb;
  v_value text;
begin
  perform public.require_content_editor(p_actor, true);
  if p_correlation is null then raise exception 'correlation id is required'; end if;
  if jsonb_typeof(p_names) is distinct from 'object' then raise exception 'invalid display names'; end if;
  select c.display_names into v_before from public.celebrities c where c.id = p_celebrity and c.archived_at is null for update;
  if not found then raise exception 'content not found'; end if;
  v_next := v_before;
  for item in select key, value from jsonb_each(p_names) loop
    if jsonb_typeof(item.value) = 'null' then
      v_next := v_next - item.key;
      continue;
    end if;
    if jsonb_typeof(item.value) <> 'string' then raise exception 'invalid display names'; end if;
    v_value := btrim(item.value #>> '{}');
    if v_value = '' then
      v_next := v_next - item.key;
    elsif char_length(v_value) > 120 or v_value ~ '[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힣ힰ-퟿]' or item.key <> all (array['ja','zh-Hans','zh-Hant','es','id','vi','th','pt','fr','ru','mn']) then
      raise exception 'invalid display names';
    else
      v_next := v_next || jsonb_build_object(item.key, v_value);
    end if;
  end loop;
  update public.celebrities set display_names = v_next, updated_at = now() where id = p_celebrity;
  insert into public.audit_logs(actor_admin_allowlist_id, action, entity_type, entity_id, before_after_summary, correlation_id)
  values (p_actor, 'celebrity.display_names.updated', 'celebrity', p_celebrity::text,
    jsonb_build_object('before', v_before, 'after', v_next), p_correlation);
  return jsonb_build_array(jsonb_build_object('celebrityId', p_celebrity, 'names', v_next));
end $$;

-- Public read for screens: {slug: {locale: name}} of published creators. No draft or archived creator, no ids.
create or replace function public.read_celebrity_display_names()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(c.slug, c.display_names), '{}'::jsonb)
  from public.celebrities c
  where c.status = 'published' and c.archived_at is null and c.display_names <> '{}'::jsonb;
$$;

revoke all on function public.read_admin_celebrity_display_names(uuid, uuid), public.save_admin_celebrity_display_names(uuid, uuid, uuid, jsonb),
  public.read_celebrity_display_names() from public, anon, authenticated;
grant execute on function public.read_admin_celebrity_display_names(uuid, uuid), public.save_admin_celebrity_display_names(uuid, uuid, uuid, jsonb),
  public.read_celebrity_display_names() to service_role;

-- Backfill: the spelling the code table (creator-names.ts) used so far. Only rows still empty.
update public.celebrities set display_names='{"ja":"チャンハ","zh-Hans":"Changha","zh-Hant":"Changha","es":"Changha","id":"Changha","vi":"Changha","th":"ชางฮา","pt":"Changha","fr":"Changha","ru":"Чанха","mn":"Changha"}'::jsonb where slug='changha' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"エリナ","zh-Hans":"Elina","zh-Hant":"Elina","es":"Elina","id":"Elina","vi":"Elina","th":"เอลินา","pt":"Elina","fr":"Elina","ru":"Элина","mn":"Elina"}'::jsonb where slug='elina' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ユナ","zh-Hans":"Yuna","zh-Hant":"Yuna","es":"Yuna","id":"Yuna","vi":"Yuna","th":"ยูนา","pt":"Yuna","fr":"Yuna","ru":"Юна","mn":"Yuna"}'::jsonb where slug='yuna' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"kyaa ドサ","zh-Hans":"kyaa Dosa","zh-Hant":"kyaa Dosa","es":"kyaa Dosa","id":"kyaa Dosa","vi":"kyaa Dosa","th":"kyaa โดซา","pt":"kyaa Dosa","fr":"kyaa Dosa","ru":"kyaa Доса","mn":"kyaa Dosa"}'::jsonb where slug='dosa' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ジェニー・チョン","zh-Hans":"Jenny Jeong","zh-Hant":"Jenny Jeong","es":"Jenny Jeong","id":"Jenny Jeong","vi":"Jenny Jeong","th":"เจนนี่ จอง","pt":"Jenny Jeong","fr":"Jenny Jeong","ru":"Дженни Чон","mn":"Jenny Jeong"}'::jsonb where slug='jenny-jeong' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"パク・ミョンホ","zh-Hans":"Myungho Park","zh-Hant":"Myungho Park","es":"Myungho Park","id":"Myungho Park","vi":"Myungho Park","th":"พัก มย็องโฮ","pt":"Myungho Park","fr":"Myungho Park","ru":"Пак Мёнхо","mn":"Myungho Park"}'::jsonb where slug='park-myungho' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ヒョンジ","zh-Hans":"Hyunji","zh-Hant":"Hyunji","es":"Hyunji","id":"Hyunji","vi":"Hyunji","th":"ฮยอนจี","pt":"Hyunji","fr":"Hyunji","ru":"Хёнджи","mn":"Hyunji"}'::jsonb where slug='hyunji' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ジェヒ","zh-Hans":"Jaehee","zh-Hant":"Jaehee","es":"Jaehee","id":"Jaehee","vi":"Jaehee","th":"แจฮี","pt":"Jaehee","fr":"Jaehee","ru":"Джэхи","mn":"Jaehee"}'::jsonb where slug='thisisj-official' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ヒロロ","zh-Hans":"Hiroro","zh-Hant":"Hiroro","es":"Hiroro","id":"Hiroro","vi":"Hiroro","th":"ฮิโรโระ","pt":"Hiroro","fr":"Hiroro","ru":"Хироро","mn":"Hiroro"}'::jsonb where slug='hiroro' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"キム・ミンジュ","zh-Hans":"Kim Minju","zh-Hant":"Kim Minju","es":"Kim Minju","id":"Kim Minju","vi":"Kim Minju","th":"คิม มินจู","pt":"Kim Minju","fr":"Kim Minju","ru":"Ким Минджу","mn":"Kim Minju"}'::jsonb where slug='mmnoo-s' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"キム・ミンジュ","zh-Hans":"Kim Minju","zh-Hant":"Kim Minju","es":"Kim Minju","id":"Kim Minju","vi":"Kim Minju","th":"คิม มินจู","pt":"Kim Minju","fr":"Kim Minju","ru":"Ким Минджу","mn":"Kim Minju"}'::jsonb where slug='mmnoo-s-dev' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"Knowing Study","zh-Hans":"Knowing Study","zh-Hant":"Knowing Study","es":"Knowing Study","id":"Knowing Study","vi":"Knowing Study","th":"Knowing Study","pt":"Knowing Study","fr":"Knowing Study","ru":"Knowing Study","mn":"Knowing Study"}'::jsonb where slug='knowingstudy' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"NCHIVE","zh-Hans":"NCHIVE","zh-Hant":"NCHIVE","es":"NCHIVE","id":"NCHIVE","vi":"NCHIVE","th":"NCHIVE","pt":"NCHIVE","fr":"NCHIVE","ru":"NCHIVE","mn":"NCHIVE"}'::jsonb where slug='nchive' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"We;Na","zh-Hans":"We;Na","zh-Hant":"We;Na","es":"We;Na","id":"We;Na","vi":"We;Na","th":"We;Na","pt":"We;Na","fr":"We;Na","ru":"We;Na","mn":"We;Na"}'::jsonb where slug='wena' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ARYEOM","zh-Hans":"ARYEOM","zh-Hant":"ARYEOM","es":"ARYEOM","id":"ARYEOM","vi":"ARYEOM","th":"ARYEOM","pt":"ARYEOM","fr":"ARYEOM","ru":"ARYEOM","mn":"ARYEOM"}'::jsonb where slug='aryeom' and display_names='{}'::jsonb;
update public.celebrities set display_names='{"ja":"ifew","zh-Hans":"ifew","zh-Hant":"ifew","es":"ifew","id":"ifew","vi":"ifew","th":"ifew","pt":"ifew","fr":"ifew","ru":"ifew","mn":"ifew"}'::jsonb where slug='ifewknow' and display_names='{}'::jsonb;
commit;
