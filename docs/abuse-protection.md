# Query abuse protection

SubGov's read-only Server Actions are public HTTP endpoints. Action IDs, CORS, wallet connection and
Origin checks are not bot prevention. This first phase controls query cost **without Redis or another service**.

## What is protected

- All nine governance Actions validate chains, SS58/AccountId32 addresses, numeric IDs, page numbers,
  string lengths and raw batch lengths before reading data. Oversized/invalid batches are rejected.
  The Action request-body limit is 32 KiB; batch reads run at most four workers at a time.
- Actions consume a per-client weighted token budget, including cache hits. Briefs/tags/identities cost one
  token per distinct item (minimum one); delegations/nested votes four, statistics two, search three, deposits one.
  Complete vote analysis costs one initial token plus one per fetched page, including cache hits.
- Every actual Subscan HTTP attempt consumes one process-wide token and one concurrency slot. This includes
  SSR reads, People/relay sources, optional requests and retries. Admission rejects immediately rather than
  creating an unbounded queue. Slots are released in `finally` after the response body is consumed.
- HTTP timeouts remain 15 seconds (4 seconds for best-effort reads). The existing 30-second cache remains;
  identical concurrent misses in the same process share one upstream request.
- Expected Action errors return a safe error code, message and `retryAfter` seconds. The UI displays a
  deduplicated toast; search distinguishes failure from no matches. There is no automatic retry loop.
  These are Next.js Action results, not custom HTTP 429 responses. Existing loaded data and cached server
  reads can remain available; rejected new queries do not cancel transactions already submitted to the chain.

## Configuration and rollout

