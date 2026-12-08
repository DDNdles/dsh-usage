<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-usage" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="src/core/dsh-parser.ts"><img alt="TokenTracker Parity" src="https://img.shields.io/badge/usage-TokenTracker_parity-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src=".github/assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <strong>简体中文</strong> ·
  <a href=".github/i18n/README.en.md">English</a> ·
  <a href=".github/i18n/README.ja.md">日本語</a> ·
  <a href=".github/i18n/README.de.md">Deutsch</a> ·
  <a href=".github/i18n/README.es.md">Español</a> ·
  <a href=".github/i18n/README.fr.md">Français</a> ·
  <a href=".github/i18n/README.pt.md">Português</a> ·
  <a href=".github/i18n/README.ru.md">Русский</a>
</p>
<p>
  <a href="#核心架构">01 核心架构</a> &nbsp;&nbsp;
  <a href="#安装与使用">02 安装与使用</a> &nbsp;&nbsp;
  <a href="#能力与界面">03 能力与界面</a> &nbsp;&nbsp;
  <a href="#性能优化与定价">04 性能优化与定价</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**本地优先 Token 用量、实时上游定价与 TPS / TTFT 性能分析侧边栏插件**。专为 DSH 打造，仅统计 DSH 本地会话日志（不混入其他编码工具数据），提供**今天 / 一周 / 一月 / 总计**四周期切换、**折线/柱状 Token 用量趋势图**、**环形分模型占比图**（配彩色 DeepSeek 鲸鱼模型图标）、**年度每日活跃热力图**、**每次打开与刷新自动同步上游 LiteLLM 价格表**，以及支持点击查看多口径趋势与明细弹窗的 **TPS / TTFT** 性能遥测，并原生融入 DSH 侧边栏与 `/usage` 命令交互。

<p align="center">
  <img alt="Token 用量侧边栏界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **设计边界与致谢**：插件坚持严格本地优先与隐私边界——只读取 `session[.vN].jsonl[.zstd]` 的 Token 计数与时间戳元数据，绝不读取、存储或上传任何 Prompt 正文、助手回复或工具参数；UI 全部采用 `@deepseek-ai/dsh-client-ui-primitives` 与 `--dsw-alias-*` 原生主题变量，自动适配浅色与深色模式。核心 DSH 会话日志解析、多帧 Zstandard 解压、分叉/种子去重、TPS/TTFT 统计口径与 LiteLLM + 精选覆写定价体系参照 [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker) 适配，完整归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [LICENSE](LICENSE)。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 核心架构

| 层级 | 核心组件 | 职责说明 |
| --- | --- | --- |
| **高速会话解析** | `src/core/zstd.ts` + `dsh-parser.ts` | 原生 Node 24 `zlib.zstdDecompressSync` 多帧 Zstandard 分帧解压（含解压炸弹上限保护）；`JSON.parse` 前 O(1) 行事件预过滤直接跳过 `tool/result`、`user/message` 等大体量事件；完整对齐 TokenTracker 独立 Token 字段提取、分叉/种子去重与 v1/v4 流首字时间提取 |
| **实时上游定价** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | 每次打开与手动刷新自动拉取上游 LiteLLM `model_prices_and_context_window.json`，结合 TokenTracker 精选价格覆写、多级规范化模型匹配、离线种子回退与 DeepSeek 闲时/周末 5 折分时计费 |
| **增量磁盘索引与聚合** | `src/core/index-cache.ts` + `aggregator.ts` | 按 `size:mtimeMs:ctimeMs` 文件签名缓存每个会话的 10 元组事件摘要至 `session-index-v1.json`，并行 6 并发仅重解析变更文件；单遍完成跨会话来源去重与今天 / 7 天 / 30 天 / 总计四周期聚合 |
| **原生侧边栏与命令** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | 挂载至 `sidebar.panellist`（`order: 15`）与主视图 `main` 插槽，提供纯 SVG 折线/柱状趋势图、可交互环形占比图、53 周活跃热力图、彩色 DeepSeek 鲸鱼模型图标、可点击多口径 TPS/TTFT 详情弹窗、悬停定价详情卡片、USD/CNY 切换与 `/usage` 快捷命令 |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 安装与使用

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 CLI、Web 与 Desktop 客户端 |
| Node.js | `>= 24.0.0` | 原生 `zlib.zstdDecompressSync` 与 ESM 运行时 |
| 网络连接（可选） | `raw.githubusercontent.com` | 用于实时拉取 LiteLLM 上游价目表；离线自动无缝回退本地缓存与内置种子快照 |

