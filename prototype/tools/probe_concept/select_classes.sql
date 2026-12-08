-- Probe 016, step 4: which classes get a kind by hand (by the AI), and the file for labelling.
-- The frequent classes first; then the parents that cover the most of what is still without a labelled ancestor.
-- Reads probe_wd; writes unlogged table probe_wd.c_pick.
-- One-off code. Run: psql -U postgres -d atlas_probe -v ON_ERROR_STOP=1 -f select_classes.sql

\encoding UTF8
\pset footer off
set work_mem = '1GB';

drop table if exists probe_wd.c_pick;
create unlogged table probe_wd.c_pick (class bigint primary key, round int not null, weight int not null);

insert into probe_wd.c_pick
select class, 0, n_inst + n_sub from probe_wd.c_class order by n_inst + n_sub desc, class limit 1300;

-- round 1 and 2: parents (one step up) of the classes that have no picked ancestor yet
do $$
begin
  for r in 1..2 loop
    insert into probe_wd.c_pick
    select u.anc, r, sum(c.n_inst + c.n_sub)::int
    from probe_wd.c_class c join probe_wd.c_up u on u.class = c.class and u.depth = 1
    where not exists (select 1 from probe_wd.c_up x join probe_wd.c_pick p on p.class = x.anc where x.class = c.class)
      and not exists (select 1 from probe_wd.c_pick p where p.class = u.anc)
    group by 1 order by 3 desc, 1 limit 500;
  end loop;
end $$;

\echo === picked classes and what they cover
select round, count(*) as classes, sum(weight) as weight from probe_wd.c_pick group by 1 order by 1;
select sum(c.n_inst + c.n_sub) as marks,
       sum(c.n_inst + c.n_sub) filter (where exists (select 1 from probe_wd.c_pick p where p.class = c.class)) as picked_itself,
       sum(c.n_inst + c.n_sub) filter (where exists (select 1 from probe_wd.c_up x join probe_wd.c_pick p on p.class = x.anc where x.class = c.class)) as has_picked_ancestor
from probe_wd.c_class c;

