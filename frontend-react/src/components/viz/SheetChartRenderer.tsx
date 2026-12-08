import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

export type ChartType = "BAR" | "STACKED_BAR" | "LINE" | "AREA" | "PIE" | "SCATTER" | "TABLE";
export type AggregationType = "SUM" | "AVG" | "COUNT" | "MIN" | "MAX";

export interface SheetChartConfig {
  chartType: ChartType;
  columns: string[];
  rows: string[];
  aggregation: AggregationType;
  sortOrder?: "NONE" | "ASC" | "DESC";
  showMarkLabels?: boolean;
  marks?: {
    color?: string | null;
    size?: string | null;
    label?: string | null;
    detail?: string | null;
    tooltip?: string | null;
  };
  filters?: Array<{ field: string; operator: "IN"; values: string[] }>;
  analytics?: {
    showAverageLine?: boolean;
    constantLine?: number | null;
    showTotals?: boolean;
  };
}

export interface CrossFilterState {
  sourceTileId: string;
  field: string;
  value: string;
}

export interface SheetChartRendererProps {
  rows: Array<Record<string, unknown>>;
  config: SheetChartConfig;
  crossFilter?: CrossFilterState | null;
  globalFilters?: Record<string, string>;
  onMarkClick?: (field: string, value: string) => void;
  compact?: boolean;
  height?: number;
}

const PALETTE = [
  "#1D4ED8",
  "#C62828",
  "#0F766E",
  "#D97706",
  "#7C3AED",
  "#0284C7",
  "#4B5563",
  "#059669",
];

