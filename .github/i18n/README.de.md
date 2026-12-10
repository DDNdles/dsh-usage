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
  <a href="README.ja.md">日本語</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architektur">01 Architektur</a> &nbsp;&nbsp;
  <a href="#installation">02 Installation</a> &nbsp;&nbsp;
  <a href="#funktionen--ui">03 Funktionen &amp; UI</a> &nbsp;&nbsp;
  <a href="#geschwindigkeit--preise">04 Tempo &amp; Preise</a> &nbsp;&nbsp;
  <a href="#repository-struktur">05 Struktur</a>
</p>
</div>

**Lokales Token-Nutzungs-, Live-Preis- und TPS/TTFT-Analyse-Plugin für die Seitenleiste von DeepSeek Harness (DSH).** Analysiert ausschließlich DSH-Sitzungsprotokolle und bietet **Heute / 7 Tage / 30 Tage / Gesamt**, ein **Verlaufsdiagramm mit Farbverlauf**, ein **interaktives Modell-Ringdiagramm**, **automatische LiteLLM-Preisaktualisierung bei jedem Öffnen** sowie **TPS / Decode TPS / Ø·P50·P95 TTFT** im nativen DSH-Design.

<p align="center">
  <img alt="Vorschau der Nutzungs-Seitenleiste" src="../../docs/preview.svg" width="100%" />
</p>

> **Datenschutz & Quellen**: Liest `session[.vN].jsonl[.zstd]` lokal und verarbeitet die erforderlichen Logfelder für Token, Zeitstempel und Modelle. Sitzungsinhalte werden weder im Plugin-Cache gespeichert noch hochgeladen. Analyse, Deduplizierung, TPS/TTFT und Preisquellen basieren auf [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker); Details siehe [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) und [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architektur

| Ebene | Komponenten | Aufgabe |
| --- | --- | --- |
| **Schneller Parser** | `src/core/zstd.ts` + `dsh-parser.ts` | Multi-Frame-Zstandard-Dekodierung (Node 24 nativ), O(1)-Zeilenfilter vor `JSON.parse`, Fork-/Seed-Deduplizierung |
| **Live-Preise** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Frischer Abruf von LiteLLM `model_prices_and_context_window.json`, kuratierte Overrides und 50 % DeepSeek-Off-Peak-Rabatt |
| **Inkrementeller Cache** | `src/core/index-cache.ts` + `aggregator.ts` | Persistenter Index (`session-index-v2.json`) per Dateisignatur, 6-fach paralleles Parsen, 4-Zeiträume-Aggregation |
| **Seitenleiste** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Natives DSH-Seitenleistenpanel, reine SVG-Diagramme, Aktivitäts-Heatmap und USD/CNY-Umschalter |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Installation

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.8.tgz
```

Im Desktop-Client wählen Sie die `.tgz`-Datei unter **Einstellungen → Plugins → Aus Datei installieren**.

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Funktionen & UI

- **4 Zeiträume ohne Wartezeit**: Heute (stündlich), 7 Tage, 30 Tage und Gesamt in einem einzigen Snapshot.
- **Verlaufs- & Ringdiagramm**: Umschaltbar zwischen Fläche/Balken sowie Tokens/Kosten mit bidirektionaler Modell-Hervorhebung.
- **TPS & TTFT**: Globale und modellbezogene Durchsatz- und Latenzmetriken (Avg, P50, P95) sowie Cache-Trefferquote.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Geschwindigkeit & Preise

Frame-1-SWR-Caching im Client, asynchrones Pre-Warming beim Start, inkrementelles Scannen über `session/event` und In-Memory-Neubewertung halten das Öffnen unter einer Millisekunde bei stets aktuellen LiteLLM-Preisen.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository-Struktur

`src/core/` (Zstd, Parser, Pricing, Cache, Aggregator), `src/host/` (Cordis-Dienst, RPC), `src/client/` (Seitenleisten-UI & SVG-Charts), `locale/` (8 Sprachen), `docs/`, `tests/`.
