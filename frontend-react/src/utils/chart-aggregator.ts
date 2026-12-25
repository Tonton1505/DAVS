export type ChartType =
  | "BAR"
  | "STACKED_BAR"
  | "LINE"
  | "AREA"
  | "PIE"
  | "SCATTER"
  | "TABLE"
  | "KPI_CARD";
export type AggregationType = "SUM" | "AVG" | "COUNT" | "MIN" | "MAX";
export type TableCalculationType = "NONE" | "PERCENT_OF_TOTAL" | "RUNNING_TOTAL";

export const CHART_TOOLTIP_PROPS = {
  contentStyle: {
    background: "#111827",
    border: 0,
    borderRadius: 8,
    color: "#FFFFFF",
    fontSize: 12,
  },
  itemStyle: {
    color: "#FFFFFF",
  },
  labelStyle: {
    color: "#FFFFFF",
    fontWeight: 600,
  },
} as const;

export interface SheetChartConfig {
  chartType: ChartType;
  columns: string[];
  rows: string[];
  aggregation: AggregationType;
  tableCalculation?: TableCalculationType;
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

export interface CategorySeriesResult {
  data: Array<Record<string, string | number>>;
  seriesKeys: string[];
  xField: string;
  yField: string;
  isHorizontal: boolean;
  averageValue: number;
  totalValue: number;
}

export interface PieSliceItem {
  name: string;
  value: number;
  percent: number;
}

export interface ScatterPointItem {
  x: number;
  y: number;
  size: number;
  color: string;
  label: string;
}

export interface HighlightTableResult {
  headers: string[];
  numericHeaders: string[];
  rows: Array<Record<string, string | number>>;
  columnRanges: Record<string, { min: number; max: number }>;
  totals: Record<string, string | number>;
}

/**
 * Strips optional aggregation/date wrapper like "SUM(Quantity)" -> "Quantity".
 */
export function normalizeFieldName(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^[A-Z_]+\(([^)]+)\)$/i);
  return (match ? match[1] : trimmed).trim();
}

export function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === "string") {
    const cleaned = val.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  }
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return Number(value.toFixed(2)).toString();
}

export function formatFullNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);
}

export function formatTableCalcValue(
  value: number,
  tableCalculation?: TableCalculationType,
  compact = false,
): string {
  if (!Number.isFinite(value)) return tableCalculation === "PERCENT_OF_TOTAL" ? "0%" : "0";
  if (tableCalculation === "PERCENT_OF_TOTAL") {
    const formatted = compact
      ? Number(value.toFixed(1)).toString()
      : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);
    return `${formatted}%`;
  }
  return compact ? formatCompactNumber(value) : formatFullNumber(value);
}

export function aggregateValues(values: number[], aggregation: AggregationType): number {
  if (aggregation === "COUNT") {
    return values.length;
  }
  if (values.length === 0) return 0;
  switch (aggregation) {
    case "AVG":
      return Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2));
    case "MIN":
      return Math.min(...values);
    case "MAX":
      return Math.max(...values);
    case "SUM":
    default:
      return Number(values.reduce((sum, v) => sum + v, 0).toFixed(2));
  }
}

export function filterDatasetRows(
  rows: Array<Record<string, unknown>>,
  config: Pick<SheetChartConfig, "filters">,
  crossFilter?: CrossFilterState | null,
  globalFilters?: Record<string, string>,
): Array<Record<string, unknown>> {
  let result = rows;

  if (config.filters && config.filters.length > 0) {
    result = result.filter((row) =>
      config.filters!.every((f) => {
        if (!f.values || f.values.length === 0) return true;
        const cell = String(row[f.field] ?? "");
        return f.values.includes(cell);
      }),
    );
  }

  if (globalFilters) {
    const activeGlobals = Object.entries(globalFilters).filter(
      ([, v]) => v && v !== "ALL" && v !== "Tất cả",
    );
    if (activeGlobals.length > 0) {
      result = result.filter((row) =>
        activeGlobals.every(([k, v]) => String(row[k] ?? "") === v),
      );
    }
  }

  if (crossFilter && crossFilter.field && crossFilter.value) {
    result = result.filter(
      (row) => String(row[crossFilter.field] ?? "") === crossFilter.value,
    );
  }

  return result;
}

