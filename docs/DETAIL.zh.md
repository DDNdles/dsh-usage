![DeepSeek Harness 侧边栏 Token 用量看板示意图](preview.zh.svg)

## 功能亮点

- **专为 DSH 打造的原生侧边栏页面**：直接挂载在 DeepSeek Harness 左侧导航栏，复用官方 `@deepseek-ai/dsh-client-ui-primitives` 与 `--dsw-alias-*` 主题令牌，浅色/深色主题自动无缝衔接；仅解析 `~/.dsh/sessions/` 下的元数据计数器，绝不读取对话正文。
- **四周期瞬时切换与双可视化图表**：顶部联动卡片总览 **今天 / 近 7 天 / 近 30 天 / 总计** 的 Token 用量与预估费用，零延迟切换；内置可交互**渐变 Token/费用趋势图**（支持渐变折线与渐变柱状切换）与**环形分模型占比图**（点击与下方模型明细表双向联动高亮）。
- **TokenTracker 同源解析与上游实时定价**：兼容 DSH v1–v4 多帧拼接 `.jsonl.zstd` 日志、分叉/子智能体去重与 DeepSeek 分时半价（北京时间周末与非高峰时段），每次打开后台无阻塞同步上游 LiteLLM `model_prices_and_context_window.json`，点击刷新立即拉取最新费率并重算。
- **TPS & TTFT 性能遥测与毫秒级缓存**：基于 `step/start` 与流式首字分片精准计算整体及分模型 **Avg TPS / Decode TPS** 与 **Avg / P50 / P95 TTFT**；结合持久化磁盘增量索引、后台预热、`session/event` 增量脏标记与客户端 SWR 缓存，实现点开即现的极速体验。
