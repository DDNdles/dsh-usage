# Third-Party Notices

The DeepSeek Harness local session log parser (`session[.vN].jsonl[.zstd]`, multi-frame Zstandard
inspection, disjoint token accounting, fork/seed deduplication, and step/stream TPS & TTFT timing
extraction) and the multi-tier model pricing engine (curated overrides, bundled seed snapshot,
DeepSeek time-of-use peak/off-peak discounting, and upstream LiteLLM pricing catalog resolution)
in `dsh-usage` are adapted from [xiufengsun/TokenTracker](https://github.com/xiufengsun/TokenTracker)
(licensed under the MIT License).

Upstream live model pricing data is fetched on demand from the
[BerriAI/litellm](https://github.com/BerriAI/litellm) public `model_prices_and_context_window.json`
catalog (MIT License).

Dependencies retain their respective licenses. React and `@deepseek-ai/dsh-client-ui-primitives`
are supplied by the DeepSeek Harness client at runtime; this plugin does not distribute duplicate
frontend runtimes.