export function isNumericColumn(rows: Array<Record<string, unknown>>, fieldName: string): boolean {
  if (!fieldName || rows.length === 0) return false;
  let seenValue = false;
  for (let i = 0; i < Math.min(rows.length, 50); i++) {
    const val = rows[i][fieldName];
    if (val === null || val === undefined || val === "") continue;
    seenValue = true;
    if (toFiniteNumber(val) === null) return false;
  }
  return seenValue;
}

export function computeOverallMeasureValue(
  rows: Array<Record<string, unknown>>,
  measureField: string,
  aggregation: AggregationType,
): number {
  const field = normalizeFieldName(measureField);
  if (!field || rows.length === 0) return 0;
  const vals: number[] = [];
  for (const r of rows) {
    const num = toFiniteNumber(r[field]);
    if (num !== null) {
      vals.push(num);
    } else if (aggregation === "COUNT" && r[field] !== null && r[field] !== undefined && r[field] !== "") {
      vals.push(1);
    }
  }
  return aggregateValues(vals, aggregation);
}

export function buildCategorySeries(
  rows: Array<Record<string, unknown>>,
  config: SheetChartConfig,
): CategorySeriesResult {
  const col0 = normalizeFieldName(config.columns[0] ?? "");
  const row0 = normalizeFieldName(config.rows[0] ?? "");
  const col0IsNum = isNumericColumn(rows, col0);
  const row0IsNum = isNumericColumn(rows, row0);

  // HD-GD1-02: Detect swapped axes (Measure in columns, Dimension in rows)
  const isHorizontal = Boolean(col0 && col0IsNum && (!row0 || !row0IsNum));
  const xField = isHorizontal ? row0 : col0;
  const yField = isHorizontal ? col0 : row0;
  const colorField = config.marks?.color ? normalizeFieldName(config.marks.color) : "";

  if (!yField || rows.length === 0) {
    return {
      data: [],
      seriesKeys: [],
      xField,
      yField,
      isHorizontal,
      averageValue: 0,
      totalValue: 0,
    };
  }

  const categoryOrder: string[] = [];
  const buckets = new Map<string, number[]>();
  const colorBuckets = new Map<string, Map<string, number[]>>();
  const seriesKeySet = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cat = xField ? String(row[xField] ?? "(Trống)") : "Tổng";
    const num = toFiniteNumber(row[yField]);
    const numericVal = num ?? (config.aggregation === "COUNT" ? 1 : null);
    if (numericVal === null) continue;

    if (!buckets.has(cat)) {
      buckets.set(cat, []);
      categoryOrder.push(cat);
    }
    buckets.get(cat)!.push(numericVal);

    if (colorField) {
      const seriesKey = String(row[colorField] ?? "(Khác)");
      seriesKeySet.add(seriesKey);
      if (!colorBuckets.has(cat)) {
        colorBuckets.set(cat, new Map());
      }
      const mapForCat = colorBuckets.get(cat)!;
      if (!mapForCat.has(seriesKey)) {
        mapForCat.set(seriesKey, []);
      }
      mapForCat.get(seriesKey)!.push(numericVal);
    }
  }

  const seriesKeys = Array.from(seriesKeySet);
  const data: Array<Record<string, string | number>> = categoryOrder.map((cat) => {
    const totalForCat = aggregateValues(buckets.get(cat) ?? [], config.aggregation);
    const point: Record<string, string | number> = {
      name: cat,
      value: totalForCat,
    };
    if (colorField) {
      const mapForCat = colorBuckets.get(cat);
      for (const sk of seriesKeys) {
        point[sk] = aggregateValues(mapForCat?.get(sk) ?? [], config.aggregation);
      }
    }
    return point;
  });

  // HD-GD1-04: Preserve chronological/original order for LINE & AREA charts
  const sortOrder = config.sortOrder ?? "NONE";
  if (config.chartType !== "LINE" && config.chartType !== "AREA") {
    if (sortOrder === "ASC") {
      data.sort((a, b) => Number(a.value) - Number(b.value));
    } else if (sortOrder === "DESC") {
      data.sort((a, b) => Number(b.value) - Number(a.value));
    }
  }

  // Stage 4 Table Calculations: PERCENT_OF_TOTAL (% of Total) & RUNNING_TOTAL (Cumulative)
  const tableCalc: TableCalculationType = config.tableCalculation ?? "NONE";
  if (tableCalc === "PERCENT_OF_TOTAL" && data.length > 0) {
    const grandTotal = data.reduce((acc, d) => acc + Math.abs(Number(d.value)), 0);
    for (const point of data) {
      point.value = grandTotal > 0 ? Number(((Number(point.value) / grandTotal) * 100).toFixed(2)) : 0;
      for (const sk of seriesKeys) {
        const skVal = Number(point[sk] ?? 0);
        point[sk] = grandTotal > 0 ? Number(((skVal / grandTotal) * 100).toFixed(2)) : 0;
      }
    }
  } else if (tableCalc === "RUNNING_TOTAL" && data.length > 0) {
    let runningValue = 0;
    const runningSeries: Record<string, number> = {};
    for (const sk of seriesKeys) {
      runningSeries[sk] = 0;
    }
    for (const point of data) {
      runningValue = Number((runningValue + Number(point.value)).toFixed(2));
      point.value = runningValue;
      for (const sk of seriesKeys) {
        runningSeries[sk] = Number((runningSeries[sk] + Number(point[sk] ?? 0)).toFixed(2));
        point[sk] = runningSeries[sk];
      }
    }
  }

  const values = data.map((d) => Number(d.value));
  const totalValue = Number(values.reduce((acc, v) => acc + v, 0).toFixed(2));
  const averageValue = values.length > 0 ? Number((totalValue / values.length).toFixed(2)) : 0;

  return {
    data,
    seriesKeys,
    xField,
    yField,
    isHorizontal,
    averageValue,
    totalValue,
  };
}

