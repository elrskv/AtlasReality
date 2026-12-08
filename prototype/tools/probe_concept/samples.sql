-- Probe 016, step 6: random samples of every kind, to be read by eye.
-- Reads probe_wd. One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f samples.sql
\encoding UTF8
\pset footer off
\pset format unaligned
\pset fieldsep ' | '
\pset tuples_only on
create temp view s as
select k.*, row_number() over (partition by coalesce(k.kind, 'undefined'), coalesce(k.how, case when k.item is null then 'no item' when not k.p31 and not k.p279 then 'no class' else 'unlabelled' end) order by md5(k.title || 'x')) as rn,
       coalesce(k.how, case when k.item is null then 'no item' when not k.p31 and not k.p279 then 'no class' else 'unlabelled' end) as why
from probe_wd.c_kind k;
select coalesce(kind, 'undefined') || ' / ' || why, title,
       coalesce((select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value where c.item = s.item and c.prop = 31), '') as p31,
       coalesce((select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value where c.item = s.item and c.prop = 279), '') as p279
from s
where rn <= case coalesce(kind, 'undefined') || '/' || why
                when 'person/instance' then 8 when 'concept/instance' then 60 when 'concept/instance, but a class itself' then 25 when 'concept/subclass' then 35
                when 'undefined/no class' then 30 when 'undefined/no item' then 10 when 'undefined/unlabelled' then 12
                when 'service/instance' then 8 when 'fictional/instance' then 15 when 'fictional/subclass' then 5
                when 'natural_object/subclass' then 10 when 'artifact/subclass' then 12 when 'overview/subclass' then 8
                else 30 end
order by 1, rn;
\echo === far labels: depth 5 and more
select k.kind, k.title, coalesce((select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value where c.item = k.item and c.prop = 31), '')
from probe_wd.c_kind k where k.how = 'instance' and k.depth_p31 >= 5 order by md5(k.title) limit 30;
select 'far labels in all', count(*) from probe_wd.c_kind where how = 'instance' and depth_p31 >= 5;