function toNumeric(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function aggregateValues(values: number[], agg: AggregationType): number {
  if (agg === "COUNT") return values.length;
  if (values.length === 0) return 0;
  switch (agg) {
    case "AVG":
      return values.reduce((a, b) => a + b, 0) / values.length;
    case "MIN":
      return Math.min(...values);
    case "MAX":
      return Math.max(...values);
    case "SUM":
    default:
      return values.reduce((a, b) => a + b, 0);
  }
}

function formatCompactNumber(val: unknown): string {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return "";
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function formatFullNumber(val: number): string {
  if (!Number.isFinite(val)) return "0";
  return val.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

function applyChartRowFilters(
  rows: Array<Record<string, unknown>>,
  config: SheetChartConfig,
  crossFilter?: CrossFilterState | null,
  globalFilters?: Record<string, string>,
): Array<Record<string, unknown>> {
  return rows.filter((row) => {
    if (Array.isArray(config.filters)) {
      for (const f of config.filters) {
        if (!f.field || !Array.isArray(f.values) || f.values.length === 0) continue;
        const val = String(row[f.field] ?? "");
        if (!f.values.includes(val)) return false;
      }
    }
    if (globalFilters) {
      for (const [field, expected] of Object.entries(globalFilters)) {
        if (!expected || expected === "ALL") continue;
        if (String(row[field] ?? "") !== expected) return false;
      }
    }
    if (crossFilter && crossFilter.field && crossFilter.value) {
      if (String(row[crossFilter.field] ?? "") !== crossFilter.value) return false;
    }
    return true;
  });
}

export function SheetChartRenderer({
  rows,
  config,
  crossFilter = null,
  globalFilters,
  onMarkClick,
  compact = false,
  height = 280,
}: SheetChartRendererProps) {
  const [tableSort, setTableSort] = useState<{ key: string; dir: "ASC" | "DESC" } | null>(null);

  const filteredRows = useMemo(
    () => applyChartRowFilters(rows ?? [], config, crossFilter, globalFilters),
    [rows, config, crossFilter, globalFilters],
  );

  const rawXField = config.columns?.[0] ?? "";
  const xField =
    rawXField || (config.chartType === "TABLE" ? Object.keys(filteredRows[0] ?? {})[0] || "" : "");
  const yField = config.rows?.[0] ?? "";
  const colorField = config.marks?.color || null;
  const sizeField = config.marks?.size || null;
  const aggregation: AggregationType = config.aggregation ?? "SUM";

  // Standard 1-series aggregation (BAR, LINE, AREA, PIE, TABLE)
  const singleSeries = useMemo(() => {
    if (!xField) return [];
    const grouped = new Map<string, number[]>();
    for (const row of filteredRows) {
      const key = String(row[xField] ?? "(Trống)");
      const list = grouped.get(key) ?? [];
      if (aggregation === "COUNT") {
        list.push(1);
      } else if (yField) {
        const num = toNumeric(row[yField]);
        if (num !== null) list.push(num);
      }
      grouped.set(key, list);
    }
    const entries = Array.from(grouped.entries()).map(([name, nums]) => ({
      name,
      value: Math.round(aggregateValues(nums, aggregation) * 100) / 100,
    }));

    if (config.chartType !== "LINE") {
      if (config.sortOrder === "ASC") {
        entries.sort((a, b) => a.value - b.value);
      } else if (config.sortOrder === "DESC" || config.chartType === "PIE") {
        entries.sort((a, b) => b.value - a.value);
      }
    }
    return entries;
  }, [filteredRows, xField, yField, aggregation, config.chartType, config.sortOrder]);

  // Multi-series aggregation (STACKED_BAR / LINE / AREA with marks.color)
  const multiSeries = useMemo(() => {
    if (!xField || !colorField) {
      return { data: [] as Array<Record<string, unknown>>, seriesKeys: [] as string[] };
    }
    const keysSet = new Set<string>();
    const bucket = new Map<string, Map<string, number[]>>();
    for (const row of filteredRows) {
      const xKey = String(row[xField] ?? "(Trống)");
      const cKey = String(row[colorField] ?? "(Khác)");
      keysSet.add(cKey);
      let inner = bucket.get(xKey);
      if (!inner) {
        inner = new Map<string, number[]>();
        bucket.set(xKey, inner);
      }
      const nums = inner.get(cKey) ?? [];
      if (aggregation === "COUNT") {
        nums.push(1);
      } else if (yField) {
        const num = toNumeric(row[yField]);
        if (num !== null) nums.push(num);
      }
      inner.set(cKey, nums);
    }
    const seriesKeys = Array.from(keysSet).slice(0, 8);
    const data = Array.from(bucket.entries()).map(([name, inner]) => {
      const point: Record<string, unknown> = { name };
      let total = 0;
      for (const sKey of seriesKeys) {
        const val = Math.round(aggregateValues(inner.get(sKey) ?? [], aggregation) * 100) / 100;
        point[sKey] = val;
        total += val;
      }
      point.__total = total;
      return point;
    });
    if (config.chartType !== "LINE") {
      if (config.sortOrder === "ASC") {
        data.sort((a, b) => Number(a.__total ?? 0) - Number(b.__total ?? 0));
      } else if (config.sortOrder === "DESC") {
        data.sort((a, b) => Number(b.__total ?? 0) - Number(a.__total ?? 0));
      }
    }
    return { data, seriesKeys };
  }, [filteredRows, xField, yField, colorField, aggregation, config.chartType, config.sortOrder]);

  // Pie Top 5 + "Khác"
  const pieSeries = useMemo(() => {
    if (singleSeries.length <= 5) return singleSeries;
    const top5 = singleSeries.slice(0, 5);
    const restSum = singleSeries.slice(5).reduce((acc, item) => acc + item.value, 0);
    return restSum !== 0
      ? [...top5, { name: "Khác", value: Math.round(restSum * 100) / 100 }]
      : top5;
  }, [singleSeries]);

  // Scatter points
  const scatterData = useMemo(() => {
    if (config.chartType !== "SCATTER" || !xField || !yField) return [];
    const pts: Array<{ x: number; y: number; z: number; color: string; label: string }> = [];
    for (const row of filteredRows) {
      const xNum = toNumeric(row[xField]);
      const yNum = toNumeric(row[yField]);
      if (xNum === null || yNum === null) continue;
      const zNum = sizeField ? (toNumeric(row[sizeField]) ?? 10) : 10;
      pts.push({
        x: xNum,
        y: yNum,
        z: Math.max(4, Math.abs(zNum)),
        color: colorField ? String(row[colorField] ?? "Mặc định") : "Mặc định",
        label: String(row[config.marks?.label || xField] ?? xNum),
      });
    }
    return pts;
  }, [filteredRows, config.chartType, config.marks?.label, xField, yField, sizeField, colorField]);

  const averageValue = useMemo(() => {
    if (singleSeries.length === 0) return null;
    const total = singleSeries.reduce((sum, item) => sum + item.value, 0);
    return Math.round((total / singleSeries.length) * 100) / 100;
  }, [singleSeries]);

  const maxSingleValue = useMemo(
    () => singleSeries.reduce((max, item) => Math.max(max, Math.abs(item.value)), 0),
    [singleSeries],
  );

  if (filteredRows.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed bg-muted/30 p-6 text-center text-xs text-muted-foreground"
        style={{ minHeight: Math.min(height, 180) }}
      >
        Không có dữ liệu phù hợp với điều kiện lọc hiện tại.
      </div>
    );
  }

  if (!xField && config.chartType !== "TABLE") {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed bg-muted/30 p-6 text-center text-xs text-muted-foreground"
        style={{ minHeight: Math.min(height, 180) }}
      >
        Sheet chưa cấu hình cột dữ liệu để hiển thị biểu đồ.
      </div>
    );
  }

  const handleSelectMark = (rawValue: unknown) => {
    if (!onMarkClick || !xField) return;
    const strVal = String(rawValue ?? "");
    if (!strVal || strVal === "Khác") return;
    onMarkClick(xField, strVal);
  };

  const renderQuickMarkButtons = (items: Array<{ name: string; value?: number }>) => {
    if (!onMarkClick || !xField || items.length === 0) return null;
    const clickableItems = items.filter((item) => item.name && item.name !== "Khác").slice(0, 6);
    if (clickableItems.length === 0) return null;
    return (
      <div
        className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2"
        data-testid="chart-quick-filter-marks"
      >
        <span className="text-[10px] font-medium text-muted-foreground">Lọc theo {xField}:</span>
        {clickableItems.map((item) => (
          <button
            key={item.name}
            type="button"
            onClick={() => handleSelectMark(item.name)}
            className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-ink transition-colors hover:border-primary hover:bg-primary-tint hover:text-primary"
          >
            {item.name}
          </button>
        ))}
      </div>
    );
  };

  // 7. Highlight Table
  if (config.chartType === "TABLE") {
    const dimCol = xField || Object.keys(filteredRows[0] ?? {})[0] || "";
    const measureCol = yField || "";
    const tableRows = [...singleSeries];
    if (tableSort) {
      tableRows.sort((a, b) => {
        const cmp =
          tableSort.key === "name" ? a.name.localeCompare(b.name, "vi") : a.value - b.value;
        return tableSort.dir === "ASC" ? cmp : -cmp;
      });
    }
    const maxAbs = Math.max(...tableRows.map((r) => Math.abs(r.value)), 1);
    const totalSum = tableRows.reduce((acc, r) => acc + r.value, 0);

    return (
      <div className="overflow-auto rounded-lg border bg-white" style={{ maxHeight: height }}>
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-muted text-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">
                <button
                  type="button"
                  onClick={() =>
                    setTableSort((prev) =>
                      prev?.key === "name" && prev.dir === "ASC"
                        ? { key: "name", dir: "DESC" }
                        : { key: "name", dir: "ASC" },
                    )
                  }
                  className="hover:underline"
                >
                  {dimCol || "Danh mục"}
                </button>
              </th>
              <th className="px-3 py-2 text-right font-semibold">
                <button
                  type="button"
                  onClick={() =>
                    setTableSort((prev) =>
                      prev?.key === "value" && prev.dir === "DESC"
                        ? { key: "value", dir: "ASC" }
                        : { key: "value", dir: "DESC" },
                    )
                  }
                  className="hover:underline"
                >
                  {measureCol ? `${aggregation}(${measureCol})` : "Giá trị"}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {tableRows.map((item) => {
              const intensity = Math.min(
                0.42,
                Math.max(0.06, (Math.abs(item.value) / maxAbs) * 0.4),
              );
              return (
                <tr
                  key={item.name}
                  onClick={() => handleSelectMark(item.name)}
                  className={onMarkClick ? "cursor-pointer hover:bg-muted/50" : "hover:bg-muted/30"}
                >
                  <td className="max-w-[220px] truncate px-3 py-2 font-medium" title={item.name}>
                    {item.name}
                  </td>
                  <td
                    className="px-3 py-2 text-right font-mono"
                    style={{ backgroundColor: `rgba(29, 78, 216, ${intensity.toFixed(2)})` }}
                  >
                    {formatFullNumber(item.value)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {config.analytics?.showTotals && (
            <tfoot className="border-t bg-muted/60 font-semibold">
              <tr>
                <td className="px-3 py-2">Tổng cộng</td>
                <td className="px-3 py-2 text-right font-mono">{formatFullNumber(totalSum)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    );
  }

  // 6. Scatter Chart
  if (config.chartType === "SCATTER") {
    if (scatterData.length === 0) {
      return (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed bg-muted/30 p-6 text-center text-xs text-muted-foreground"
          style={{ minHeight: Math.min(height, 180) }}
        >
          Biểu đồ phân tán (Scatter) cần cả 2 trục Columns và Rows đều là cột số (Measure).
        </div>
      );
    }
    return (
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: 4 }}>
            <CartesianGrid stroke="#E5E7EB" />
            <XAxis
              type="number"
              dataKey="x"
              name={xField}
              tick={{ fontSize: 11, fill: "#6B7280" }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={yField}
              tick={{ fontSize: 11, fill: "#6B7280" }}
            />
            {sizeField && <ZAxis type="number" dataKey="z" range={[40, 260]} name={sizeField} />}
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
            />
            <Scatter
              name={`${yField} vs ${xField}`}
              data={scatterData}
              fill="#1D4ED8"
              onClick={(pt) => {
                if (pt && typeof pt === "object" && "label" in pt) {
                  handleSelectMark((pt as { label?: unknown }).label);
                }
              }}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // 5. Pie / Donut Chart (Top 5 + "Khác")
  if (config.chartType === "PIE") {
    const totalPie = pieSeries.reduce((sum, item) => sum + Math.abs(item.value), 0) || 1;
    return (
      <div>
        <div style={{ width: "100%", height }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieSeries}
                dataKey="value"
                nameKey="name"
                innerRadius={compact ? 36 : 48}
                outerRadius={compact ? 64 : 84}
                onClick={(entry) => handleSelectMark(entry?.name)}
                label={({ name }) => String(name ?? "").slice(0, 14)}
              >
                {pieSeries.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={PALETTE[idx % PALETTE.length]}
                    className={onMarkClick ? "cursor-pointer" : undefined}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
                formatter={(value, name) => {
                  const num = Number(value ?? 0);
                  const pct = ((Math.abs(num) / totalPie) * 100).toFixed(1);
                  return [`${formatFullNumber(num)} (${pct}%)`, String(name ?? "")];
                }}
              />
              {!compact && <Legend wrapperStyle={{ fontSize: 11 }} />}
            </PieChart>
          </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(pieSeries)}
      </div>
    );
  }

  // 2. Stacked Bar Chart
  if (config.chartType === "STACKED_BAR") {
    if (!colorField || multiSeries.seriesKeys.length === 0) {
      return (
        <div
          className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed bg-muted/30 p-6 text-center text-xs text-muted-foreground"
          style={{ minHeight: Math.min(height, 180) }}
        >
          <div className="font-medium text-ink">
            Cần cột phân loại ở ô Color cho Biểu đồ cột chồng
          </div>
          <div>Hãy kéo một Dimension vào mục Marks → Color trong Studio.</div>
        </div>
      );
    }
    return (
      <div>
        <div style={{ width: "100%", height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={multiSeries.data}>
              <CartesianGrid stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip
                contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {multiSeries.seriesKeys.map((seriesKey, idx) => (
                <Bar
                  key={seriesKey}
                  dataKey={seriesKey}
                  stackId="stack"
                  fill={PALETTE[idx % PALETTE.length]}
                  className={onMarkClick ? "cursor-pointer" : undefined}
                  onClick={(barItem) => {
                    const payload = (barItem as { name?: unknown; payload?: { name?: unknown } })
                      ?.payload;
                    handleSelectMark(payload?.name ?? (barItem as { name?: unknown })?.name);
                  }}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(multiSeries.data.map((d) => ({ name: String(d.name ?? "") })))}
      </div>
    );
  }

  // 3. Line Chart
  if (config.chartType === "LINE") {
    const useMulti = Boolean(colorField && multiSeries.seriesKeys.length > 0);
    return (
      <div>
        <div style={{ width: "100%", height }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={useMulti ? multiSeries.data : singleSeries}
              onClick={(state) => {
                if (state?.activeLabel != null) {
                  handleSelectMark(state.activeLabel);
                }
              }}
            >
              <CartesianGrid stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip
                contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
              />
              {useMulti && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {config.analytics?.showAverageLine && averageValue !== null && (
                <ReferenceLine
                  y={averageValue}
                  stroke="#D97706"
                  strokeDasharray="4 4"
                  label={{
                    value: `TB: ${formatCompactNumber(averageValue)}`,
                    fontSize: 10,
                    fill: "#B45309",
                  }}
                />
              )}
              {config.analytics?.constantLine != null && (
                <ReferenceLine
                  y={config.analytics.constantLine}
                  stroke="#C62828"
                  strokeDasharray="4 4"
                  label={{
                    value: `Mốc: ${formatCompactNumber(config.analytics.constantLine)}`,
                    fontSize: 10,
                    fill: "#B91C1C",
                  }}
                />
              )}
              {useMulti ? (
                multiSeries.seriesKeys.map((seriesKey, idx) => (
                  <Line
                    key={seriesKey}
                    type="monotone"
                    dataKey={seriesKey}
                    stroke={PALETTE[idx % PALETTE.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))
              ) : (
                <Line
                  type="monotone"
                  dataKey="value"
                  name={yField || "Giá trị"}
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(
          useMulti ? multiSeries.data.map((d) => ({ name: String(d.name ?? "") })) : singleSeries,
        )}
      </div>
    );
  }

  // 4. Area Chart
  if (config.chartType === "AREA") {
    const useMulti = Boolean(colorField && multiSeries.seriesKeys.length > 0);
    return (
      <div>
        <div style={{ width: "100%", height }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={useMulti ? multiSeries.data : singleSeries}
              onClick={(state) => {
                if (state?.activeLabel != null) {
                  handleSelectMark(state.activeLabel);
                }
              }}
            >
              <CartesianGrid stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip
                contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
              />
              {useMulti && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {useMulti ? (
                multiSeries.seriesKeys.map((seriesKey, idx) => (
                  <Area
                    key={seriesKey}
                    type="monotone"
                    dataKey={seriesKey}
                    stackId="area"
                    stroke={PALETTE[idx % PALETTE.length]}
                    fill={PALETTE[idx % PALETTE.length]}
                    fillOpacity={0.28}
                  />
                ))
              ) : (
                <Area
                  type="monotone"
                  dataKey="value"
                  name={yField || "Giá trị"}
                  stroke="#1D4ED8"
                  fill="#1D4ED8"
                  fillOpacity={0.22}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(
          useMulti ? multiSeries.data.map((d) => ({ name: String(d.name ?? "") })) : singleSeries,
        )}
      </div>
    );
  }

  // 1. Default: BAR Chart
  return (
    <div>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={singleSeries}>
            <CartesianGrid stroke="#E5E7EB" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6B7280" }} />
            <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
            <Tooltip
              contentStyle={{ background: "#111827", border: 0, borderRadius: 8, color: "white" }}
              formatter={(val) => [formatFullNumber(Number(val ?? 0)), yField || "Giá trị"]}
            />
            {config.analytics?.showAverageLine && averageValue !== null && (
              <ReferenceLine
                y={averageValue}
                stroke="#D97706"
                strokeDasharray="4 4"
                label={{
                  value: `TB: ${formatCompactNumber(averageValue)}`,
                  fontSize: 10,
                  fill: "#B45309",
                }}
              />
            )}
            {config.analytics?.constantLine != null && (
              <ReferenceLine
                y={config.analytics.constantLine}
                stroke="#C62828"
                strokeDasharray="4 4"
              />
            )}
            <Bar
              dataKey="value"
              name={yField || "Giá trị"}
              radius={[4, 4, 0, 0]}
              onClick={(barItem) => {
                const payload = (barItem as { name?: unknown; payload?: { name?: unknown } })
                  ?.payload;
                handleSelectMark(payload?.name ?? (barItem as { name?: unknown })?.name);
              }}
              className={onMarkClick ? "cursor-pointer" : undefined}
            >
              {singleSeries.map((entry) => {
                const isMax = maxSingleValue > 0 && Math.abs(entry.value) === maxSingleValue;
                return <Cell key={entry.name} fill={isMax ? "#C62828" : "#1D4ED8"} />;
              })}
              {config.showMarkLabels && (
                <LabelList
                  dataKey="value"
                  position="top"
                  formatter={formatCompactNumber}
                  fontSize={10}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {renderQuickMarkButtons(singleSeries)}
    </div>
  );
}

export default SheetChartRenderer;
