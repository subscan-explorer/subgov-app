# Referendum vote analysis

## Scope and approved design

The November 30 prototype was approved for implementation inside referendum detail → Votes. Statistics is the default analysis view above the paginated vote table. Participation, vote-size distribution, conviction and latest-vote-date charts replace the former conviction-only Statistics view. Bubble and Nested remain available. The existing detail layout and Tally panel are retained (Tally is on the right on wide desktop layouts). No second voting-power-total chart is added.

## Counting and source

- Read every current valid vote page from `scan/referenda/votes`, independently of the displayed vote-table page. Aggregate on the server and send only buckets to the client.
- Participation reports unique direct voters and a separate delegated-voter count. All charts cover direct voters only; delegations are not counted twice.
- Use exact integer base units for histogram boundaries and weighted sums. Weighted power comes from indexed `votes`; token precision comes from the selected governance chain. Chart heights convert to numbers only after aggregation.
- Split accounts count once in overall participation and once per position. Multi-position ballots and ballots with an Abstain leg are identifiable as split; their Aye/Nay parts use a separate conviction bucket. An indexed single-leg split cannot be distinguished from a standard no-conviction vote using this endpoint alone.
- Abstain capital appears in the capital chart, but never in weighted-power or conviction charts.
- Timeline uses the latest indexed timestamp of each direct account's current ballot, UTC, with equal-duration buckets and explicit missing-timestamp exclusions. It is not a vote-event history or historical turnout.
- The page endpoint is not an atomic block snapshot. Count changes, repeated account/side rows, incomplete pages and errors reject the analysis, but same-count changes on disjoint pages cannot be detected. Indexed totals can lag the chain.

## Work bound

The existing upstream page size is 20. The collector allows up to 5,000 records, requests at most four pages concurrently and stops launching batches after a 45-second collection budget (already in-flight upstream requests may finish later). Per-page requests use the existing 30-second server cache. Oversized/incomplete/failed results show an unavailable state with retry rather than truncated statistics. Larger referenda should use a backend aggregate endpoint rather than raising the fan-out limit. No backend or deployment change is included.

## Verification

Node 24.22.1 / pnpm 11.24.0:

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`: passed.
- `pnpm audit`: no known vulnerabilities.
- Added tests for exact bin boundaries, very large balances, split-account deduplication, delegation exclusion, Abstain exclusion, UTC date gaps, missing dates, unknown conviction, empty results and failed/overlapping/changing/incomplete/oversized pagination.
- Real-data browser check: `/referenda/1973/?chain=polkadot#votes` on the local development server. Observed 38 direct and 24 delegated accounts; capital bins total 38. Statistics appears before the table, defaults correctly, and capital/power plus conviction measure controls work. Bubble and Nested still render. Exact-value disclosure opens correctly.
- Rendered checks: desktop 1440×1000 and mobile 390×844, light and dark. Mobile document width equals viewport width (390), with no page overflow. Axis labels were adjusted to remain centered on their groups. Charts stack on narrow layouts and precise values remain available without hover.
- Browser screenshots were inspected in the development session. This is implementation review, not production deployment verification or a new user design sign-off. Empty/error/large-data paths are covered by automated data tests, not live browser fixtures. No paired same-data screenshot set was exported.

## Bubble voter identification follow-up

The existing bubble chart exposed voter identity only through an SVG title. Bubbles now have responsive visible address labels (plus identity when there is room), native keyboard-operable buttons, a selected-state outline, and a persistent detail panel linking the full address to its chain-specific account page. The largest bubble is selected initially. A labeled voter selector also exposes circles too small to target or label on touch screens. Selection is keyed by address and position and falls back to the current largest voter if the selected entry disappears. Small positive balances are no longer rounded to zero before packing.

Focused component regression tests cover default identity, bubble and selector changes, complete account URLs with the correct chain, independent split positions, nested delegation metadata, tiny balances, and stale/empty selection. Real-data browser checks on #1973 verified visible labels, pointer and Space-key selection, selector changes and matching full-address links. At 390×844, full addresses wrap without page overflow; 1440×1000 desktop labels remain inside the circles. Labels use shorter address forms on smaller circles rather than shrinking text.
