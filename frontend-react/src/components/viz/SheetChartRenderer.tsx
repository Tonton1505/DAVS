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
import {
  buildCategorySeries,
  buildHighlightTable,
  buildPieSeries,
  buildScatterPoints,
  CHART_TOOLTIP_PROPS,
  computeOverallMeasureValue,
  filterDatasetRows,
  formatCompactNumber,
  formatFullNumber,
  formatPieSliceLabel,
  formatTableCalcValue,
  isNumericColumn,
  normalizeFieldName,
  type AggregationType,
  type ChartType,
  type CrossFilterState,
  type PieSliceItem,
  type SheetChartConfig,
  type TableCalculationType,
} from "../../utils/chart-aggregator";

export type { ChartType, AggregationType, TableCalculationType, SheetChartConfig, CrossFilterState };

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
  "#C62828",
  "#1D4ED8",
  "#0F766E",
  "#D97706",
  "#7C3AED",
  "#374151",
];

export default function SheetChartRenderer({
  rows,
  config,
  crossFilter,
  globalFilters,
  onMarkClick,
  compact = false,
  height,
}: SheetChartRendererProps) {
  const [tableSort, setTableSort] = useState<{ field: string; dir: "ASC" | "DESC" } | null>(null);

  const chartHeight = height ?? (compact ? 230 : 400);

  const filteredRows = useMemo(
    () => filterDatasetRows(rows, config, crossFilter, globalFilters),
    [rows, config, crossFilter, globalFilters],
  );

  const categorySeries = useMemo(
    () => buildCategorySeries(filteredRows, config),
    [filteredRows, config],
  );

  const pieSeries = useMemo(
    () => buildPieSeries(filteredRows, config),
    [filteredRows, config],
  );

  const scatterResult = useMemo(
    () => buildScatterPoints(filteredRows, config),
    [filteredRows, config],
  );

  const tableResult = useMemo(() => {
    const base = buildHighlightTable(filteredRows, config);
    if (!tableSort || base.rows.length === 0) return base;
    const sorted = [...base.rows].sort((a, b) => {
      const av = a[tableSort.field];
      const bv = b[tableSort.field];
      if (typeof av === "number" && typeof bv === "number") {
        return tableSort.dir === "ASC" ? av - bv : bv - av;
      }
      return tableSort.dir === "ASC"
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
    return { ...base, rows: sorted };
  }, [filteredRows, config, tableSort]);

  if (rows.length === 0) {
    return (
      <div
        data-testid={`chart-empty-${config.chartType}`}
        style={{ height: chartHeight }}
        className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
      >
        <div className="font-medium text-ink">Chưa có dữ liệu nguồn</div>
        <div className="mt-1">Hãy chọn Workbook hoặc tải lên tệp dữ liệu có bảng để vẽ biểu đồ.</div>
      </div>
    );
  }

  if (filteredRows.length === 0) {
    return (
      <div
        data-testid={`chart-filtered-empty-${config.chartType}`}
        style={{ height: chartHeight }}
        className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
      >
        <div className="font-medium text-ink">Không có dữ liệu phù hợp với bộ lọc hiện tại</div>
        <div className="mt-1">Thử bỏ chọn bộ lọc chéo hoặc chọn lại giá trị lọc khác.</div>
      </div>
    );
  }

  const maxBarValue = categorySeries.data.reduce(
    (max, item) => Math.max(max, Number(item.value ?? 0)),
    -Infinity,
  );

  const handleCategoryClick = (label: string) => {
    if (!onMarkClick || !categorySeries.xField) return;
    onMarkClick(categorySeries.xField, label);
  };

  const renderQuickMarkButtons = (items: Array<{ name?: string | number }>) => {
    if (!onMarkClick || !categorySeries.xField || items.length === 0) return null;
    const clickableItems = items
      .map((item) => String(item.name ?? ""))
      .filter((name) => name && name !== "Khác")
      .slice(0, 6);
    if (clickableItems.length === 0) return null;
    return (
      <div data-testid="chart-quick-filter-marks" className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-medium text-muted-foreground">
          Lọc theo {categorySeries.xField}:
        </span>
        {clickableItems.map((name) => {
          const isActive =
            crossFilter?.field === categorySeries.xField && crossFilter?.value === name;
          return (
            <button
              key={name}
              type="button"
              onClick={() => handleCategoryClick(name)}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? "border-primary bg-primary text-white"
                  : "border-border bg-white text-ink hover:border-primary hover:text-primary"
              }`}
            >
              {name}
            </button>
          );
        })}
      </div>
    );
  };

  const showAverage = Boolean(config.analytics?.showAverageLine);
  const constantLineVal = config.analytics?.constantLine;
  const hasConstantLine = typeof constantLineVal === "number" && Number.isFinite(constantLineVal);

  // 0. KPI_CARD (Single-Value Executive KPI Tile)
  if (config.chartType === "KPI_CARD" || (config.chartType as string) === "KPI") {
    const shelfFields = [...config.rows, ...config.columns]
      .map((field) => normalizeFieldName(field))
      .filter(Boolean);

    if (shelfFields.length === 0) {
      return (
        <div
          data-testid="chart-no-fields-KPI_CARD"
          style={{ height: chartHeight }}
          className="flex items-center justify-center rounded-lg border border-dashed bg-muted/10 p-4 text-center text-xs text-muted-foreground"
        >
          Kéo ít nhất 1 trường số (Measure) vào Hàng hoặc Cột để hiển thị Thẻ KPI.
        </div>
      );
    }

    const numericMeasure = shelfFields.find((field) => isNumericColumn(filteredRows, field));
    const kpiMeasureField = numericMeasure ?? shelfFields[0];
    const kpiDimensionField =
      shelfFields.find(
        (field) => field !== kpiMeasureField && !isNumericColumn(filteredRows, field),
      ) ?? "";

    const kpiPrimaryValue = computeOverallMeasureValue(
      filteredRows,
      kpiMeasureField,
      config.aggregation,
    );
    const kpiMinValue = computeOverallMeasureValue(filteredRows, kpiMeasureField, "MIN");
    const kpiAvgValue = computeOverallMeasureValue(filteredRows, kpiMeasureField, "AVG");
    const kpiMaxValue = computeOverallMeasureValue(filteredRows, kpiMeasureField, "MAX");

    const topBreakdownItems =
      kpiDimensionField && categorySeries.data.length > 0
        ? [...categorySeries.data]
            .sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0))
            .slice(0, compact ? 2 : 4)
        : [];
    const maxBreakdownVal = topBreakdownItems.reduce(
      (acc, item) => Math.max(acc, Math.abs(Number(item.value ?? 0))),
      0,
    );

    return (
      <div
        data-testid="chart-container-KPI_CARD"
        style={{ minHeight: compact ? Math.min(chartHeight, 190) : chartHeight }}
        className={`flex flex-col justify-between rounded-xl border border-slate-200 bg-gradient-to-br from-white via-slate-50/70 to-primary-tint/20 shadow-xs ${
          compact ? "p-3.5" : "p-6"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-tint px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
            {config.aggregation}({kpiMeasureField})
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">
            {filteredRows.length.toLocaleString("vi-VN")} bản ghi
          </span>
        </div>

        <div className={compact ? "my-2" : "my-4"}>
          <div className="text-xs font-medium text-muted-foreground">
            Chỉ số tổng hợp · {kpiMeasureField}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <div
              data-testid="kpi-card-primary-value"
              className={`font-extrabold tracking-tight text-ink ${
                compact ? "text-2xl sm:text-3xl" : "text-4xl sm:text-5xl"
              }`}
            >
              {formatFullNumber(kpiPrimaryValue)}
            </div>
            {Math.abs(kpiPrimaryValue) >= 10_000 && (
              <span
                data-testid="kpi-card-compact-badge"
                className="rounded-md bg-slate-900/5 px-2 py-0.5 text-xs font-semibold text-slate-700"
              >
                ≈ {formatCompactNumber(kpiPrimaryValue)}
              </span>
            )}
          </div>
          {hasConstantLine && typeof constantLineVal === "number" && (
            <div className="mt-1.5 text-xs text-muted-foreground">
              Mục tiêu tham chiếu:{" "}
              <strong className="text-ink">{formatFullNumber(constantLineVal)}</strong> (
              {kpiPrimaryValue >= constantLineVal ? "Đạt / Vượt ngưỡng" : "Dưới ngưỡng"})
            </div>
          )}
        </div>

        {topBreakdownItems.length > 0 ? (
          <div className="space-y-1.5 border-t border-slate-200/80 pt-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Top theo {kpiDimensionField}</span>
              <span>{config.aggregation}</span>
            </div>
            <div className="space-y-1.5">
              {topBreakdownItems.map((item) => {
                const label = String(item.name ?? "");
                const val = Number(item.value ?? 0);
                const pct =
                  maxBreakdownVal > 0
                    ? Math.min(100, Math.max(6, Math.round((Math.abs(val) / maxBreakdownVal) * 100)))
                    : 0;
                const isActive =
                  crossFilter?.field === categorySeries.xField && crossFilter?.value === label;
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={!onMarkClick}
                    onClick={() => handleCategoryClick(label)}
                    className={`w-full rounded-md px-2 py-1 text-left transition-colors ${
                      onMarkClick ? "cursor-pointer hover:bg-slate-100" : "cursor-default"
                    } ${isActive ? "bg-primary-tint/60 ring-1 ring-primary" : ""}`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-ink">{label}</span>
                      <span className="ml-2 shrink-0 font-semibold text-ink">
                        {formatTableCalcValue(val, config.tableCalculation)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2.5 text-center">
            <div className="rounded-lg bg-white/80 px-2 py-1.5 border border-slate-100">
              <div className="text-[10px] font-semibold uppercase text-muted-foreground">MIN</div>
              <div className="mt-0.5 text-xs font-bold text-ink">
                {formatFullNumber(kpiMinValue)}
              </div>
            </div>
            <div className="rounded-lg bg-white/80 px-2 py-1.5 border border-slate-100">
              <div className="text-[10px] font-semibold uppercase text-muted-foreground">AVG</div>
              <div className="mt-0.5 text-xs font-bold text-ink">
                {formatFullNumber(kpiAvgValue)}
              </div>
            </div>
            <div className="rounded-lg bg-white/80 px-2 py-1.5 border border-slate-100">
              <div className="text-[10px] font-semibold uppercase text-muted-foreground">MAX</div>
              <div className="mt-0.5 text-xs font-bold text-ink">
                {formatFullNumber(kpiMaxValue)}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 1. TABLE (Highlight Table)
  if (config.chartType === "TABLE") {
    if (tableResult.headers.length === 0) {
      return (
        <div
          style={{ height: chartHeight }}
          className="flex items-center justify-center text-xs text-muted-foreground"
        >
          Kéo ít nhất 1 trường vào Cột hoặc Hàng để hiển thị bảng dữ liệu.
        </div>
      );
    }

    return (
      <div
        data-testid="chart-container-TABLE"
        style={{ maxHeight: chartHeight }}
        className="overflow-auto rounded-lg border"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-muted/90 backdrop-blur">
            <tr className="border-b">
              {tableResult.headers.map((h) => (
                <th
                  key={h}
                  onClick={() =>
                    setTableSort((prev) =>
                      prev?.field === h
                        ? { field: h, dir: prev.dir === "ASC" ? "DESC" : "ASC" }
                        : { field: h, dir: "DESC" },
                    )
                  }
                  className="cursor-pointer select-none px-3 py-2 font-semibold text-ink hover:bg-muted"
                  title={`${h} — Bấm để sắp xếp`}
                >
                  <span className="inline-flex max-w-[160px] items-center gap-1">
                    <span className="truncate">{h}</span>
                    {tableSort?.field === h && (
                      <span className="shrink-0 text-[10px] text-primary">
                        {tableSort.dir === "ASC" ? "▲" : "▼"}
                      </span>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableResult.rows.map((r, idx) => (
              <tr key={idx} className="border-b last:border-0 hover:bg-muted/20">
                {tableResult.headers.map((h) => {
                  const isNumeric = tableResult.numericHeaders.includes(h);
                  const val = r[h];
                  let bgStyle: string | undefined;
                  if (isNumeric && typeof val === "number") {
                    const range = tableResult.columnRanges[h];
                    const span = range ? range.max - range.min : 0;
                    const ratio = span > 0 ? (val - range.min) / span : 0.4;
                    const alpha = (0.08 + ratio * 0.28).toFixed(2);
                    bgStyle = `rgba(198, 40, 40, ${alpha})`;
                  }
                  const cellText =
                    typeof val === "number"
                      ? formatTableCalcValue(val, config.tableCalculation)
                      : String(val ?? "");
                  return (
                    <td
                      key={h}
                      title={cellText}
                      style={bgStyle ? { backgroundColor: bgStyle } : undefined}
                      onClick={() => {
                        if (!isNumeric && onMarkClick) onMarkClick(h, String(val));
                      }}
                      className={`max-w-[200px] truncate px-3 py-1.5 ${
                        isNumeric ? "text-right font-mono tabular-nums" : "cursor-pointer font-medium"
                      }`}
                    >
                      {cellText}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {config.analytics?.showTotals && (
            <tfoot className="sticky bottom-0 border-t-2 bg-muted/95 font-semibold text-ink">
              <tr>
                {tableResult.headers.map((h) => {
                  const totalVal = tableResult.totals[h];
                  const isNumeric = tableResult.numericHeaders.includes(h);
                  return (
                    <td
                      key={h}
                      className={`px-3 py-2 ${isNumeric ? "text-right font-mono tabular-nums" : ""}`}
                    >
                      {typeof totalVal === "number"
                        ? formatTableCalcValue(totalVal, config.tableCalculation)
                        : String(totalVal ?? "")}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    );
  }

  // 2. PIE / DONUT (Top 5 + "Khác", BUS-VIZ-01)
  if (config.chartType === "PIE") {
    if (pieSeries.length === 0) {
      return (
        <div
          data-testid="chart-container-PIE"
          style={{ height: chartHeight }}
          className="flex items-center justify-center text-xs text-muted-foreground"
        >
          Kéo 1 Dimension và 1 Measure để vẽ biểu đồ tròn.
        </div>
      );
    }

    return (
      <div data-testid="chart-container-PIE" className="w-full min-w-0">
        <div className="w-full min-w-0" style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
            <PieChart margin={{ top: 18, right: 56, bottom: 8, left: 56 }}>
              <Pie
                data={pieSeries}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy={compact ? "42%" : "44%"}
                innerRadius={compact ? 26 : 38}
                outerRadius={compact ? 48 : 68}
                paddingAngle={2}
                isAnimationActive={false}
                labelLine={Boolean(config.showMarkLabels)}
                label={
                  config.showMarkLabels
                    ? (entry) =>
                        formatPieSliceLabel(
                          entry as {
                            name?: unknown;
                            percent?: number;
                            payload?: Partial<PieSliceItem>;
                          },
                          compact,
                        )
                    : undefined
                }
                onClick={(entry) => {
                  if (entry?.name && entry.name !== "Khác") {
                    handleCategoryClick(String(entry.name));
                  }
                }}
              >
                {pieSeries.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    cursor="pointer"
                    fill={PALETTE[idx % PALETTE.length]}
                    opacity={
                      crossFilter &&
                      crossFilter.field === categorySeries.xField &&
                      crossFilter.value !== entry.name
                        ? 0.35
                        : 1
                    }
                  />
                ))}
              </Pie>
              <Tooltip
                {...CHART_TOOLTIP_PROPS}
                formatter={(value, _name, item) => {
                  const pct = (item?.payload as PieSliceItem | undefined)?.percent ?? 0;
                  return [`${formatFullNumber(Number(value))} (${pct}%)`, categorySeries.yField || "Giá trị"];
                }}
              />
              <Legend
                verticalAlign="bottom"
                height={32}
                wrapperStyle={{ fontSize: 11, paddingTop: 4, maxHeight: 44, overflowY: "auto" }}
                formatter={(value, entry) => {
                  if (!config.showMarkLabels) return String(value ?? "");
                  const pct = (entry?.payload as Partial<PieSliceItem> | undefined)?.percent;
                  return typeof pct === "number" ? `${String(value)} (${pct}%)` : String(value ?? "");
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(pieSeries)}
      </div>
    );
  }

  // 3. SCATTER (2 numeric axes + optional size & color)
  if (config.chartType === "SCATTER") {
    if (!scatterResult.hasTwoNumericAxes) {
      return (
        <div
          data-testid="chart-container-SCATTER"
          style={{ height: chartHeight }}
          className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
        >
          <div className="font-medium text-ink">
            Biểu đồ phân tán (Scatter) cần 2 trường số khác nhau
          </div>
          <div className="mt-1">
            Hãy kéo 1 trường số (Measure) lên Cột và 1 trường số khác lên Hàng.
          </div>
        </div>
      );
    }

    const colorGroups = Array.from(new Set(scatterResult.points.map((p) => p.color)));

    return (
      <div data-testid="chart-container-SCATTER" className="w-full min-w-0" style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
          <ScatterChart margin={{ top: 12, right: 20, bottom: 8, left: 4 }}>
            <CartesianGrid stroke="#E5E7EB" />
            <XAxis
              type="number"
              dataKey="x"
              name={scatterResult.xField}
              tickFormatter={(v) => formatCompactNumber(Number(v))}
              tick={{ fontSize: 11, fill: "#6B7280" }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={scatterResult.yField}
              tickFormatter={(v) => formatCompactNumber(Number(v))}
              tick={{ fontSize: 11, fill: "#6B7280" }}
            />
            <ZAxis type="number" dataKey="size" range={[48, 320]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              {...CHART_TOOLTIP_PROPS}
              formatter={(val) => formatFullNumber(Number(val))}
            />
            {colorGroups.length > 1 && (
              <Legend wrapperStyle={{ fontSize: 11, maxHeight: 52, overflowY: "auto" }} />
            )}
            {colorGroups.map((group, idx) => (
              <Scatter
                key={group}
                name={group}
                data={scatterResult.points.filter((p) => p.color === group)}
                fill={PALETTE[idx % PALETTE.length]}
                isAnimationActive={!compact}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // 4. STACKED_BAR (requires marks.color)
  if (config.chartType === "STACKED_BAR") {
    if (!config.marks?.color || categorySeries.seriesKeys.length === 0) {
      return (
        <div
          data-testid="chart-container-STACKED_BAR"
          style={{ height: chartHeight }}
          className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
        >
          <div className="font-medium text-ink">
            Cột chồng (Stacked Bar) cần trường phân loại màu
          </div>
          <div className="mt-1">
            Hãy kéo 1 trường Dimension (ví dụ: Kênh, Vùng, Danh mục) vào ô <b>Color (Màu)</b> trên Thẻ Marks.
          </div>
        </div>
      );
    }

    const isHoriz = categorySeries.isHorizontal;
    return (
      <div
        data-testid="chart-container-STACKED_BAR"
        data-layout={isHoriz ? "vertical" : "horizontal"}
        className="w-full min-w-0"
      >
        <div className="w-full min-w-0" style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
          <BarChart
            layout={isHoriz ? "vertical" : "horizontal"}
            data={categorySeries.data}
            margin={{ top: 16, right: 20, left: 4, bottom: 8 }}
          >
            <CartesianGrid stroke="#E5E7EB" horizontal={!isHoriz} vertical={isHoriz} />
            {isHoriz ? (
              <>
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: "#6B7280" }}
                  tickFormatter={(v) =>
                    formatTableCalcValue(Number(v), config.tableCalculation, true)
                  }
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={110}
                  tick={{ fontSize: 11, fill: "#6B7280" }}
                  tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
                />
              </>
            ) : (
              <>
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: "#6B7280" }}
                  tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#6B7280" }}
                  tickFormatter={(v) =>
                    formatTableCalcValue(Number(v), config.tableCalculation, true)
                  }
                />
              </>
            )}
            <Tooltip
              {...CHART_TOOLTIP_PROPS}
              content={({ active, payload, label }) => {
                if (!active || !payload || payload.length === 0) return null;
                const total = payload.reduce((sum, p) => sum + Number(p.value ?? 0), 0);
                return (
                  <div className="rounded-lg bg-[#111827] px-3 py-2 text-xs text-white shadow-lg">
                    <div className="mb-1 font-semibold">{String(label ?? "")}</div>
                    {payload.map((entry) => (
                      <div key={String(entry.name)} className="flex items-center justify-between gap-4">
                        <span style={{ color: entry.color }}>{String(entry.name)}</span>
                        <span className="font-mono">
                          {formatTableCalcValue(Number(entry.value ?? 0), config.tableCalculation)}
                        </span>
                      </div>
                    ))}
                    <div className="mt-1 border-t border-white/20 pt-1 flex items-center justify-between gap-4 font-semibold">
                      <span>Tổng cộng</span>
                      <span className="font-mono">
                        {formatTableCalcValue(total, config.tableCalculation)}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11, maxHeight: 52, overflowY: "auto" }} />
            {showAverage && (
              <ReferenceLine
                y={isHoriz ? undefined : categorySeries.averageValue}
                x={isHoriz ? categorySeries.averageValue : undefined}
                stroke="#2563EB"
                strokeDasharray="4 4"
                label={{
                  value: `TB: ${formatTableCalcValue(categorySeries.averageValue, config.tableCalculation, true)}`,
                  position: "insideTopRight",
                  fill: "#2563EB",
                  fontSize: 11,
                }}
              />
            )}
            {hasConstantLine && (
              <ReferenceLine
                y={isHoriz ? undefined : constantLineVal}
                x={isHoriz ? constantLineVal : undefined}
                stroke="#D97706"
                strokeDasharray="4 4"
                label={{
                  value: `Ngưỡng: ${formatTableCalcValue(constantLineVal, config.tableCalculation, true)}`,
                  position: "insideBottomRight",
                  fill: "#D97706",
                  fontSize: 11,
                }}
              />
            )}
            {categorySeries.seriesKeys.map((sk, idx) => (
              <Bar
                key={sk}
                dataKey={sk}
                stackId="stack"
                fill={PALETTE[idx % PALETTE.length]}
                cursor="pointer"
                isAnimationActive={!compact}
                onClick={(entry) => {
                  const clickedName =
                    (entry as unknown as { payload?: { name?: unknown }; name?: unknown })?.payload
                      ?.name ?? (entry as unknown as { name?: unknown })?.name;
                  if (clickedName) handleCategoryClick(String(clickedName));
                }}
              >
                {config.showMarkLabels && (
                  <LabelList
                    dataKey={sk}
                    position="center"
                    formatter={(v) =>
                      Number(v) > 0
                        ? formatTableCalcValue(Number(v), config.tableCalculation, true)
                        : ""
                    }
                    style={{ fontSize: 10, fill: "#FFFFFF", fontWeight: 600 }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(categorySeries.data)}
      </div>
    );
  }

  // 5. LINE (preserves order, supports multi-line & reference lines)
  if (config.chartType === "LINE") {
    const keys =
      config.marks?.color && categorySeries.seriesKeys.length > 0
        ? categorySeries.seriesKeys
        : ["value"];

    return (
      <div data-testid="chart-container-LINE" className="w-full min-w-0">
        <div className="w-full min-w-0" style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
          <LineChart
            data={categorySeries.data}
            margin={{ top: config.showMarkLabels ? 28 : 16, right: 22, left: 4, bottom: 8 }}
          >
            <CartesianGrid stroke="#E5E7EB" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: "#6B7280" }}
              tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#6B7280" }}
              tickFormatter={(v) =>
                formatTableCalcValue(Number(v), config.tableCalculation, true)
              }
            />
            <Tooltip
              {...CHART_TOOLTIP_PROPS}
              formatter={(value, name) => [
                formatTableCalcValue(Number(value), config.tableCalculation),
                name === "value" ? categorySeries.yField || "Giá trị" : String(name),
              ]}
            />
            {keys.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {showAverage && (
              <ReferenceLine
                y={categorySeries.averageValue}
                stroke="#2563EB"
                strokeDasharray="4 4"
                label={{
                  value: `TB: ${formatTableCalcValue(categorySeries.averageValue, config.tableCalculation, true)}`,
                  position: "insideTopRight",
                  fill: "#2563EB",
                  fontSize: 11,
                }}
              />
            )}
            {hasConstantLine && (
              <ReferenceLine
                y={constantLineVal}
                stroke="#D97706"
                strokeDasharray="4 4"
                label={{
                  value: `Ngưỡng: ${formatTableCalcValue(constantLineVal, config.tableCalculation, true)}`,
                  position: "insideBottomRight",
                  fill: "#D97706",
                  fontSize: 11,
                }}
              />
            )}
            {keys.map((k, idx) => (
              <Line
                key={k}
                type="monotone"
                dataKey={k}
                stroke={PALETTE[idx % PALETTE.length]}
                strokeWidth={2.5}
                isAnimationActive={!compact}
                dot={{ r: 4 }}
                activeDot={{
                  r: 6,
                  onClick: (_e, payload) => {
                    const item = (payload as unknown as { payload?: { name?: string } })?.payload;
                    if (item?.name) handleCategoryClick(item.name);
                  },
                }}
              >
                {config.showMarkLabels && (
                  <LabelList
                    dataKey={k}
                    position="top"
                    formatter={(v) =>
                      formatTableCalcValue(Number(v), config.tableCalculation, true)
                    }
                    style={{ fontSize: 10, fill: "#374151" }}
                  />
                )}
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(categorySeries.data)}
      </div>
    );
  }

  // 6. AREA
  if (config.chartType === "AREA") {
    const keys =
      config.marks?.color && categorySeries.seriesKeys.length > 0
        ? categorySeries.seriesKeys
        : ["value"];

    return (
      <div data-testid="chart-container-AREA" className="w-full min-w-0">
        <div className="w-full min-w-0" style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
          <AreaChart
            data={categorySeries.data}
            margin={{ top: config.showMarkLabels ? 28 : 16, right: 22, left: 4, bottom: 8 }}
          >
            <CartesianGrid stroke="#E5E7EB" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: "#6B7280" }}
              tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#6B7280" }}
              tickFormatter={(v) =>
                formatTableCalcValue(Number(v), config.tableCalculation, true)
              }
            />
            <Tooltip
              {...CHART_TOOLTIP_PROPS}
              formatter={(value, name) => [
                formatTableCalcValue(Number(value), config.tableCalculation),
                name === "value" ? categorySeries.yField || "Giá trị" : String(name),
              ]}
            />
            {keys.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {showAverage && (
              <ReferenceLine
                y={categorySeries.averageValue}
                stroke="#2563EB"
                strokeDasharray="4 4"
                label={{
                  value: `TB: ${formatTableCalcValue(categorySeries.averageValue, config.tableCalculation, true)}`,
                  position: "insideTopRight",
                  fill: "#2563EB",
                  fontSize: 11,
                }}
              />
            )}
            {hasConstantLine && (
              <ReferenceLine
                y={constantLineVal}
                stroke="#D97706"
                strokeDasharray="4 4"
                label={{
                  value: `Ngưỡng: ${formatTableCalcValue(constantLineVal, config.tableCalculation, true)}`,
                  position: "insideBottomRight",
                  fill: "#D97706",
                  fontSize: 11,
                }}
              />
            )}
            {keys.map((k, idx) => (
              <Area
                key={k}
                type="monotone"
                dataKey={k}
                stackId={keys.length > 1 ? "area" : undefined}
                stroke={PALETTE[idx % PALETTE.length]}
                fill={PALETTE[idx % PALETTE.length]}
                fillOpacity={0.25}
                isAnimationActive={!compact}
                dot={{ r: 3 }}
                activeDot={{
                  r: 6,
                  onClick: (_e, payload) => {
                    const item = (payload as unknown as { payload?: { name?: string } })?.payload;
                    if (item?.name) handleCategoryClick(item.name);
                  },
                }}
              >
                {config.showMarkLabels && (
                  <LabelList
                    dataKey={k}
                    position="top"
                    formatter={(v) =>
                      formatTableCalcValue(Number(v), config.tableCalculation, true)
                    }
                    style={{ fontSize: 10, fill: "#374151" }}
                  />
                )}
              </Area>
            ))}
          </AreaChart>
        </ResponsiveContainer>
        </div>
        {renderQuickMarkButtons(categorySeries.data)}
      </div>
    );
  }

  // 7. BAR (Default - supports both Vertical & Horizontal when swapped)
  const isHoriz = categorySeries.isHorizontal;
  return (
    <div
      data-testid="chart-container-BAR"
      data-layout={isHoriz ? "vertical" : "horizontal"}
      className="w-full min-w-0"
    >
      <div className="w-full min-w-0" style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height={chartHeight} minWidth={0}>
        <BarChart
          layout={isHoriz ? "vertical" : "horizontal"}
          data={categorySeries.data}
          margin={{
            top: !isHoriz && config.showMarkLabels ? 28 : 18,
            right: isHoriz && config.showMarkLabels ? 48 : 24,
            left: 4,
            bottom: 8,
          }}
        >
          <CartesianGrid stroke="#E5E7EB" horizontal={!isHoriz} vertical={isHoriz} />
          {isHoriz ? (
            <>
              <XAxis
                type="number"
                tick={{ fontSize: 11, fill: "#6B7280" }}
                tickFormatter={(v) =>
                  formatTableCalcValue(Number(v), config.tableCalculation, true)
                }
              />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tick={{ fontSize: 11, fill: "#6B7280" }}
                tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "#6B7280" }}
                tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 12)}…` : String(v))}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#6B7280" }}
                tickFormatter={(v) =>
                  formatTableCalcValue(Number(v), config.tableCalculation, true)
                }
              />
            </>
          )}
          <Tooltip
            {...CHART_TOOLTIP_PROPS}
            formatter={(value) => [
              formatTableCalcValue(Number(value), config.tableCalculation),
              categorySeries.yField || "Giá trị",
            ]}
          />
          {showAverage && (
            <ReferenceLine
              y={isHoriz ? undefined : categorySeries.averageValue}
              x={isHoriz ? categorySeries.averageValue : undefined}
              stroke="#2563EB"
              strokeDasharray="4 4"
              label={{
                value: `TB: ${formatTableCalcValue(categorySeries.averageValue, config.tableCalculation, true)}`,
                position: "insideTopRight",
                fill: "#2563EB",
                fontSize: 11,
              }}
            />
          )}
          {hasConstantLine && (
            <ReferenceLine
              y={isHoriz ? undefined : constantLineVal}
              x={isHoriz ? constantLineVal : undefined}
              stroke="#D97706"
              strokeDasharray="4 4"
              label={{
                value: `Ngưỡng: ${formatTableCalcValue(constantLineVal, config.tableCalculation, true)}`,
                position: "insideBottomRight",
                fill: "#D97706",
                fontSize: 11,
              }}
            />
          )}
          <Bar
            dataKey="value"
            radius={isHoriz ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            cursor="pointer"
            isAnimationActive={!compact}
            onClick={(entry) => {
              const clickedName =
                (entry as unknown as { payload?: { name?: unknown }; name?: unknown })?.payload
                  ?.name ?? (entry as unknown as { name?: unknown })?.name;
              if (clickedName) handleCategoryClick(String(clickedName));
            }}
          >
            {config.showMarkLabels ? (
              <LabelList
                dataKey="value"
                position={isHoriz ? "right" : "top"}
                formatter={(v) =>
                  formatTableCalcValue(Number(v), config.tableCalculation, true)
                }
                style={{ fontSize: 10, fill: "#111827", fontWeight: 600 }}
              />
            ) : null}
            {categorySeries.data.map((entry) => {
              const isCrossTarget =
                crossFilter &&
                crossFilter.field === categorySeries.xField &&
                crossFilter.value === String(entry.name);
              const isMax = Number(entry.value) === maxBarValue;
              return (
                <Cell
                  key={String(entry.name)}
                  fill={isCrossTarget || isMax ? "#C62828" : "#1E293B"}
                />
              );
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
      {renderQuickMarkButtons(categorySeries.data)}
    </div>
  );
}