### 安装插件

可直接从 [Releases](https://github.com/DDNdles/dsh-usage/releases) 下载最新 `dsh-usage-0.1.4.tgz`，或从源码自行构建打包：

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.4.tgz
node scripts/verify-profile.mjs --profile web
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中选择 `.tgz` 包，或在客户端退出后使用内置 CLI 安装并重启：

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-usage-0.1.4.tgz"
node scripts/verify-profile.mjs --profile desktop
```

安装重启后即刻自动生效：
1. 点击左侧边栏中的 **用量（Usage）** 图标即可秒开 DSH 专属用量面板，顶部可一键切换 **今天 / 一周 / 一月 / 总计** 及 **USD / CNY** 货币显示。
2. 在任意对话中输入 `/usage`、`/usage today`、`/usage week`、`/usage month`、`/usage total` 或 `/usage refresh` 随时查看当前用量、TPS 与 TTFT 摘要。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 能力与界面

| 界面 / 能力 | 位置 | 特性说明 |
| --- | --- | --- |
| **四周期即时切换** | 顶部周期卡片条 & 分段控件 | 同时计算并展示 **今天**（24 小时粒度）、**一周**（7 日）、**一月**（30 日）、**总计**（自适应按日/按周）四个窗口，切换零等待、不重扫磁盘 |
| **折线 / 柱状用量趋势图** | 左侧主趋势卡片 | 纯 SVG 单调三次贝塞尔面积曲线 + 柱状图自由切换，支持 **Tokens / 费用** 双维度视图与悬停十字准星、分模型明细浮层 |
| **环形分模型占比图** | 右侧分布卡片 | 多段交互式环形图，中央动态展示总量或高亮模型占比，配合彩色 DeepSeek 鲸鱼图标图例与下方分模型明细表双向联动高亮 |
| **年度活跃热力图** | 中部全宽卡片 | 53 周按日活跃度矩阵，自适应浅色/深色主题与四分位色阶，展示活跃天数、连续天数、最长记录与峰值日期，悬停查看当日 Token 与费用 |
| **可展开 TPS / TTFT 遥测** | 指标卡片 & 原生 `Modal` 弹窗 | 首页保持极简展示主指标；点击卡片打开详情弹窗，查看按时段变化趋势、多口径对比（端到端加权 / 纯解码 / 请求均值 / P50 / P90 / P95 / 极值区间）与分模型性能表 |
| **分模型明细与实时单价** | 底部可排序明细表 | 按模型展示 Token 构成（输入 / 缓存读取 / 输出 / 推理）、请求数、缓存命中率、TPS、TTFT 与估算费用；悬停模型名查看每百万 Token 实时单价与闲时说明 |
| **严格 DSH 原生风格** | 侧边栏独立页（`max-width: 960px`） | 完整复用官方 `Button`、`SegmentedControl`、`Modal`、`HoverCard`、`Tooltip` 与 `--dsw-alias-*` 令牌，浅色/深色主题无缝融合 |

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 性能优化与定价

为兼顾**每次点开秒开**、**大日志量高速统计**与**价格始终最新**，`dsh-usage` 采用四层加速与独立重定价架构：

- **首帧零等待渲染（SWR 双层快照）**：客户端将上一次快照缓存在内存与 `localStorage`，每次点击侧边栏首帧即可立即渲染完整图表与数据，同时在后台无感同步最新快照。
- **启动预热 + 增量文件索引 + 实时脏跟踪**：宿主插件启动 50ms 后异步预热 `session-index-v1.json`，热内存命中 `< 1ms`；监听 `session/event` 并在 1.5s 防抖后仅增量重解析变动会话文件，不再重复解压未修改的 `.zstd` 归档。
- **O(1) 预过滤 + 并行分帧解码**：读取 `.jsonl` / `.jsonl.zstd` 时在 `JSON.parse` 之前直接跳过 `tool/result`、`user/message`、非结束 `assistant/chunk` 等冗余行，结合 6 并发工作池，冷启动解析百余个压缩会话仍可在秒级内完成。
- **上游价目表无感热刷新**：每次打开面板或点击刷新按钮都会强制拉取最新 LiteLLM 上游价目表（主源 `raw.githubusercontent.com`，超时自动切换 jsDelivr CDN 镜像，离线无缝回退本地缓存与种子快照），叠加 TokenTracker 精选模型覆写与 DeepSeek 北京时间闲时/周末 5 折规则，随后仅在内存中对已索引摘要执行重定价，完全不阻塞图表展示，也不触发二次磁盘解压。

| 实测场景（174 个 `.zstd` 会话 · 51.45 MB · 11.2 亿 Token） | 耗时 | 说明 |
| --- | ---: | --- |
| **冷启动全量解析**（零缓存） | `~1.50 s` | 较 TokenTracker 基准（`2.22 s`）提速 **32%**，Token 总计与 TPS/TTFT 口径 **0 误差** |
| **进程重启暖索引加载**（174 命中 / 0 重解析） | `~54 ms` | 较全量重解析提速 **41×** |
| **侧边栏再次点开**（热内存命中） | `0.02 ms` | 配合前端 SWR 首帧缓存，点开瞬间即刻呈现 |

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-usage/
├── src/
│   ├── core/                     # 纯领域引擎：多帧 Zstd 解码、DSH 日志解析、LiteLLM+精选定价、增量磁盘索引、四周期聚合与 TPS/TTFT
│   │   └── data/                 # TokenTracker curated-overrides.json 与离线 seed-snapshot.json
│   ├── host/                     # Cordis 插件入口、UsageService 预热与增量脏跟踪、Typert RPC（dshUsage）与 /usage 命令
│   └── client/                   # DSH 侧边栏主页面、纯 SVG 渐变趋势图与环形占比图、SWR 缓存与原生主题样式
├── locale/                       # 8 门 DSH 界面语言包（zh / en / ja / de / es / fr / pt / ru）
├── docs/                         # DSH 插件详情页文档与矢量预览图（DETAIL.zh.md / DETAIL.md / preview*.svg）
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 5 个测试套件（多帧 Zstd 与去重 + 定价与闲时折扣 + 缓存聚合 + Host RPC/命令 + 打包激活校验）
```

<details>
<summary>展开查看 dshUsage RPC 接口与 /usage 命令一览</summary>

| 名称 | 类型 | 作用 |
| --- | --- | --- |
| `dshUsage/snapshot` | Typert RPC | 返回包含今天 / 一周 / 一月 / 总计四周期的完整仪表盘快照；热内存命中 `< 1ms` |
| `dshUsage/refresh` | Typert RPC | 并行触发增量磁盘扫描与上游 LiteLLM 价目表拉取，返回最新快照 |
| `dshUsage/refreshPricing` | Typert RPC | 强制拉取最新上游价目表并在内存中零 I/O 重算全量费用 |
| `dshUsage/status` | Typert RPC | 返回轻量级四周期总览、定价健康状态与扫描耗时统计 |
| `/usage [today\|week\|month\|total\|refresh]` | 斜杠命令 | 在任意对话中即时输出四周期 Token、估算费用、TPS、TTFT 与 Top 模型排行 |

</details>
