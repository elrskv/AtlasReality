-- Probe 011: is the exact search over the whole base consistent with the exact search over the sample?
-- The members of the whole-base top 10 that belong to the sample must be the first members of the
-- sample top 10 (same vectors, fewer rivals). Compared for the big model: big_sub is exact (d_big has no index).
-- d_big holds vector(1024), d_bigfull halfvec(1024), so ties in distance may differ in the last digits.
-- One-off code.
\encoding UTF8
with x as (
    select r.test_id, r.knowledge_id, row_number() over (partition by r.test_id order by r.rnk) as pos
    from probe_vec.res r join probe_vec.sub s on s.id = r.knowledge_id
    where r.method = 'bigfull_x'),
cmp as (
    select x.test_id, x.pos, x.knowledge_id, b.knowledge_id as sample_id
    from x left join probe_vec.res b on b.test_id = x.test_id and b.method = 'big_sub' and b.rnk = x.pos)
select count(*) as compared, count(*) filter (where knowledge_id = sample_id) as same_place,
       count(*) filter (where knowledge_id is distinct from sample_id) as differ,
       count(distinct test_id) as tests, count(distinct test_id) filter (where knowledge_id is distinct from sample_id) as tests_with_difference
from cmp;
