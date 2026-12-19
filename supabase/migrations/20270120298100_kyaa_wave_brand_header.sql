-- kyaa wave brand home header (Figma 58:665 58:1440): the round-1 stage logo as the profile picture, the name written 'kyaa wave',
-- and the line under it '팬의 모든 순간이 모이는 곳'. Each value changes only while it is still the first value it was given,
-- so an operator's later edit in the CMS is never overwritten.
update public.celebrities
set image_url = '/images/kyaa-wave/wave-stage-logo-v1.webp', image_position = 'center'
where slug = 'kyaa-wave-fanpage' and image_url = 'https://kyaa.io/images/guest-home/kyaa-wordmark.svg';

update public.celebrity_localizations l
set name = 'kyaa wave'
from public.celebrities c
where c.id = l.celebrity_id and c.slug = 'kyaa-wave-fanpage' and l.name = 'Kyaa Wave';

update public.celebrity_localizations l
set summary = case l.locale when 'ko' then '팬의 모든 순간이 모이는 곳' else 'Where every fan moment comes together' end
from public.celebrities c
where c.id = l.celebrity_id and c.slug = 'kyaa-wave-fanpage' and l.summary = '2026. 10. 22. · Dragon Hill Lodge';
