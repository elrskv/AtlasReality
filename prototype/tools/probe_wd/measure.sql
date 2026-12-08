-- Probe 013, step 5: what Wikidata gives the records of the draft - coverage, kind of a knowledge, names, typed links.
-- Reads schemas draft, probe_wd, probe_vec, probe_names; writes temporary tables only.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f measure.sql

\encoding UTF8
\pset footer off
set work_mem = '512MB';
create or replace function pg_temp.nrm(text) returns text language sql immutable as
$$ select lower(replace(replace(btrim($1), 'ё', 'е'), 'Ё', 'Е')) $$;

-- the articles of the draft with their Wikidata item
create temp table art as
select a.knowledge_id, a.title, a.text_bytes, p.item
from draft.article a left join probe_wd.page_item p using (wiki_page_id) where a.record_kind = 0;
create index on art (item); create index on art (knowledge_id); analyze art;

\echo === 1. coverage of the articles
select count(*) as articles,
       count(item) as with_item,
       count(*) filter (where exists (select 1 from probe_wd.label l where l.item = art.item)) as with_ru_label,
       count(*) filter (where exists (select 1 from probe_wd.descr d where d.item = art.item)) as with_ru_description,
       count(*) filter (where exists (select 1 from probe_wd.alias s where s.item = art.item)) as with_ru_alias,
       count(*) filter (where exists (select 1 from probe_wd.claim c where c.item = art.item and c.prop = 31)) as with_p31,
       count(*) filter (where exists (select 1 from probe_wd.claim c where c.item = art.item and c.prop = 279)) as with_p279,
       count(*) filter (where item is not null and not exists (select 1 from probe_wd.claim c where c.item = art.item and c.prop in (31, 279))) as item_without_p31_p279
from art;

\echo === 1a. the Russian label against the title of the article
select count(*) as with_label,
       count(*) filter (where pg_temp.nrm(l.label) = pg_temp.nrm(a.title)) as label_is_title,
       count(*) filter (where pg_temp.nrm(l.label) = pg_temp.nrm(regexp_replace(a.title, ' [(][^()]*[)]$', ''))) as label_is_title_without_brackets
from art a join probe_wd.label l on l.item = a.item;

-- 2. kind of a knowledge: the classes of P31 and their ancestors by P279 against a short list of roots
create temp table root (anc bigint primary key, kind text, prio int);
insert into root values
 (4167410, 'wikimedia page', 1), (13406463, 'wikimedia page', 1), (4167836, 'wikimedia page', 1), (17442446, 'wikimedia page', 1),
 (5, 'person', 2),
 (16521, 'taxon', 3),
 (14897293, 'fictional', 4),
 (6999, 'celestial body', 5),
 (27096213, 'place', 6), (618123, 'place', 6), (17334923, 'place', 6),
 (43229, 'organization', 7),
 (386724, 'work', 8), (17537576, 'work', 8),
 (1656682, 'event', 9), (1190554, 'event', 9);

create temp table art_kind as
select a.knowledge_id,
       (select r.kind from probe_wd.claim c join probe_wd.class_up u on u.class = c.value join root r on r.anc = u.anc
        where c.item = a.item and c.prop = 31 order by r.prio limit 1) as kind,
       (select count(distinct r.kind) from probe_wd.claim c join probe_wd.class_up u on u.class = c.value join root r on r.anc = u.anc
        where c.item = a.item and c.prop = 31) as kinds,
       exists (select 1 from probe_wd.claim c where c.item = a.item and c.prop = 31) as p31,
       exists (select 1 from probe_wd.claim c where c.item = a.item and c.prop = 279) as p279
from art a;
create index on art_kind (knowledge_id); analyze art_kind;

\echo === 2. kind of the articles
select coalesce(kind, case when p31 then 'other, has P31' when p279 then 'class: P279 only' else 'no P31 and no P279' end) as kind,
       count(*) as articles, round(100.0 * count(*) / sum(count(*)) over (), 2) as pct,
       count(*) filter (where kinds > 1) as match_several_roots
from art_kind group by 1 order by 2 desc;