The default mode is `off`, so merging the PR alone does not enable budgets.
`SUBGOV_ACTION_MODE` and `SUBGOV_UPSTREAM_MODE` independently override `SUBGOV_ABUSE_MODE` for their
respective layers; omitted overrides inherit the legacy mode, preserving existing deployments.
An empty/invalid effective mode fails closed for that layer. Omit unused variables rather than setting them empty. Input validation, the body-size
limit and bounded batch workers apply in every mode. Configure and review the trusted ingress, start with
`observe`, then set `enforce`. `observe` records would-limit events but admits over-budget requests; it is
not protection during an attack. The bounded client table still rejects new identities if full in either mode.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SUBGOV_ABUSE_MODE` | `off` | Legacy fallback for both layers: `off`, `observe` or `enforce`. |
| `SUBGOV_ACTION_MODE` | inherit fallback | Override per-client Action admission only. |
| `SUBGOV_UPSTREAM_MODE` | inherit fallback | Override upstream total rate and concurrency admission only. |
| `SUBGOV_TRUSTED_IP_HEADER` | unset | A single-IP header overwritten by trusted ingress. Missing/invalid/comma-separated values share the `unknown` bucket. |
| `SUBGOV_ACTION_RATE` | `240` | Weighted Action tokens refilled per minute per client, per process. |
| `SUBGOV_ACTION_BURST` | `120` | Action bucket capacity; keep at least 60 to admit the largest valid batch. |
| `SUBGOV_UPSTREAM_RATE` | `1500` | Upstream tokens refilled per minute per process: **25 QPS on average**. |
| `SUBGOV_UPSTREAM_BURST` | `50` | Short upstream burst allowance. This is not a strict 25-requests-per-second cap. |
| `SUBGOV_UPSTREAM_CONCURRENCY` | `32` | Active upstream HTTP attempts per process. |

When the ingress handles real-IP rate limiting, use:

```dotenv
SUBGOV_ACTION_MODE=off
SUBGOV_UPSTREAM_MODE=enforce
SUBGOV_UPSTREAM_RATE=1500
SUBGOV_UPSTREAM_BURST=50
SUBGOV_UPSTREAM_CONCURRENCY=32
```

This requires no trusted IP header in the application. The disabled Action layer does not read headers,
create client buckets, charge per-page analysis tokens or emit `unknown_client` metrics. Validation and
bounded batch workers still apply; every actual upstream HTTP attempt, including SSR and retries, remains
protected. Each layer ignores the other layer's numeric configuration. With Action admission disabled,
cache-hit requests are not client-rate-limited by the app; enforce that policy at the ingress.
Ingress configuration is separate and is not changed by these application settings.

Budgets live in memory and are shared across server bundles **within a Node process**. Replicas and Node
workers have independent budgets; restarts reset them. For N processes, sustained aggregate admission can
reach N × 1500/minute, burst capacity N × 50, and concurrency N × 32. Include autoscaling limits and rolling
update surge in N. These limits are not a cluster-wide or billing quota. Size per-process limits against
upstream capacity and the **maximum** process count; replica count changes require reviewing that budget.
The concurrency cap can reduce effective throughput below 25 QPS when responses are slow; that is intentional.

Token buckets refill gradually using a monotonic clock. Rejected admission does not spend tokens. Requests
already admitted continue to completion; released concurrency slots can be reused immediately. At most 4,096
client identities are retained per process. Only fully replenished idle buckets are removed, so rotating IPs
cannot reset someone else's quota by forcing eviction. A full table rejects new identities until space recovers.
Raw IP keys exist only in process memory and are never included in the protection logs.

Trust boundary requirements when application-side client admission is enabled:

1. The ingress must strip incoming copies and **overwrite** the configured IP header with a verified client
   IP. Do not select `X-Forwarded-For` just because it exists. This code does not parse forwarding lists.
2. Restrict origin access to the trusted ingress, or callers can forge that header by bypassing it.
3. IPv6 is currently accounted per full address. IP rotation and distributed callers remain possible;
   the process-wide upstream budget still caps their combined upstream cost on each instance.
4. Without a trusted header, all Actions share the `unknown` bucket. Investigate `unknown_client` metrics
   before enforcement so ordinary users behind the proxy do not accidentally share that fallback quota.

Use the owning `ops/github-kubernetes-manifests` repository for reviewed deployment configuration changes.
This application PR does not change ingress trust or deploy production. No additional infrastructure is needed.
Before enforcement, exercise normal multi-tab, wallet and search traffic in staging; shared NAT users may
need a larger client budget. Restart the process after changing configuration. Set both layer overrides to `off` to disable all budgets;
changing only the fallback does not override an explicit layer mode. Disabling budgets should be
time-limited if abuse is ongoing.

## Monitoring

A `subgov_abuse_mode` JSON event records the effective mode on first use of each layer, with
`scope: action` or `scope: upstream`. Each active process also emits
`event: subgov_abuse` at most once per minute (on the next metric update), with counters that reset after
emission. Aggregate them across processes in the existing log platform. No raw IP, wallet address, search
term, upstream URL or credential is included in these metrics.

- `action_denied`, `upstream_denied`, `action_would_limit`, `upstream_would_limit`: admission pressure.
- `action_limited`, `action_invalid`, `action_unavailable`, `action_error`: caller-visible outcomes.
- `unknown_client`: absent/invalid trusted IP metadata. Investigate before enforcing client limits.
- `upstream_attempt`, `upstream_ok`, `upstream_http_error`, `upstream_transport_error`, `upstream_duration_ms`:
  actual load and latency. Mean duration is duration sum / attempts over the same interval.
- `cache_lookup`, `cache_loader`, `coalesced`: cache effectiveness and duplicate suppression.
  `1 - cache_loader/cache_lookup` is approximate because background revalidation can run loaders.

Alert on sustained denials/errors, rising latency, and unexpected `off` mode after rollout. Logs are emitted
on activity, not on a timer; process exit can lose the last partial interval. They are not a billing ledger.
No unauthenticated metrics endpoint is introduced.

## Limits and follow-up

This bounds backend data-query cost, not volumetric DDoS or all HTML/asset traffic. DeGov and browser-to-chain
RPC are outside this budget. An attacker can still exhaust a shared per-process budget and cause degraded
reads for others. Edge request/connection limits or conditional bot challenges can be added if warranted.
If exact cluster-wide quotas become necessary later, replace the in-memory admission implementation with a
shared store; the first phase deliberately accepts per-instance accounting to keep operations simple.

## Validation

`pnpm test:abuse` needs no external services. It uses a deterministic clock to exercise weighted limits,
refill, release/idempotency, bounded client-table cleanup, observe mode and independent process budgets.
It also exercises exported Actions with mocked read models, invalid inputs, spoofed forwarding metadata,
safe result errors, bounded batch workers, coalesced cache misses and charging retries before HTTP dispatch.
It runs as part of `pnpm test`.
