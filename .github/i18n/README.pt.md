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
  <a href="README.fr.md">Français</a> ·
  <strong>Português</strong> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#arquitetura">01 Arquitetura</a> &nbsp;&nbsp;
  <a href="#instalação">02 Instalação</a> &nbsp;&nbsp;
  <a href="#recursos-e-interface">03 Recursos &amp; UI</a> &nbsp;&nbsp;
  <a href="#desempenho-e-preços">04 Velocidade &amp; Preços</a> &nbsp;&nbsp;
  <a href="#estrutura">05 Estrutura</a>
</p>
</div>

**Barra lateral local de uso de tokens, preços LiteLLM em tempo real e telemetria TPS / TTFT para DeepSeek Harness (DSH).** Dedicado exclusivamente aos logs locais do DSH, oferece **Hoje / 7 dias / 30 dias / Total**, **gráfico de uso com gradiente**, **gráfico de rosca por modelo**, **atualização automática dos preços LiteLLM a cada abertura** e **TPS / Decode TPS / TTFT (Média, P50, P95)** no estilo nativo do DSH.

<p align="center">
  <img alt="Prévia da barra lateral de uso" src="../../docs/preview.svg" width="100%" />
</p>

> **Privacidade e atribuição**: Lê `session[.vN].jsonl[.zstd]` localmente e analisa os campos necessários para contabilizar tokens, horários e modelos. O conteúdo das sessões não é gravado no cache do plugin nem enviado. A análise e as métricas são adaptadas de [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker); consulte [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) e [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Arquitetura

| Camada | Componentes | Responsabilidade |
| --- | --- | --- |
| **Parser rápido** | `src/core/zstd.ts` + `dsh-parser.ts` | Decodificação Zstandard multi-frame nativa do Node 24, pré-filtro O(1) antes de `JSON.parse` e deduplicação de fork/seed |
| **Preços ao vivo** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Busca LiteLLM `model_prices_and_context_window.json`, overrides curados e desconto 50 % DeepSeek fora de pico |
| **Índice incremental** | `src/core/index-cache.ts` + `aggregator.ts` | Cache em disco `session-index-v2.json` por assinatura de arquivo, parse paralelo (6x) e agregação de 4 períodos |
| **Barra lateral** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Página nativa na barra lateral, gráficos SVG puros, mapa de calor e alternância USD/CNY |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Instalação

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.8.tgz
```

No cliente Desktop, escolha o `.tgz` em **Configurações → Plugins → Instalar de arquivo**.

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Recursos e interface

- **4 períodos instantâneos**: Hoje (horário), 7 dias, 30 dias e Total em um único snapshot.
- **Gráficos interativos**: Tendência em área/barras com gradiente (Tokens/Custo) e anel por modelo sincronizado com a tabela.
- **TPS e TTFT**: Estatísticas globais e por modelo de TPS, Decode TPS, TTFT (Média/P50/P95) e taxa de cache.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Desempenho e preços

Renderização SWR no primeiro frame, pré-aquecimento assíncrono na inicialização, indexação incremental via `session/event` e recálculo de preços em memória sem reler o disco.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Estrutura

`src/core/` (Zstd, parser, preços, cache, agregador), `src/host/` (serviço Cordis, RPC), `src/client/` (UI lateral e gráficos SVG), `locale/` (8 idiomas), `docs/`, `tests/`.
