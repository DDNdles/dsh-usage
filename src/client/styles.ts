/**
 * Native DeepSeek Harness sidebar page stylesheet.
 * Strictly aligned with official DSH Plugins & Schedules pages (`max-width: 960px`,
 * `--dsw-alias-*` surfaces, labels, borders, and `--dsw-radius-*` geometry) so light
 * and dark themes adapt seamlessly.
 */
export const USAGE_CSS = `
.du-page {
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.55;
  overflow: hidden;
  box-sizing: border-box;
}

.du-page *,
.du-page *::before,
.du-page *::after {
  box-sizing: border-box;
}

.du-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  --dsh-scrollbar-width: 9px;
  --dsh-scrollbar-thumb-border: 2px;
}

.du-content {
  max-width: 960px;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 48px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

@media (max-width: 767px) {
  .du-content {
    padding-inline: 18px;
  }
}

.du-num {
  font-variant-numeric: tabular-nums;
}

.du-strong {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

/* Header */
.du-head {
  padding-top: 28px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 20px;
}

[data-platform='darwin'] .du-head {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}

.du-head-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.du-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.du-title {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  color: var(--dsw-alias-label-primary);
}

.du-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.du-seg-compact [role='tab'] {
  height: 26px;
  padding: 0 10px;
  font-size: 12px;
  line-height: 18px;
}

.du-refresh-btn {
  height: 30px;
  font-size: 12.5px;
}

.du-spin-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.du-spin-wrap.is-spinning {
  animation: du-spin 0.9s linear infinite;
}

@keyframes du-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .du-spin-wrap.is-spinning {
    animation: none;
  }
}

.du-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md, 10px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12.5px;
  line-height: 18px;
}

/* 4-period interactive overview strip */
.du-period-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 780px) {
  .du-period-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.du-period-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l3));
  border-radius: var(--dsw-radius-xl, 16px);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1));
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  overflow: hidden;
}

@media (hover: hover) {
  .du-period-card:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.du-period-card.is-active {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #3A7BE0) 48%, var(--dsw-alias-border-l2));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #3A7BE0) 5%, var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1)));
}

.du-period-card:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #3A7BE0);
  outline-offset: 2px;
}

.du-period-top {
  width: 100%;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.du-period-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.du-period-card.is-active .du-period-name {
  color: var(--dsw-alias-brand-primary, #3A7BE0);
}

.du-period-cost {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.du-period-tokens {
  font-size: 24px;
  font-weight: 600;
  line-height: 30px;
  letter-spacing: -0.02em;
  color: var(--dsw-alias-label-primary);
}

.du-period-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

/* Shared native DSH surface card */
.du-card {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l3));
  border-radius: var(--dsw-radius-xl, 16px);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1));
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.du-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.du-card-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}

.du-card-desc {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

.du-card-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

/* Charts grid */
.du-charts-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
  gap: 14px;
}

@media (max-width: 860px) {
  .du-charts-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .du-trend-wrap {
    flex: none;
    height: 248px;
  }
}

.du-chart-empty {
  flex: 1;
  min-height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--dsw-alias-label-tertiary);
}

/* Gradient Trend Chart */
.du-trend-wrap {
  position: relative;
  width: 100%;
  flex: 1;
  min-height: 248px;
}

.du-trend-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  overflow: visible;
}

.du-grid-line {
  stroke: var(--dsw-alias-border-l2);
  stroke-width: 0.7;
  stroke-dasharray: 3 3;
}

.du-grid-baseline {
  stroke: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  stroke-width: 0.9;
}

.du-axis-label {
  fill: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.du-point-dot {
  transition: r 120ms ease;
}

.du-chart-tooltip {
  position: absolute;
  top: 8px;
  z-index: 20;
  min-width: 196px;
  max-width: 248px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-base));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  line-height: 17px;
}

.du-chart-tooltip.is-right {
  transform: translateX(12px);
}

.du-chart-tooltip.is-left {
  transform: translateX(calc(-100% - 12px));
}

.du-tip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.du-tip-title {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.du-tip-reqs {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.du-tip-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  padding-bottom: 5px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.du-tip-cost {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-brand-primary, #3A7BE0);
}

.du-tip-grid {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 10px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}

.du-tip-models {
  padding-top: 5px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.du-tip-model-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.du-tip-model-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Donut Per-Model Share Chart */
.du-donut-layout {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex: 1;
}

.du-donut-stage {
  position: relative;
  width: 168px;
  height: 168px;
  flex: none;
}

.du-donut-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.du-donut-arc {
  cursor: pointer;
  transition: opacity 150ms ease, stroke-width 150ms ease;
}

.du-donut-center {
  position: absolute;
  inset: 34px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  pointer-events: none;
  gap: 2px;
  overflow: hidden;
}

.du-donut-center-label {
  max-width: 76px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  line-height: 14px;
  color: var(--dsw-alias-label-tertiary);
}

.du-donut-center-value {
  max-width: 92px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 17px;
  font-weight: 600;
  line-height: 21px;
  color: var(--dsw-alias-label-primary);
}

.du-donut-center-sub {
  max-width: 76px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  line-height: 14px;
  color: var(--dsw-alias-label-secondary);
}

.du-donut-legend {
  width: 100%;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.du-legend-row {
  width: 100%;
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 17px;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, opacity 140ms ease;
}

@media (hover: hover) {
  .du-legend-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.du-legend-row.is-selected {
  background: var(--dsw-alias-interactive-bg-hover);
}

.du-legend-row.is-dimmed {
  opacity: 0.45;
}

.du-whale-icon {
  display: block;
  flex: none;
}

.du-legend-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.du-legend-pct {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}

.du-legend-val {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

/* Activity Heatmap */
.du-heatmap-card {
  gap: 10px;
  overflow: visible;
}

.du-heatmap-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: visible;
}

.du-heatmap-stage {
  position: relative;
  width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 2px;
}

.du-heatmap-svg {
  width: 100%;
  min-width: 640px;
  height: auto;
  display: block;
}

.du-heatmap-label {
  fill: var(--dsw-alias-label-tertiary);
  font-size: 9.5px;
  user-select: none;
}

.du-heatmap-cell {
  cursor: pointer;
  transition: opacity 110ms ease, stroke 110ms ease;
  stroke: transparent;
  stroke-width: 1.2;
}

.du-heatmap-cell.is-hovered {
  stroke: var(--dsw-alias-label-primary);
}

.du-hm-l0 {
  fill: var(--dsw-alias-bg-module-platform, rgba(128, 128, 128, 0.12));
  background: var(--dsw-alias-bg-module-platform, rgba(128, 128, 128, 0.12));
}

.du-hm-l1 {
  fill: color-mix(in srgb, #3A7BE0 26%, var(--dsw-alias-bg-layer-1, #ffffff));
  background: color-mix(in srgb, #3A7BE0 26%, var(--dsw-alias-bg-layer-1, #ffffff));
}

.du-hm-l2 {
  fill: color-mix(in srgb, #3A7BE0 50%, var(--dsw-alias-bg-layer-1, #ffffff));
  background: color-mix(in srgb, #3A7BE0 50%, var(--dsw-alias-bg-layer-1, #ffffff));
}

.du-hm-l3 {
  fill: color-mix(in srgb, #3A7BE0 75%, var(--dsw-alias-bg-layer-1, #ffffff));
  background: color-mix(in srgb, #3A7BE0 75%, var(--dsw-alias-bg-layer-1, #ffffff));
}

.du-hm-l4 {
  fill: #3A7BE0;
  background: #3A7BE0;
}

.du-heatmap-tooltip {
  position: absolute;
  z-index: 30;
  min-width: 184px;
  padding: 9px 11px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-base));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  line-height: 17px;
}

.du-heatmap-tooltip.is-right.is-below {
  transform: translate(10px, 0);
}

.du-heatmap-tooltip.is-left.is-below {
  transform: translate(calc(-100% - 10px), 0);
}

.du-heatmap-tooltip.is-right.is-above {
  transform: translate(10px, -100%);
}

.du-heatmap-tooltip.is-left.is-above {
  transform: translate(calc(-100% - 10px), -100%);
}

.du-hm-tip-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.du-hm-tip-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}

.du-hm-tip-sub,
.du-hm-tip-empty {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.du-heatmap-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}

.du-heatmap-legend {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
}

.du-hm-swatch {
  width: 10px;
  height: 10px;
  border-radius: 2.5px;
  display: inline-block;
}

/* Telemetry Strip (TPS & TTFT) */
.du-telemetry-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 680px) {
  .du-telemetry-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.du-metric-card {
  padding: 15px 18px;
  gap: 8px;
}

.du-metric-btn {
  width: 100%;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

@media (hover: hover) {
  .du-metric-btn:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    border-color: var(--dsw-alias-border-l2);
  }
  .du-metric-btn:hover .du-metric-chevron {
    color: var(--dsw-alias-label-primary);
    transform: translateX(2px);
  }
}

.du-metric-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #3A7BE0);
  outline-offset: 2px;
}

.du-metric-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.du-metric-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.du-metric-icons {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.du-metric-icon,
.du-metric-chevron {
  color: var(--dsw-alias-label-tertiary);
  transition: color 140ms ease, transform 140ms ease;
}

.du-metric-value {
  font-size: 22px;
  font-weight: 600;
  line-height: 28px;
  letter-spacing: -0.02em;
  color: var(--dsw-alias-label-primary);
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.du-metric-unit {
  font-size: 12.5px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}

/* Performance Detail Modal */
.du-perf-modal {
  width: min(720px, calc(100vw - 32px));
  max-width: 720px;
}

.du-perf-modal-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 4px;
}

.du-perf-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 640px) {
  .du-perf-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.du-perf-kpi {
  padding: 11px 13px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base));
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.du-perf-kpi-label {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.du-perf-kpi-val {
  font-size: 17px;
  font-weight: 600;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.du-perf-kpi-unit {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
  margin-left: 3px;
}

.du-perf-kpi-hint {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary);
}

.du-perf-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.du-perf-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.du-perf-section-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.du-perf-chart-wrap {
  position: relative;
  width: 100%;
  height: 196px;
}

.du-perf-empty {
  min-height: 150px;
}

.du-perf-table-scroll {
  overflow-x: auto;
  max-height: 220px;
  overflow-y: auto;
  margin: 0 -8px;
  padding: 0 2px;
}

.du-perf-table {
  font-size: 12px;
}

.du-perf-row td {
  padding: 8px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  vertical-align: middle;
}

.du-perf-row td:first-child {
  padding-left: 10px;
}

.du-perf-row td:last-child {
  padding-right: 10px;
}

.du-perf-row:last-child td {
  border-bottom-color: transparent;
}

/* Per-model breakdown table */
.du-table-card {
  padding-bottom: 12px;
}

.du-table-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.du-table-scroll {
  overflow-x: auto;
  margin: 0 -10px;
  padding: 0;
}

.du-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 12.5px;
}

.du-table thead th {
  padding: 8px 8px 10px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
  text-align: right;
  white-space: nowrap;
}

.du-table thead th.du-col-model {
  text-align: left;
  padding-left: 10px;
}

.du-table thead th:last-child {
  padding-right: 10px;
}

.du-sort-btn {
  border: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  font: inherit;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
}

.du-sort-btn:hover,
.du-sort-btn.is-active {
  color: var(--dsw-alias-label-primary);
}

.du-sort-arrow {
  font-size: 11px;
  color: var(--dsw-alias-brand-primary, #3A7BE0);
}

.du-row {
  cursor: pointer;
  transition: opacity 140ms ease;
}

.du-row td {
  padding: 11px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  vertical-align: middle;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.du-row td:first-child {
  padding-left: 10px;
  border-top-left-radius: var(--dsw-radius-md, 10px);
  border-bottom-left-radius: var(--dsw-radius-md, 10px);
}

.du-row td:last-child {
  padding-right: 10px;
  border-top-right-radius: var(--dsw-radius-md, 10px);
  border-bottom-right-radius: var(--dsw-radius-md, 10px);
}

.du-row:last-child td {
  border-bottom-color: transparent;
}

@media (hover: hover) {
  .du-row:hover td {
    background: var(--dsw-alias-interactive-bg-hover);
    border-bottom-color: transparent;
  }
  .du-row:has(+ .du-row:hover) td {
    border-bottom-color: transparent;
  }
}

.du-row.is-selected td {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #3A7BE0) 7%, transparent);
  border-bottom-color: transparent;
}

.du-row:has(+ .du-row.is-selected) td {
  border-bottom-color: transparent;
}

.du-row.is-dimmed {
  opacity: 0.45;
}

.du-model-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 150px;
}

.du-model-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.du-num-cell {
  text-align: right;
  white-space: nowrap;
}

.du-tok-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
}

.du-sub-cell {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.du-mini-bar {
  margin-top: 4px;
  width: 72px;
  height: 3px;
  margin-left: auto;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform);
  overflow: hidden;
}

.du-mini-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
}

.du-empty-table {
  padding: 28px 0;
  text-align: center;
  font-size: 13px;
  color: var(--dsw-alias-label-tertiary);
}

/* HoverCard content */
div:has(> .du-hover-card) {
  z-index: 1100;
  border: 0.5px solid var(--dsw-alias-border-l2);
}

.du-hover-card {
  padding: 4px 6px;
  min-width: 200px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-primary);
}

.du-hover-title {
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  padding-bottom: 4px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.du-hover-kv {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 3px 12px;
  color: var(--dsw-alias-label-secondary);
}

.du-hover-kv code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
}

.du-hover-note {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  padding-top: 4px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.du-hover-err {
  font-size: 11px;
  color: var(--dsw-alias-state-error-primary);
}

/* Loading skeletons */
.du-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.du-skeleton-card {
  height: 98px;
  background: var(--dsw-alias-bg-skeleton, var(--dsw-alias-bg-layer-1));
  animation: du-pulse 1.8s ease-in-out infinite;
}

.du-skeleton-chart {
  height: 290px;
  background: var(--dsw-alias-bg-skeleton, var(--dsw-alias-bg-layer-1));
  animation: du-pulse 1.8s ease-in-out infinite;
}

@keyframes du-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
`;
