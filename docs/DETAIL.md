![DeepSeek Harness Sidebar Token Usage Dashboard Preview](preview.svg)

## Highlights

- **Native DSH-Only Sidebar Page**: Mounted directly in DeepSeek Harness's left navigation rail using official `@deepseek-ai/dsh-client-ui-primitives` and `--dsw-alias-*` theme tokens for seamless light/dark adaptation. Reads only `~/.dsh/sessions/` metadata counters and never reads prompt text.
- **4-Period Instant Switching & Dual Charts**: Interactive overview strip for **Today / 7 Days / 30 Days / All Time** switching in 0ms; features an interactive **gradient area/bar usage chart** (Tokens & Cost) and a **per-model donut share ring** bidirectionally synced with the breakdown table.
- **TokenTracker-Parity Parsing & Live Upstream Pricing**: Handles DSH v1–v4 multi-frame `.jsonl.zstd` logs, fork/subagent deduplication, and DeepSeek time-of-use off-peak 50% discounts. Non-blocking upstream LiteLLM `model_prices_and_context_window.json` refresh on every open and explicit refresh.
- **TPS / TTFT Telemetry & Sub-Millisecond Warm Opens**: Extracts overall and per-model **Avg TPS / Decode TPS** and **Avg / P50 / P95 TTFT** from DSH step and stream chunk timestamps; persistent incremental disk index + host pre-warm + client SWR cache make every open instantaneous.
