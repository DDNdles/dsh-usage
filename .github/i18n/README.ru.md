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
  <a href="README.pt.md">Português</a> ·
  <strong>Русский</strong>
</p>
<p>
  <a href="#архитектура">01 Архитектура</a> &nbsp;&nbsp;
  <a href="#установка">02 Установка</a> &nbsp;&nbsp;
  <a href="#возможности-и-интерфейс">03 Возможности и UI</a> &nbsp;&nbsp;
  <a href="#скорость-и-цены">04 Скорость и цены</a> &nbsp;&nbsp;
  <a href="#структура">05 Структура</a>
</p>
</div>

**Локальная боковая панель учёта токенов, актуальных цен LiteLLM и метрик TPS / TTFT для DeepSeek Harness (DSH).** Анализирует только локальные журналы DSH и предоставляет периоды **Сегодня / 7 дней / 30 дней / Всего**, **градиентный график расхода токенов**, **кольцевую диаграмму долей моделей**, **автообновление прайс-листа LiteLLM при каждом открытии** и **TPS / Decode TPS / Средний·P50·P95 TTFT** в нативном стиле DSH.

<p align="center">
  <img alt="Предпросмотр боковой панели использования" src="../../docs/preview.svg" width="100%" />
</p>

> **Приватность и благодарности**: Локально читает `session[.vN].jsonl[.zstd]` и разбирает поля, необходимые для учёта токенов, времени и моделей. Содержимое диалогов не записывается в кэш плагина и не отправляется наружу. Анализ и метрики основаны на [`xiufengsun/TokenTracker`](https://github.com/xiufengsun/TokenTracker); подробности см. в [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) и [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Архитектура

| Уровень | Компоненты | Назначение |
| --- | --- | --- |
| **Быстрый парсер** | `src/core/zstd.ts` + `dsh-parser.ts` | Нативное декодирование многофреймового Zstandard в Node 24, предфильтр O(1) до `JSON.parse`, дедупликация форков и сидов |
| **Живые цены** | `src/core/pricing-engine.ts` + `pricing-matcher.ts` | Загрузка LiteLLM `model_prices_and_context_window.json`, кураторские переопределения и скидка 50 % DeepSeek вне пиковых часов |
| **Инкрементальный индекс** | `src/core/index-cache.ts` + `aggregator.ts` | Дисковый кэш `session-index-v2.json` по подписи файла, параллельный парсинг (6 потоков) и агрегация по 4 периодам |
| **Боковая панель** | `src/client/UsagePage.tsx` + `charts.tsx` + `src/host/rpc.ts` | Отдельная страница в боковой панели, SVG-графики, тепловая карта и переключатель USD/CNY |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Установка

```bash
git clone https://github.com/DDNdles/dsh-usage.git
cd dsh-usage
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-usage-0.1.8.tgz
```

В Desktop-клиенте выберите `.tgz` в разделе **Настройки → Плагины → Установить из файла**.

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Возможности и интерфейс

- **Мгновенное переключение 4 периодов**: Сегодня (по часам), 7 дней, 30 дней и Всего в одном снимке.
- **Интерактивные графики**: Градиентная область/столбцы (Токены/Стоимость) и кольцевая диаграмма с двусторонней подсветкой таблицы.
- **Телеметрия TPS и TTFT**: Общие и помодельные значения TPS, Decode TPS, TTFT (Сред./P50/P95) и попаданий в кэш.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Скорость и цены

SWR-отрисовка на первом кадре, фоновый прогрев при запуске, инкрементальное обновление по `session/event` и пересчёт цен в памяти без повторного чтения диска.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Структура

`src/core/` (Zstd, парсер, цены, кэш, агрегатор), `src/host/` (Cordis-сервис, RPC), `src/client/` (UI и SVG-графики), `locale/` (8 языков), `docs/`, `tests/`.
