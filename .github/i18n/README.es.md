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
  <strong>Español</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#arquitectura">01 Arquitectura</a> &nbsp;&nbsp;
  <a href="#instalación">02 Instalación</a> &nbsp;&nbsp;
  <a href="#funciones-e-interfaz">03 Funciones y UI</a> &nbsp;&nbsp;
  <a href="#velocidad-y-precios">04 Velocidad y Precios</a> &nbsp;&nbsp;
  <a href="#estructura">05 Estructura</a>
</p>
</div>

**Panel lateral local de uso de tokens, precios LiteLLM en vivo y métricas TPS / TTFT para DeepSeek Harness (DSH).** Analiza únicamente los registros de sesión locales de DSH con ventanas de **Hoy / 7 días / 30 días / Total**, **gráfico de tendencia con degradado**, **gráfico circular por modelo**, **actualización automática de precios en cada apertura** y **TPS / Decode TPS / TTFT (Media, P50, P95)** con estilo nativo DSH.

<p align="center">
  <img alt="Vista previa del panel lateral de uso" src="../../docs/preview.svg" width="100%" />
</p>

> **Privacidad y atribución**: Lee `session[.vN].jsonl[.zstd]` localmente y analiza los campos necesarios para contabilizar tokens, marcas de tiempo y modelos. El contenido de las sesiones no se guarda en la caché del plugin ni se sube. El análisis, la deduplicación y las métricas siguen [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker); consulta [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) y [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Arquitectura

| Capa | Componentes | Responsabilidad |
| --- | --- | --- |
| **Parser rápido** | `src/core/zstd.ts` + `dsh-parser.ts` | Decodificación Zstandard multiframe nativa de Node 24, prefiltro O(1) antes de `JSON.parse` y deduplicación de forks/seeds |
| **Precios en vivo** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Sincronización de LiteLLM `model_prices_and_context_window.json`, overrides curados y descuento 50 % DeepSeek off-peak |
| **Índice incremental** | `src/core/index-cache.ts` + `aggregator.ts` | Caché persistente `session-index-v2.json` por firma de archivo, parseo paralelo (6 hilos) y agregación en 4 periodos |
| **Barra lateral** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Página nativa en la barra lateral, gráficos SVG puros, mapa de calor y selector USD/CNY |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Instalación

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.8.tgz
```

En el cliente Desktop, selecciona el archivo `.tgz` en **Configuración → Plugins → Instalar desde archivo**.

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Funciones e interfaz

- **4 periodos instantáneos**: Hoy (por hora), 7 días, 30 días y Total precalculados en una sola instantánea.
- **Gráficos interactivos**: Tendencia en área/barras con degradado (Tokens/Costo) y anillo de distribución vinculado a la tabla de modelos.
- **Telemetría TPS y TTFT**: Métricas globales y por modelo de TPS, Decode TPS, TTFT (Media/P50/P95) y tasa de acierto de caché.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Velocidad y precios

Caché SWR en el primer fotograma, precarga asíncrona al iniciar, rastreo incremental mediante `session/event` y recálculo de precios en memoria sin releer archivos de disco.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Estructura

`src/core/` (Zstd, parser, precios, caché, agregador), `src/host/` (servicio Cordis, RPC), `src/client/` (interfaz lateral y gráficos SVG), `locale/` (8 idiomas), `docs/`, `tests/`.
