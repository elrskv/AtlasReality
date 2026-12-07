-- Probe 011, step 0: extensions, a separate schema and a look at what the draft offers for a test set.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f setup.sql

\encoding UTF8
\timing on
create extension if not exists pg_trgm;
create extension if not exists vector;
create schema if not exists probe_vec;
comment on schema probe_vec is 'Probe 011: comparison by meaning. One-off, not part of the proposal.';

select extname, extversion from pg_extension where extname in ('pg_trgm', 'vector');

\echo === record kinds
select record_kind, count(*), round(avg(length(lead))) as avg_lead_chars,
       percentile_disc(0.5) within group (order by length(lead)) as median_lead,
       percentile_disc(0.95) within group (order by length(lead)) as p95_lead,
       count(*) filter (where lead is null or lead = '') as no_lead
from draft.article group by 1 order by 1;

\echo === name sources
select source, is_main, count(*) from draft.name group by 1, 2 order by 1, 2;

\echo === table comments
select c.relname, col_description(c.oid, a.attnum) as comment, a.attname
from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
where n.nspname = 'draft' and c.relname in ('article', 'name') and a.attnum > 0 and not a.attisdropped
order by c.relname, a.attnum;
