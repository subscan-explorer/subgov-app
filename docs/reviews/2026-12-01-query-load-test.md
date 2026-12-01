# Ten-user query concurrency test — 2026-12-01

## Result

Raise the default per-process upstream concurrency cap from 8 to 32. Retain the
1500/minute refill rate and burst capacity of 50. This avoids rejections in the
sampled ten-user workloads without introducing a queue or external dependency.

| Cap | Cold workload | Main/complete results | Denied upstream attempts | Peak upstream concurrency |
| ---: | --- | ---: | ---: | ---: |
| 8 | Homepage | 10/10 main pages; partial data | 20 | 8 |
| 8 | Different referendum details | 3/10 | 23 | 8 |
| 8 | Recent full statistics | 4/10 | 8 | 8 |
| 8 | Historical full statistics | 2/10 | 19 | 8 |
| 16 | Homepage | 10/10 | 0 | 10 |
| 16 | Different referendum details | 5/10 | 15 | 16 |
| 16 | Recent full statistics | 9/10 | 1 | 16 |
| 16 | Historical full statistics | 5/10 | 13 | 16 |
| 32 | Homepage | 10/10 | 0 | 10 |
| 32 | Different referendum details | 10/10 | 0 | 31 |
| 32 | Recent full statistics | 10/10 | 0 | 17 |
| 32 | Historical full statistics | 10/10 | 0 | 29 |

The three recent workloads at cap 32 passed three cold/warm repetitions each
(18 waves / 180 user visits), with no admission failures. Every fully warm wave
across caps completed 10/10 with zero upstream requests. Cap 48 also passed the
historical workload without material benefit. Cold cap-32 representative maximum
response times were about 2 seconds for home, 7.4 seconds for detail plus automatic
reads, 2.4 seconds for recent statistics, and 5 seconds for historical statistics.
These are local measurements, not production latency promises.

## Method

- Production Next.js 16.4.6, Node.js 24.22.1, code db593e0, one local Node process.
- Action admission off; upstream admission enforce, rate 1500/minute, burst 50.
- Ten simultaneous HTTP users; homepage SSR and real Server Action wire requests.
  Different-detail users load SSR followed by nested votes and full statistics,
  sequentially within each user. This is not a browser-rendering benchmark.
- Recent sample: #1973–#1964, with 12–67 votes. Historical statistics sample:
  #1900, #1800, #1600, #1500, #1400, #1300, #1200, #1100, #1000, #1973
  (13–275 votes).
- Recorded 154 distinct real upstream responses using bounded sequential fetches;
  repeated load used local replay with each response's measured fetch delay
  (median 668 ms, P95 1427 ms), avoiding repeated pressure on the live API.
- Cold waves restart Node and clear the Next data cache. Warm waves fully prime
  the cache with admission disabled, then restart the limited process retaining
  cache data. Both start with fresh token budgets.
- Validate returned data/errors, actual proxy concurrency, admission counters,
  and complete aggregates against the unthrottled baseline. All replay inputs
  were present. HTTP 200 alone does not establish success: homepage fallback
  components can conceal rejected reads.
- A separate fixed-300-ms exploratory replay likewise failed at 8/16 and passed
  at 32/48; its detail Actions ran in parallel and are not mixed into the table.

## Boundaries

Production CPU/memory limits, public network latency, two-replica balancing,
wallet/chain RPC, browser hydration/rendering and DeGov capacity were not tested.
Discussion lookup used a local fixed response. No production configuration was
changed by the test. Raw response fixtures and credentials are not committed.

#1700 failed complete-statistics generation even with admission disabled and was
excluded from the admission comparison; its underlying issue remains unclassified.
The sample does not cover near-5000-vote analyses or guarantee every possible
combination of ten user actions will fit. Continue monitoring denials and upstream
latency after rollout. Two replicas at 32 permit 64 concurrent upstream attempts;
a three-process rolling-update surge permits 96. Upstream production capacity
must be assessed separately from this application's admission threshold.
