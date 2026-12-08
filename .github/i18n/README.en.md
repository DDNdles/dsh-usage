<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-usage" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="../../package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="../../src/core/dsh-parser.ts"><img alt="TokenTracker Parity" src="https://img.shields.io/badge/usage-TokenTracker_parity-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src="../assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <a href="../../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#install--usage">02 Install &amp; Usage</a> &nbsp;&nbsp;
  <a href="#capabilities--ui">03 Capabilities &amp; UI</a> &nbsp;&nbsp;
  <a href="#performance--pricing">04 Speed &amp; Pricing</a> &nbsp;&nbsp;
  <a href="#repository-layout">05 Repository</a>
</p>
</div>

**Local-first DeepSeek Harness token usage, live upstream pricing, and TPS / TTFT analytics sidebar for DeepSeek Harness (DSH).** Dedicated exclusively to DSH local session logs (never mixing other coding agents), `dsh-usage` delivers **Today / 7 Days / 30 Days / All Time** views, a **gradient token usage chart**, an **interactive per-model donut ring**, **automatic upstream LiteLLM pricing refresh on every open and refresh**, and global + per-model **TPS / Decode TPS / Avg·P50·P95 TTFT** telemetry—styled natively with DSH primitives and paired with the `/usage` slash command.

<p align="center">
  <img alt="Token Usage Sidebar UI preview" src="../../docs/preview.svg" width="100%" />
</p>

> **Design scope & attribution**: Strictly local-first and privacy-preserving—reads only token counters and timing metadata from `session[.vN].jsonl[.zstd]`, never reading, storing, or uploading prompt text, assistant bodies, or tool payloads. Built exclusively with `@deepseek-ai/dsh-client-ui-primitives` and `--dsw-alias-*` tokens for native light & dark themes. DSH transcript parsing, multi-frame Zstandard decoding, fork/seed deduplication, TPS/TTFT metrics, and LiteLLM + curated override pricing are adapted from [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker); see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Layer | Core Components | Responsibility |
| --- | --- | --- |
| **Fast Session Parser** | `src/core/zstd.ts` + `dsh-parser.ts` | Native Node 24 `zlib.zstdDecompressSync` multi-frame Zstandard splitting (with bomb guards); O(1) line event pre-filter skipping bulky `tool/result` & `user/message` lines before `JSON.parse`; TokenTracker-parity disjoint token accounting, fork/seed dedup, and v1/v4 first-stream-token extraction |
| **Live Upstream Pricing** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Refreshes LiteLLM's `model_prices_and_context_window.json` on every open/refresh, layered with TokenTracker curated overrides, multi-tier normalized matching, bundled offline seed fallback, and DeepSeek off-peak / weekend 50% time-of-use discounts |
| **Incremental Index & Aggregation** | `src/core/index-cache.ts` + `aggregator.ts` | Persists 10-tuple compact event summaries keyed by `size:mtimeMs:ctimeMs` in `session-index-v1.json`; reparses only changed files with 6-way parallelism; single-pass cross-session origin dedup and 4-period (`day`/`week`/`month`/`total`) aggregation |
| **Native Sidebar & Command** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Mounts in `sidebar.panellist` (`order: 15`) and `main` slot with pure-SVG gradient area/bar chart, interactive donut chart, per-MTok `HoverCard` pricing breakdown, USD/CNY toggle, and `/usage` command |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Install & Usage

### Requirements

| Dependency | Requirement | Notes |
| --- | --- | --- |
| <img alt="DSH" src="../assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | Compatible with CLI, Web, and Desktop clients |
| Node.js | `>= 24.0.0` | Native `zlib.zstdDecompressSync` and ESM runtime |
| Network (optional) | `raw.githubusercontent.com` | Fetches live LiteLLM pricing; gracefully falls back to disk cache and bundled seed snapshot offline |

### Installation