/**
 * Aggregates and limits Pie slices to Top 5 + "Khác" (BUS-VIZ-01).
 */
export function buildPieSeries(
  rows: Array<Record<string, unknown>>,
  config: SheetChartConfig,
): PieSliceItem[] {
  const effectiveCols =
    config.columns.length > 0
      ? config.columns
      : config.marks?.color
        ? [config.marks.color]
        : [];
  const base = buildCategorySeries(rows, {
    ...config,
    columns: effectiveCols,
    sortOrder: "DESC",
    tableCalculation: "NONE",
  });

  const positive = base.data
    .map((d) => ({ name: String(d.name), value: Math.max(0, Number(d.value)) }))
    .filter((d) => d.value > 0);

  if (positive.length === 0) return [];

  const grandTotal = positive.reduce((acc, d) => acc + d.value, 0);
  if (positive.length <= 6) {
    return positive.map((d) => ({
      name: d.name,
      value: Number(d.value.toFixed(2)),
      percent: grandTotal > 0 ? Number(((d.value / grandTotal) * 100).toFixed(1)) : 0,
    }));
  }

  const topFive = positive.slice(0, 5);
  const othersSum = positive.slice(5).reduce((acc, d) => acc + d.value, 0);
  return [
    ...topFive.map((d) => ({
      name: d.name,
      value: Number(d.value.toFixed(2)),
      percent: grandTotal > 0 ? Number(((d.value / grandTotal) * 100).toFixed(1)) : 0,
    })),
    {
      name: "Khác",
      value: Number(othersSum.toFixed(2)),
      percent: grandTotal > 0 ? Number(((othersSum / grandTotal) * 100).toFixed(1)) : 0,
    },
  ];
}

