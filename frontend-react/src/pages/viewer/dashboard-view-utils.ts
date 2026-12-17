import type {
  AggregationType,
  ChartType,
  CrossFilterState,
  SheetChartConfig,
} from "../../components/viz/SheetChartRenderer";
import type { DashboardViewSheetDto, DashboardViewTileDto } from "../../services/dashboard.service";

const VALID_CHART_TYPES: ReadonlySet<string> = new Set([
  "BAR",
  "STACKED_BAR",
  "LINE",
  "AREA",
  "PIE",
  "SCATTER",
  "TABLE",
  "KPI_CARD",
]);

const VALID_AGGREGATIONS: ReadonlySet<string> = new Set(["SUM", "AVG", "COUNT", "MIN", "MAX"]);

const COL_SPAN_CLASSES: Record<number, string> = {
  1: "md:col-span-1",
  2: "md:col-span-2",
  3: "md:col-span-3",
  4: "md:col-span-4",
  5: "md:col-span-5",
  6: "md:col-span-6",
  7: "md:col-span-7",
  8: "md:col-span-8",
  9: "md:col-span-9",
  10: "md:col-span-10",
  11: "md:col-span-11",
  12: "md:col-span-12",
};

export function getTileColSpanClass(width?: number | null): string {
  const clamped = Math.max(1, Math.min(12, Math.round(width ?? 6)));
  return COL_SPAN_CLASSES[clamped] ?? "md:col-span-6";
}

export function sortTilesByLayout(tiles: DashboardViewTileDto[]): DashboardViewTileDto[] {
  return [...tiles].sort((a, b) => {
    const dy = (a.y ?? 0) - (b.y ?? 0);
    if (dy !== 0) return dy;
    return (a.x ?? 0) - (b.x ?? 0);
  });
}

export function parseSheetConfig(sheet?: DashboardViewSheetDto | null): SheetChartConfig {
  let raw: Record<string, unknown> = {};
  const candidate = sheet?.config ?? sheet?.definition;
  if (typeof candidate === "string") {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object") {
        raw = parsed as Record<string, unknown>;
      }
    } catch {
      raw = {};
    }
  } else if (candidate && typeof candidate === "object") {
    raw = candidate as Record<string, unknown>;
  }

  const normalizedChartType = String(raw.chartType ?? sheet?.chartType ?? "BAR")
    .trim()
    .toUpperCase();
  const rawChartType = normalizedChartType === "KPI" ? "KPI_CARD" : normalizedChartType;
  const chartType: ChartType = VALID_CHART_TYPES.has(rawChartType)
    ? (rawChartType as ChartType)
    : "BAR";

  const rawAgg = String(raw.aggregation ?? "SUM")
    .trim()
    .toUpperCase();
  const aggregation: AggregationType = VALID_AGGREGATIONS.has(rawAgg)
    ? (rawAgg as AggregationType)
    : "SUM";

  const toStringArray = (val: unknown): string[] =>
    Array.isArray(val) ? val.map((item) => String(item)).filter(Boolean) : [];

  const rawSort = String(raw.sortOrder ?? "NONE")
    .trim()
    .toUpperCase();
  const sortOrder =
    rawSort === "ASC" || rawSort === "DESC" || rawSort === "NONE" ? rawSort : "NONE";
  const rawTableCalc = String(raw.tableCalculation ?? "NONE")
    .trim()
    .toUpperCase();
  const tableCalculation =
    rawTableCalc === "PERCENT_OF_TOTAL" || rawTableCalc === "RUNNING_TOTAL"
      ? rawTableCalc
      : "NONE";

  return {
    chartType,
    columns: toStringArray(raw.columns ?? raw.dimensions),
    rows: toStringArray(raw.rows ?? raw.measures),
    aggregation,
    tableCalculation,
    sortOrder,
    showMarkLabels: Boolean(raw.showMarkLabels),
    marks:
      raw.marks && typeof raw.marks === "object"
        ? (raw.marks as SheetChartConfig["marks"])
        : undefined,
    filters: Array.isArray(raw.filters) ? (raw.filters as SheetChartConfig["filters"]) : undefined,
    analytics:
      raw.analytics && typeof raw.analytics === "object"
        ? (raw.analytics as SheetChartConfig["analytics"])
        : undefined,
  };
}

export function filterDatasetRows(
  rows: Array<Record<string, unknown>>,
  globalFilters: Record<string, string>,
  crossFilter: CrossFilterState | null,
): Array<Record<string, unknown>> {
  return rows.filter((row) => {
    for (const [field, expected] of Object.entries(globalFilters)) {
      if (!expected || expected === "ALL") continue;
      if (String(row[field] ?? "") !== expected) return false;
    }
    if (crossFilter && crossFilter.field && crossFilter.value) {
      if (String(row[crossFilter.field] ?? "") !== crossFilter.value) return false;
    }
    return true;
  });
}

export function normalizeTileConfig(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function computeKpiTileMetric(
  rows: Array<Record<string, unknown>>,
  tile: DashboardViewTileDto,
  globalFilters: Record<string, string>,
  crossFilter: CrossFilterState | null,
): {
  value: number;
  formatted: string;
  aggregation: AggregationType;
  field: string;
  rowCount: number;
} {
  const cfg = normalizeTileConfig(tile.config);
  const field = String(cfg.measure ?? cfg.field ?? cfg.column ?? "");
  const rawAgg = String(cfg.aggregation ?? "SUM")
    .trim()
    .toUpperCase();
  const aggregation: AggregationType = VALID_AGGREGATIONS.has(rawAgg)
    ? (rawAgg as AggregationType)
    : "SUM";
  const prefix = typeof cfg.prefix === "string" ? cfg.prefix : "";
  const suffix = typeof cfg.suffix === "string" ? cfg.suffix : "";

  const activeRows = filterDatasetRows(rows, globalFilters, crossFilter);
  if (aggregation === "COUNT") {
    const count = field
      ? activeRows.filter((r) => r[field] != null && String(r[field]).trim() !== "").length
      : activeRows.length;
    return {
      value: count,
      formatted: `${prefix}${count.toLocaleString("vi-VN")}${suffix}`,
      aggregation,
      field,
      rowCount: activeRows.length,
    };
  }

  const nums: number[] = [];
  for (const r of activeRows) {
    const raw = field ? r[field] : undefined;
    const n =
      typeof raw === "number"
        ? raw
        : typeof raw === "string"
          ? Number(raw.trim().replace(/,/g, ""))
          : NaN;
    if (Number.isFinite(n)) nums.push(n);
  }

  let value = 0;
  if (nums.length > 0) {
    switch (aggregation) {
      case "AVG":
        value = nums.reduce((a, b) => a + b, 0) / nums.length;
        break;
      case "MIN":
        value = Math.min(...nums);
        break;
      case "MAX":
        value = Math.max(...nums);
        break;
      case "SUM":
      default:
        value = nums.reduce((a, b) => a + b, 0);
        break;
    }
  }

  const formattedNum = value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  return {
    value,
    formatted: `${prefix}${formattedNum}${suffix}`,
    aggregation,
    field,
    rowCount: activeRows.length,
  };
}

export function extractDistinctFilterValues(
  rows: Array<Record<string, unknown>>,
  field: string,
): string[] {
  if (!field) return [];
  const unique = new Set<string>();
  for (const row of rows) {
    const val = String(row[field] ?? "").trim();
    if (val) unique.add(val);
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b, "vi"));
}