\echo === 2a. "other, has P31": the most frequent classes
select c.value as class, l.label, count(*) as articles
from art a join art_kind k using (knowledge_id) join probe_wd.claim c on c.item = a.item and c.prop = 31
left join probe_wd.label l on l.item = c.value
where k.kind is null group by 1, 2 order by 3 desc limit 40;

\echo === 2b. "other, has P31": a sample of titles
select a.title, (select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value
                 where c.item = a.item and c.prop = 31) as p31
from art a join art_kind k using (knowledge_id) where k.kind is null and k.p31 order by md5(a.title) limit 30;

\echo === 2c. "class: P279 only": a sample of titles
select a.title, (select string_agg(coalesce(l.label, 'Q' || c.value), '; ') from probe_wd.claim c left join probe_wd.label l on l.item = c.value
                 where c.item = a.item and c.prop = 279) as p279
from art a join art_kind k using (knowledge_id) where k.kind is null and not k.p31 and k.p279 order by md5(a.title) limit 30;

\echo === 2d. "no P31 and no P279": a sample of titles
select a.title from art a join art_kind k using (knowledge_id) where k.kind is null and not k.p31 and not k.p279 and a.item is not null order by md5(a.title) limit 20;

\echo === 2e. several roots at once: the most frequent pairs
select kinds, count(*) from (
    select a.knowledge_id, string_agg(distinct r.kind, ' + ' order by r.kind) as kinds
    from art a join probe_wd.claim c on c.item = a.item and c.prop = 31 join probe_wd.class_up u on u.class = c.value join root r on r.anc = u.anc
    group by 1 having count(distinct r.kind) > 1) x group by 1 order by 2 desc limit 15;

-- 3. names: does Wikidata know the names of the test set of probes 011 and 012
create temp table wd_name as
select a.knowledge_id, pg_temp.nrm(s.alias) as norm, 'alias' as src from art a join probe_wd.alias s on s.item = a.item
union select a.knowledge_id, pg_temp.nrm(l.label), 'label' from art a join probe_wd.label l on l.item = a.item;
create index on wd_name (norm); create index on wd_name (knowledge_id); analyze wd_name;

create temp table t as
select x.test_id, x.query, x.target_id,
       case when x.bucket = 'spelling' then '1 spelling differs'
            when not (x.query ~ '[а-яА-ЯёЁ]' and x.query !~ '[a-zA-Z]') then '2 not in Cyrillic'
            when c.category = 'same' then '3 same knowledge, other words'
            when c.category = 'part' then '4 a part of the article''s subject'
            when c.category = 'related' then '5 a different, related thing'
            else '6 unclear' end as kind,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method in ('trgm', 'fts') and r.rnk <= 5 and r.knowledge_id = x.target_id) as words,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'e5s_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as small,
       exists (select 1 from probe_vec.res r where r.test_id = x.test_id and r.method = 'bigfull_x' and r.rnk <= 5 and r.knowledge_id = x.target_id) as big,
       exists (select 1 from wd_name w where w.norm = pg_temp.nrm(x.query) and w.knowledge_id = x.target_id) as wd,
       (select count(distinct w.knowledge_id) from wd_name w where w.norm = pg_temp.nrm(x.query) and w.knowledge_id <> x.target_id) as wd_rivals
from probe_vec.test x left join probe_names.class c using (test_id);

\echo === 3. the test set of names: what Wikidata adds
select kind, count(*) as names,
       round(100.0 * count(*) filter (where words) / count(*), 1) as words,
       round(100.0 * count(*) filter (where wd) / count(*), 1) as wikidata,
       round(100.0 * count(*) filter (where words or wd) / count(*), 1) as words_or_wikidata,
       round(100.0 * count(*) filter (where words or small) / count(*), 1) as words_or_small,
       round(100.0 * count(*) filter (where words or small or wd) / count(*), 1) as words_small_wikidata,
       round(100.0 * count(*) filter (where words or small or big) / count(*), 1) as words_small_large,
       count(*) filter (where not words) as words_miss,
       count(*) filter (where not words and wd) as of_them_in_wikidata,
       count(*) filter (where not (words or small or big)) as nobody,
       count(*) filter (where not (words or small or big) and wd) as of_them_in_wikidata_2,
       count(*) filter (where wd_rivals > 0) as name_also_of_other_item
from t group by rollup (kind) order by kind;

