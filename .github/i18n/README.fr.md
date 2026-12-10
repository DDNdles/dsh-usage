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
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <strong>Français</strong> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#installation">02 Installation</a> &nbsp;&nbsp;
  <a href="#fonctionnalités--interface">03 Fonctions &amp; UI</a> &nbsp;&nbsp;
  <a href="#vitesse--tarification">04 Vitesse &amp; Prix</a> &nbsp;&nbsp;
  <a href="#structure">05 Structure</a>
</p>
</div>

**Panneau latéral local d'utilisation des tokens, de tarification LiteLLM en direct et de métriques TPS / TTFT pour DeepSeek Harness (DSH).** Dédié exclusivement aux journaux locaux DSH, il offre les fenêtres **Aujourd'hui / 7 jours / 30 jours / Total**, un **graphique de tendance en dégradé**, un **anneau de répartition par modèle**, une **synchronisation des tarifs à chaque ouverture** ainsi que **TPS / Decode TPS / TTFT (Moy., P50, P95)** dans le style natif DSH.

<p align="center">
  <img alt="Aperçu du panneau d'utilisation" src="../../docs/preview.svg" width="100%" />
</p>

> **Confidentialité et sources** : Lit localement `session[.vN].jsonl[.zstd]` et analyse les champs nécessaires au comptage des tokens, des horodatages et des modèles. Le contenu des sessions n'est pas enregistré dans le cache du plugin ni envoyé. L'analyse et les métriques s'inspirent de [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker) ; voir [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) et [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Couche | Composants | Rôle |
| --- | --- | --- |
| **Analyse rapide** | `src/core/zstd.ts` + `dsh-parser.ts` | Décodage Zstandard multi-trames natif Node 24, pré-filtrage O(1) avant `JSON.parse` et déduplication fork/seed |
| **Tarifs en direct** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Actualisation de LiteLLM `model_prices_and_context_window.json`, surcharges curatées et remise 50 % heures creuses DeepSeek |
| **Index incrémental** | `src/core/index-cache.ts` + `aggregator.ts` | Cache disque `session-index-v2.json` par signature de fichier, analyse parallèle (6 workers) et agrégation 4 périodes |
| **Barre latérale** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Page dédiée dans la barre latérale, graphiques SVG purs, carte de chaleur et sélecteur USD/CNY |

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

Dans le client Desktop, choisissez l'archive `.tgz` via **Paramètres → Plugins → Installer depuis un fichier**.

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Fonctionnalités & interface

- **4 périodes instantanées** : Aujourd'hui (horaire), 7 jours, 30 jours et Total pré-calculés dans un seul snapshot.
- **Graphiques interactifs** : Courbe/barres en dégradé (Tokens/Coût) et anneau par modèle synchronisé avec la légende et le tableau.
- **Télémétrie TPS & TTFT** : Mesures globales et par modèle de TPS, Decode TPS, TTFT (Moy/P50/P95) et taux de cache.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Vitesse & tarification

Rendu SWR dès la première image, préchauffage asynchrone au démarrage, suivi incrémental via `session/event` et recalcul tarifaire en mémoire sans relire le disque.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Structure

`src/core/` (Zstd, parser, tarifs, cache, agrégateur), `src/host/` (service Cordis, RPC), `src/client/` (UI latérale & graphiques SVG), `locale/` (8 langues), `docs/`, `tests/`.
