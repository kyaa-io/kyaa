-- Managed banners can carry one picture per ratio. The wide (desktop) and landscape (mobile) pictures stay as they are;
-- a square 1:1 picture and a portrait 3:5 picture are added for the narrow side cards and the tall side column.
-- Each slot picks the picture closest to its own box, so an advertiser's portrait art is no longer cut into a wide band.
-- The five banner functions are patched in place: the DEV and production definitions are not byte-identical (see
-- HOME-SLOT-NULL-VIDEO-FIX-1128), so a whole-body rewrite could undo a fix that only one of them has.
begin;
set local lock_timeout='5s';

alter table public.home_banner_localizations
  add column if not exists square_asset_id uuid references public.public_image_assets(id) on delete restrict,
  add column if not exists portrait_asset_id uuid references public.public_image_assets(id) on delete restrict;

do $$
declare
  patch record; f record; next_body text; hits integer;
begin
  for patch in select * from (values
    ('public.read_published_home_banners(public.content_locale)',
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id)$a$,
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id),'squareImage',public.home_banner_asset_json(l.square_asset_id),'portraitImage',public.home_banner_asset_json(l.portrait_asset_id)$a$, 1),
    ('public.read_published_discovery_banners(public.content_locale)',
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id)$a$,
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id),'squareImage',public.home_banner_asset_json(l.square_asset_id),'portraitImage',public.home_banner_asset_json(l.portrait_asset_id)$a$, 1),
    ('public.read_published_slot_banners(public.content_locale,text)',
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id)$a$,
     $a$'mobileImage',public.home_banner_asset_json(l.mobile_asset_id),'squareImage',public.home_banner_asset_json(l.square_asset_id),'portraitImage',public.home_banner_asset_json(l.portrait_asset_id)$a$, 1),
    ('public.get_admin_home_banner_manager(uuid,uuid)',
     $a$'mobileImage',public.home_banner_asset_json(ko.mobile_asset_id)$a$,
     $a$'mobileImage',public.home_banner_asset_json(ko.mobile_asset_id),'squareImage',public.home_banner_asset_json(ko.square_asset_id),'portraitImage',public.home_banner_asset_json(ko.portrait_asset_id)$a$, 1),
    ('public.get_admin_home_banner_manager(uuid,uuid)',
     $a$'mobileImage',public.home_banner_asset_json(en.mobile_asset_id)$a$,
     $a$'mobileImage',public.home_banner_asset_json(en.mobile_asset_id),'squareImage',public.home_banner_asset_json(en.square_asset_id),'portraitImage',public.home_banner_asset_json(en.portrait_asset_id)$a$, 1),
    ('public.save_admin_managed_banner(uuid,uuid,uuid,uuid,integer,public.home_banner_kind,uuid,jsonb,text,text)',
     $a$desktop_asset_id,mobile_asset_id,desktop_video,mobile_video)$a$,
     $a$desktop_asset_id,mobile_asset_id,square_asset_id,portrait_asset_id,desktop_video,mobile_video)$a$, 1),
    ('public.save_admin_managed_banner(uuid,uuid,uuid,uuid,integer,public.home_banner_kind,uuid,jsonb,text,text)',
     $a$nullif(payload->>'mobileAssetId','')::uuid,$a$,
     $a$nullif(payload->>'mobileAssetId','')::uuid,nullif(payload->>'squareAssetId','')::uuid,nullif(payload->>'portraitAssetId','')::uuid,$a$, 1),
    ('public.save_admin_managed_banner(uuid,uuid,uuid,uuid,integer,public.home_banner_kind,uuid,jsonb,text,text)',
     $a$mobile_asset_id=excluded.mobile_asset_id,$a$,
     $a$mobile_asset_id=excluded.mobile_asset_id,square_asset_id=excluded.square_asset_id,portrait_asset_id=excluded.portrait_asset_id,$a$, 1)
  ) as p(signature, old_text, new_text, expected)
  loop
    select oid, prosrc into strict f from pg_proc where oid = patch.signature::regprocedure;
    if position(patch.new_text in f.prosrc) > 0 then continue; end if;
    hits := (length(f.prosrc) - length(replace(f.prosrc, patch.old_text, ''))) / length(patch.old_text);
    if hits <> patch.expected then raise exception 'BANNER_RATIO_PATCH_ANCHOR_CHANGED %', patch.signature; end if;
    next_body := replace(f.prosrc, patch.old_text, patch.new_text);
    execute replace(pg_get_functiondef(f.oid), f.prosrc, next_body);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