/**
 * Formats a Recharts Pie slice label safely without double-multiplying 0–100 percentages.
 * `buildPieSeries` stores `percent` on a 0–100 scale, which Recharts v3 forwards into the
 * label callback alongside `payload.percent`.
 */
export function formatPieSliceLabel(
  entry: { name?: unknown; percent?: number; payload?: Partial<PieSliceItem> },
  compact = false,
): string {
  const payloadPct = entry.payload?.percent;
  let pct: number;
  if (typeof payloadPct === "number" && Number.isFinite(payloadPct)) {
    pct = payloadPct;
  } else if (typeof entry.percent === "number" && Number.isFinite(entry.percent)) {
    pct = entry.percent <= 1 ? entry.percent * 100 : entry.percent;
  } else {
    pct = 0;
  }
  const pctText = `${pct.toFixed(1)}%`;
  if (compact) {
    return pctText;
  }
  const rawName = String(entry.name ?? "").trim();
  const displayName = rawName.length > 18 ? `${rawName.slice(0, 16)}…` : rawName;
  return displayName ? `${displayName} (${pctText})` : pctText;
}

export function buildScatterPoints(
  rows: Array<Record<string, unknown>>,
  config: SheetChartConfig,
): { points: ScatterPointItem[]; xField: string; yField: string; hasTwoNumericAxes: boolean } {
  const xField = normalizeFieldName(config.columns[0] ?? "");
  const yField = normalizeFieldName(config.rows[0] ?? "");
  const sizeField = config.marks?.size ? normalizeFieldName(config.marks.size) : "";
  const colorField = config.marks?.color ? normalizeFieldName(config.marks.color) : "";
  const labelField = config.marks?.label
    ? normalizeFieldName(config.marks.label)
    : config.marks?.detail
      ? normalizeFieldName(config.marks.detail)
      : "";

  if (!xField || !yField || xField === yField) {
    return { points: [], xField, yField, hasTwoNumericAxes: false };
  }

  const points: ScatterPointItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const x = toFiniteNumber(row[xField]);
    const y = toFiniteNumber(row[yField]);
    if (x === null || y === null) continue;
    const sizeNum = sizeField ? (toFiniteNumber(row[sizeField]) ?? 1) : 1;
    const color = colorField ? String(row[colorField] ?? "Mặc định") : "Mặc định";
    const label = labelField ? String(row[labelField] ?? `#${i + 1}`) : `#${i + 1}`;
    points.push({ x, y, size: Math.max(1, sizeNum), color, label });
  }

  return {
    points,
    xField,
    yField,
    hasTwoNumericAxes: points.length > 0,
  };
}