Download `dsh-usage-0.1.2.tgz` from [Releases](https://github.com/DDNdles/dsh-usage/releases) or build from source:

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**Option 1: CLI / Web profile**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.2.tgz
node scripts/verify-profile.mjs --profile web
```

**Option 2: Desktop client**

Choose the `.tgz` in **Settings → Plugins → Install from file**, or install via the bundled CLI after closing Desktop:

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-usage-0.1.2.tgz"
node scripts/verify-profile.mjs --profile desktop
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Capabilities & UI

| Capability / Surface | Location | Details |
| --- | --- | --- |
| **4-Period Instant Switch** | Top period strip & segmented control | Pre-aggregates **Today** (24 hourly), **7 Days** (daily), **30 Days** (daily), and **All Time** (adaptive daily/weekly) in one snapshot—switching periods is instant with zero re-scans |
| **Gradient Usage Chart** | Left trend card | Pure-SVG monotone cubic Bezier gradient area & bar chart with **Tokens / Cost** switch, interactive hover crosshair, and top-model bucket breakdown |
| **Per-Model Donut Ring** | Right share card | Interactive ring chart displaying total or focused model share in the center, bidirectionally linked with the legend and per-model breakdown table |
| **TPS & TTFT Telemetry** | Telemetry cards & model table | Filters retried/interrupted steps identically to TokenTracker to report overall and per-model **Avg TPS**, **Decode TPS**, **Avg TTFT**, **P50 TTFT**, **P95 TTFT**, and cache hit rate |
| **Model Breakdown & Live Rates** | Sortable table at bottom | Lists input / cache-read / cache-write / output / reasoning tokens, requests, cache hit rate, TPS, TTFT, and cost; hover any model to inspect per-MTok rates and off-peak discount badges |
| **Native DSH Aesthetics** | Dedicated sidebar view (`max-width: 960px`) | Uses official `Button`, `SegmentedControl`, `Tag`, `Pill`, `HoverCard`, and `--dsw-alias-*` tokens for seamless light/dark mode integration |

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Performance & Pricing

`dsh-usage` combines four latency optimizations with non-blocking upstream re-pricing so every sidebar click feels instantaneous:

- **Frame-1 SWR Rendering**: The client caches the latest snapshot in memory + `localStorage`, rendering charts immediately on frame 1 while refreshing fresh stats in the background.
- **Startup Pre-Warm + Incremental Index + Live Dirty Tracking**: Host pre-warms `session-index-v1.json` 50 ms after activation (`< 1 ms` hot memory serve) and watches `session/event` with a 1.5 s debounce to re-parse only modified transcripts.
- **O(1) Pre-Filter + Parallel Zstd Decode**: Skips bulky non-usage lines before `JSON.parse` and decodes changed `.zstd` logs with 6-way concurrency, cutting cold scan latency dramatically.
- **Zero-I/O Live Re-Pricing**: Every sidebar open and manual refresh pulls the latest LiteLLM upstream catalog (`raw.githubusercontent.com` with automatic jsDelivr CDN mirror failover and offline cache/seed fallback), applies curated overrides and DeepSeek off-peak discounts, and re-prices in-memory summaries without touching session files again.

| Benchmark (174 `.zstd` sessions · 51.45 MB · 1.12B tokens) | Latency | Notes |
| --- | ---: | --- |
| **Cold full scan** (no cache) | `~1.50 s` | **32% faster** than TokenTracker baseline (`2.22 s`) with **0-token delta** & exact TPS/TTFT parity |
| **Warm disk-index reload** (174 cached / 0 parsed) | `~54 ms` | **41× faster** than full re-parse |
| **Hot sidebar re-open** (in-memory serve) | `0.02 ms` | Paired with frame-1 client SWR cache for instant paint |

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository Layout

```text
dsh-usage/
├── src/
│   ├── core/                     # Multi-frame Zstd, DSH parser, LiteLLM+curated pricing, incremental cache, 4-period aggregator & TPS/TTFT
│   │   └── data/                 # TokenTracker curated-overrides.json & bundled offline seed-snapshot.json
│   ├── host/                     # Cordis entry, UsageService warm-up & dirty tracking, Typert RPC (dshUsage), /usage command
│   └── client/                   # Native sidebar dashboard, pure-SVG gradient & donut charts, SWR cache & DSH styles
├── locale/                       # 8 DSH interface locales (zh / en / ja / de / es / fr / pt / ru)
├── docs/                         # DSH plugin detail docs & vector previews (DETAIL.zh.md / DETAIL.md / preview*.svg)
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 5 test suites (parser & dedup + pricing & off-peak + cache/aggregator + host RPC/cmd + packed tarball check)
```

<details>
<summary>Show dshUsage RPC endpoints & /usage slash command</summary>

| Name | Kind | Purpose |
| --- | --- | --- |
| `dshUsage/snapshot` | Typert RPC | Returns the full 4-period dashboard snapshot (`< 1 ms` when served from hot memory) |
| `dshUsage/refresh` | Typert RPC | Runs incremental session scan and upstream LiteLLM pricing refresh in parallel |
| `dshUsage/refreshPricing` | Typert RPC | Force-fetches latest upstream pricing and re-prices cached summaries in memory (zero disk I/O) |
| `dshUsage/status` | Typert RPC | Returns lightweight 4-period totals, pricing source health, and scan timing stats |
| `/usage [today\|week\|month\|total\|refresh]` | Slash command | Prints 4-period tokens, cost, TPS, TTFT, and top models directly in chat |

</details>
