-- Probe 018, step 3: the rule of the first ways from a star as one function in the draft.
-- Reads draft.candidate, draft.article, draft.kind; creates the function draft.first_ways. No data is changed.
-- The same rule as s_rule in measure.py. One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f first_ways.sql

\encoding UTF8
\pset footer off
\timing on

create or replace function draft.first_ways(p_from integer, p_limit integer default 12)
returns table (to_id integer, score double precision)
language sql stable parallel safe
begin atomic
  select c.to_id,
           (case when exists (select 1 from draft.candidate r where r.from_id = c.to_id and r.to_id = c.from_id) then 3 else 0 end)
         + (case c.place when 1 then 3 when 3 then 1 else 0 end)
         + ln(1 + coalesce(c.clicks, 0))
         + (case k.kind when 'place' then -2 when 'overview' then -3 when 'person' then -1 when 'natural_object' then 1 when 'concept' then 0.5 else 0 end)
           as score
  from draft.candidate c
  join draft.article t on t.knowledge_id = c.to_id and t.record_kind = 0
  left join draft.kind k on k.knowledge_id = c.to_id
  where c.from_id = p_from and k.kind is distinct from 'service'
  order by score desc, c.to_id
  limit p_limit;
end;
comment on function draft.first_ways(integer, integer) is
  'Candidates of a knowledge in the order to show them before the AI has written the card (probe 018): the target links back +3; the link is in the lead +3, in the body +1; ln(1 + reader transitions); kind of the target: place -2, overview -3, person -1, natural object +1, concept +0.5; Wikimedia pages are left out';

\echo === the first three for the sources of the probe, to compare with measure.py
\pset format unaligned
\pset tuples_only on
\o /tmp/ways_sql_top3.tsv
select concat_ws(E'\t', s.knowledge_id, (select string_agg(w.to_id::text, ',' order by w.score desc, w.to_id) from draft.first_ways(s.knowledge_id, 3) w))
from probe_ways.source s order by s.knowledge_id;
\o
\pset format aligned
\pset tuples_only off

\echo === examples
select n.name as star, string_agg(t.title, '; ' order by w.score desc, w.to_id) as first_six
from draft.name n cross join lateral draft.first_ways(n.knowledge_id, 6) w join draft.article t on t.knowledge_id = w.to_id
where n.is_main and n.norm in ('энтропия', 'черная дыра', 'возрождение', 'римская империя', 'фотосинтез', 'эйнштейн, альберт', 'квантовая механика', 'демократия', 'россия', 'война и мир')
group by 1 order by 1;

\echo === time: a star with hundreds of candidates and the heaviest one
select knowledge_id as rome from draft.name where is_main and norm = 'римская империя' limit 1 \gset
select knowledge_id as russia from draft.name where is_main and norm = 'россия' limit 1 \gset
select (select count(*) from draft.candidate where from_id = :rome) as rome_candidates, (select count(*) from draft.candidate where from_id = :russia) as russia_candidates;
explain (analyze, costs off, buffers off, timing off, summary on) select * from draft.first_ways(:rome, 12);
explain (analyze, costs off, buffers off, timing off, summary on) select * from draft.first_ways(:russia, 12);
