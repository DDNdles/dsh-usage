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
  <a href="README.en.md">English</a> ·
  <strong>日本語</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#コアアーキテクチャ">01 アーキテクチャ</a> &nbsp;&nbsp;
  <a href="#インストールと使い方">02 インストール</a> &nbsp;&nbsp;
  <a href="#機能とインターフェース">03 機能と UI</a> &nbsp;&nbsp;
  <a href="#高速化と価格同期">04 高速化と価格</a> &nbsp;&nbsp;
  <a href="#リポジトリ構成">05 構成</a>
</p>
</div>

**DeepSeek Harness (DSH)** 専用の**ローカル優先トークン使用量・リアルタイム価格同期・TPS / TTFT 計測サイドバープラグイン**です。DSH のローカルセッションログのみを対象に、**今日 / 7日間 / 30日間 / 累計**の 4 期間表示、**グラデーション推移グラフ**、**モデル別ドーナツ構成比グラフ**、**画面を開くたびの上流 LiteLLM 価格表の自動更新**、および全体・モデル別の **TPS / Decode TPS / 平均・P50・P95 TTFT** をネイティブ UI スタイルで表示します。

<p align="center">
  <img alt="トークン使用量サイドバープレビュー" src="../../docs/preview.svg" width="100%" />
</p>

> **設計境界と帰属**：`session[.vN].jsonl[.zstd]` をローカルで読み取り、Token・タイムスタンプ・モデルの集計に必要なログ項目を解析します。会話本文はプラグインのキャッシュに保存せず、外部へ送信しません。解析と TPS/TTFT の指標は [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker) を参考にしています。詳細は [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) と [LICENSE](../../LICENSE) をご覧ください。

<img alt="01" src="../assets/route-01.svg" width="100%" />

## コアアーキテクチャ

| レイヤー | コンポーネント | 役割 |
| --- | --- | --- |
| **高速ログ解析** | `src/core/zstd.ts` + `dsh-parser.ts` | Node 24 ネイティブのマルチフレーム Zstandard デコードと `JSON.parse` 前の O(1) 行フィルタリング、フォーク／シード重複排除 |
| **リアルタイム価格同期** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | 開く・更新するたびに LiteLLM 上流価格表を取得し、精选オーバーライドと DeepSeek オフピーク 50% 割引を適用 |
| **増分キャッシュと集計** | `src/core/index-cache.ts` + `aggregator.ts` | `size:mtimeMs:ctimeMs` 署名に基づく増分ディスクインデックスと 6 並列パース、4 期間一括集計 |
| **ネイティブ UI** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | サイドバー専用ページ、純 SVG 推移・ドーナツ・ヒートマップグラフ、USD/CNY 切替 |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## インストールと使い方

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.9.tgz
```

Desktop クライアントでは **設定 → プラグイン → ファイルからインストール** で `.tgz` を選択してください。

<img alt="03" src="../assets/route-03.svg" width="100%" />

## 機能とインターフェース

- **4 期間ワンクリック切替**：今日（時間別）・7 日間・30 日間・累計を 1 スナップショットに事前集計し瞬時に切替。
- **グラデーション推移＆ドーナツグラフ**：面積/棒グラフ切替、トークン/費用切替、モデル凡例・一覧との双方向ハイライトに対応。
- **TPS & TTFT 計測**：全体およびモデル別の平均 TPS・Decode TPS・平均/P50/P95 TTFT・キャッシュヒット率を表示。

<img alt="04" src="../assets/route-04.svg" width="100%" />

## 高速化と価格同期

クライアント側の SWR 初期描画、起動 50ms 後の非同期プリウォーム、`session/event` 監視による増分更新、そしてディスク再読込なしのメモリ内リプライシングにより、瞬時の表示と最新価格の両立を実現しています。

<img alt="05" src="../assets/route-05.svg" width="100%" />

## リポジトリ構成

`src/core/`（Zstd・パーサー・価格エンジン・キャッシュ・集計）、`src/host/`（Cordis サービス・RPC）、`src/client/`（サイドバー UI・SVG チャート）、`locale/`（8 言語）、`docs/`、`tests/`。