\echo === 3a. same knowledge, other words, missed by words: found in Wikidata (sample) and not found (sample)
select t.query, a.title, t.wd from t join art a on a.knowledge_id = t.target_id
where t.kind like '3%' and not t.words order by t.wd desc, md5(t.query) limit 50;

-- 4. the Russian aliases as new names for the registry
\echo === 4. aliases of the articles against the registry of names
with al as (select distinct knowledge_id, norm from wd_name where src = 'alias')
select count(*) as alias_names,
       count(*) filter (where exists (select 1 from draft.name n where n.knowledge_id = al.knowledge_id and pg_temp.nrm(n.name) = al.norm)) as already_a_name_of_it,
       count(*) filter (where not exists (select 1 from draft.name n where n.knowledge_id = al.knowledge_id and pg_temp.nrm(n.name) = al.norm)) as new_names,
       count(*) filter (where not exists (select 1 from draft.name n where n.knowledge_id = al.knowledge_id and pg_temp.nrm(n.name) = al.norm)
                          and al.norm !~ '[а-я]') as new_not_cyrillic,
       count(*) filter (where not exists (select 1 from draft.name n where n.knowledge_id = al.knowledge_id and pg_temp.nrm(n.name) = al.norm)
                          and exists (select 1 from draft.name n where n.knowledge_id <> al.knowledge_id and n.norm = al.norm)) as new_but_a_name_of_another
from al;

\echo === 4a. new names: a sample
with al as (select distinct knowledge_id, norm from wd_name where src = 'alias')
select a.title, al.norm as alias from al join art a using (knowledge_id)
where not exists (select 1 from draft.name n where n.knowledge_id = al.knowledge_id and pg_temp.nrm(n.name) = al.norm) and al.norm ~ '[а-я]'
order by md5(al.norm) limit 40;

-- 5. typed links: statements "item - property - item" where both ends are articles of the draft
create temp table tl as
select a.knowledge_id as from_id, b.knowledge_id as to_id, c.prop
from art a join probe_wd.claim c on c.item = a.item join art b on b.item = c.value where a.knowledge_id <> b.knowledge_id;
create index on tl (from_id, to_id); analyze tl;

\echo === 5. typed links between the articles
select count(*) as statements, count(distinct (from_id, to_id)) as pairs, count(distinct from_id) as articles_with_a_link,
       count(distinct prop) as properties from tl;

\echo === 5a. the pairs against the candidates from the text of the articles
with p as (select distinct from_id, to_id from tl)
select count(*) as pairs,
       count(*) filter (where exists (select 1 from draft.candidate c where c.from_id = p.from_id and c.to_id = p.to_id)) as also_a_candidate,
       count(*) filter (where exists (select 1 from draft.candidate c where c.from_id = p.to_id and c.to_id = p.from_id)) as candidate_in_reverse,
       count(*) filter (where not exists (select 1 from draft.candidate c where (c.from_id = p.from_id and c.to_id = p.to_id))
                          and not exists (select 1 from draft.candidate c where (c.from_id = p.to_id and c.to_id = p.from_id))) as not_in_the_text
from p;

\echo === 5b. by property, top 40
select 'P' || t.prop as property, count(*) as statements,
       count(*) filter (where exists (select 1 from draft.candidate c where c.from_id = t.from_id and c.to_id = t.to_id)) as also_a_candidate
from tl t group by 1 order by 2 desc limit 40;

\echo === 5c. typed links per article
select width_bucket(n, array[1, 2, 4, 8, 16, 32, 64]) as bucket, min(n) as from_n, max(n) as to_n, count(*) as articles
from (select a.knowledge_id, (select count(*) from tl where tl.from_id = a.knowledge_id) as n from art a) x group by 1 order by 1;

\echo === 6. dates and coordinates
select count(distinct a.knowledge_id) filter (where v.kind = 'c') as with_coordinates,
       count(distinct a.knowledge_id) filter (where v.kind = 't') as with_a_date,
       count(distinct a.knowledge_id) filter (where v.prop = 569) as with_date_of_birth,
       count(distinct a.knowledge_id) filter (where v.prop = 571) as with_inception
from art a join probe_wd.val v on v.item = a.item;