export function buildHighlightTable(
  rows: Array<Record<string, unknown>>,
  config: SheetChartConfig,
): HighlightTableResult {
  const colFields = config.columns.map(normalizeFieldName).filter(Boolean);
  const rowFields = config.rows.map(normalizeFieldName).filter(Boolean);
  const headers = Array.from(new Set([...colFields, ...rowFields]));

  if (headers.length === 0 || rows.length === 0) {
    return { headers, numericHeaders: [], rows: [], columnRanges: {}, totals: {} };
  }

  // HD-GD1-04: Detect numeric headers across ALL headers (both columns & rows)
  const numericHeaders = headers.filter((h) => isNumericColumn(rows, h));
  const groupKeys = headers.filter((h) => !numericHeaders.includes(h));

  // Collect raw ungrouped values per numeric header for accurate Totals row
  const rawNumericValues: Record<string, number[]> = {};
  for (const n of numericHeaders) {
    rawNumericValues[n] = [];
    for (const r of rows) {
      const val = toFiniteNumber(r[n]);
      if (val !== null) {
        rawNumericValues[n].push(val);
      } else if (config.aggregation === "COUNT" && r[n] !== null && r[n] !== undefined && r[n] !== "") {
        rawNumericValues[n].push(1);
      }
    }
  }

  let tableRows: Array<Record<string, string | number>>;
  if (groupKeys.length > 0 && numericHeaders.length > 0) {
    const grouped = new Map<string, { dims: Record<string, string>; nums: Record<string, number[]> }>();
    for (const r of rows) {
      const key = groupKeys.map((g) => String(r[g] ?? "")).join("||");
      if (!grouped.has(key)) {
        const dims: Record<string, string> = {};
        for (const g of groupKeys) dims[g] = String(r[g] ?? "(Trống)");
        const nums: Record<string, number[]> = {};
        for (const n of numericHeaders) nums[n] = [];
        grouped.set(key, { dims, nums });
      }
      const entry = grouped.get(key)!;
      for (const n of numericHeaders) {
        const val = toFiniteNumber(r[n]);
        if (val !== null) {
          entry.nums[n].push(val);
        } else if (config.aggregation === "COUNT" && r[n] !== null && r[n] !== undefined && r[n] !== "") {
          entry.nums[n].push(1);
        }
      }
    }
    tableRows = Array.from(grouped.values()).map((entry) => {
      const out: Record<string, string | number> = { ...entry.dims };
      for (const n of numericHeaders) {
        out[n] = aggregateValues(entry.nums[n], config.aggregation);
      }
      return out;
    });
  } else {
    tableRows = rows.slice(0, 200).map((r) => {
      const out: Record<string, string | number> = {};
      for (const h of headers) {
        const num = toFiniteNumber(r[h]);
        out[h] = num !== null ? num : String(r[h] ?? "");
      }
      return out;
    });
  }

  const sortOrder = config.sortOrder ?? "NONE";
  const primaryNum = numericHeaders[0];
  if (primaryNum && sortOrder !== "NONE") {
    tableRows.sort((a, b) =>
      sortOrder === "ASC"
        ? Number(a[primaryNum]) - Number(b[primaryNum])
        : Number(b[primaryNum]) - Number(a[primaryNum]),
    );
  }

  const tableCalc: TableCalculationType = config.tableCalculation ?? "NONE";
  if (tableCalc === "PERCENT_OF_TOTAL" && tableRows.length > 0) {
    for (const h of numericHeaders) {
      const colTotal = tableRows.reduce((acc, r) => acc + Math.abs(Number(r[h] ?? 0)), 0);
      for (const r of tableRows) {
        r[h] = colTotal > 0 ? Number(((Number(r[h] ?? 0) / colTotal) * 100).toFixed(2)) : 0;
      }
    }
  } else if (tableCalc === "RUNNING_TOTAL" && tableRows.length > 0) {
    for (const h of numericHeaders) {
      let running = 0;
      for (const r of tableRows) {
        running = Number((running + Number(r[h] ?? 0)).toFixed(2));
        r[h] = running;
      }
    }
  }

  const columnRanges: Record<string, { min: number; max: number }> = {};
  const totals: Record<string, string | number> = {};
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (numericHeaders.includes(h)) {
      const vals = tableRows.map((r) => Number(r[h])).filter((v) => Number.isFinite(v));
      columnRanges[h] = {
        min: vals.length > 0 ? Math.min(...vals) : 0,
        max: vals.length > 0 ? Math.max(...vals) : 0,
      };
      if (tableCalc === "PERCENT_OF_TOTAL") {
        totals[h] = vals.length > 0 ? 100 : 0;
      } else if (tableCalc === "RUNNING_TOTAL") {
        totals[h] = vals.length > 0 ? vals[vals.length - 1] : 0;
      } else {
        // Compute Totals directly on raw ungrouped values (COUNT = total rows, AVG = true overall avg)
        const rawVals = rawNumericValues[h] ?? vals;
        totals[h] = aggregateValues(rawVals, config.aggregation);
      }
    } else {
      totals[h] = i === 0 ? "Tổng cộng" : "";
    }
  }

  return { headers, numericHeaders, rows: tableRows, columnRanges, totals };
}
