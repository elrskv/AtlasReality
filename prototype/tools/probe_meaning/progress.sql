-- Probe 011: how far the searches have got. One-off code.
select method, count(*) as tests, round(percentile_cont(0.5) within group (order by ms)::numeric) as median_ms,
       round(percentile_cont(0.95) within group (order by ms)::numeric) as p95_ms
from probe_vec.timing group by 1 order by 1;
