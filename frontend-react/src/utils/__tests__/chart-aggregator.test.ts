import { describe, expect, it } from "vitest";
import {
  aggregateValues,
  buildCategorySeries,
  buildHighlightTable,
  buildPieSeries,
  buildScatterPoints,
  computeOverallMeasureValue,
  filterDatasetRows,
  formatCompactNumber,
  type SheetChartConfig,
} from "../chart-aggregator";

const SAMPLE_ROWS = [
  { Country: "United Kingdom", Category: "Electronics", Quantity: 100, UnitPrice: 10 },
  { Country: "United Kingdom", Category: "Office", Quantity: 50, UnitPrice: 20 },
  { Country: "Germany", Category: "Electronics", Quantity: 80, UnitPrice: 15 },
  { Country: "France", Category: "Office", Quantity: 60, UnitPrice: 12 },
  { Country: "Spain", Category: "Electronics", Quantity: 40, UnitPrice: 8 },
  { Country: "Italy", Category: "Office", Quantity: 30, UnitPrice: 9 },
  { Country: "Netherlands", Category: "Electronics", Quantity: 20, UnitPrice: 7 },
  { Country: "Belgium", Category: "Office", Quantity: 10, UnitPrice: 5 },
];

describe("chart-aggregator", () => {
  it("supports all 5 aggregation functions (SUM, AVG, COUNT, MIN, MAX)", () => {
    const vals = [10, 20, 30, 40];
    expect(aggregateValues(vals, "SUM")).toBe(100);
    expect(aggregateValues(vals, "AVG")).toBe(25);
    expect(aggregateValues(vals, "COUNT")).toBe(4);
    expect(aggregateValues(vals, "MIN")).toBe(10);
    expect(aggregateValues(vals, "MAX")).toBe(40);
  });

  it("formats compact numbers (12.5K, 1.2M)", () => {
    expect(formatCompactNumber(12500)).toBe("12.5K");
    expect(formatCompactNumber(1200000)).toBe("1.2M");
    expect(formatCompactNumber(85)).toBe("85");
  });

  it("builds category series with color breakdown and preserves order when sortOrder is NONE", () => {
    const config: SheetChartConfig = {
      chartType: "STACKED_BAR",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
      sortOrder: "NONE",
      marks: { color: "Category" },
    };

    const res = buildCategorySeries(SAMPLE_ROWS, config);
    expect(res.data[0].name).toBe("United Kingdom");
    expect(res.data[0].value).toBe(150);
    expect(res.data[0].Electronics).toBe(100);
    expect(res.data[0].Office).toBe(50);
    expect(res.seriesKeys).toEqual(["Electronics", "Office"]);
  });

  it("limits PIE slices to Top 5 + Khác (BUS-VIZ-01)", () => {
    const config: SheetChartConfig = {
      chartType: "PIE",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
    };

    const pie = buildPieSeries(SAMPLE_ROWS, config);
    expect(pie).toHaveLength(6);
    expect(pie[0].name).toBe("United Kingdom");
    expect(pie[5].name).toBe("Khác");
    expect(pie[5].value).toBe(30); // Italy(20?) -> Netherlands(20) + Belgium(10) = 30
  });

  it("builds scatter points when two numeric fields are provided", () => {
    const config: SheetChartConfig = {
      chartType: "SCATTER",
      columns: ["Quantity"],
      rows: ["UnitPrice"],
      aggregation: "SUM",
      marks: { color: "Category", label: "Country" },
    };

    const res = buildScatterPoints(SAMPLE_ROWS, config);
    expect(res.hasTwoNumericAxes).toBe(true);
    expect(res.points).toHaveLength(SAMPLE_ROWS.length);
    expect(res.points[0].x).toBe(100);
    expect(res.points[0].y).toBe(10);
  });

  it("builds highlight table with totals and filters rows by crossFilter", () => {
    const filtered = filterDatasetRows(
      SAMPLE_ROWS,
      {},
      { sourceTileId: "t1", field: "Country", value: "Germany" },
    );
    expect(filtered).toHaveLength(1);

    const table = buildHighlightTable(SAMPLE_ROWS, {
      chartType: "TABLE",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
      analytics: { showTotals: true },
    });
    expect(table.headers).toEqual(["Country", "Quantity"]);
    expect(table.totals.Country).toBe("Tổng cộng");
    expect(table.totals.Quantity).toBe(390);
  });

  it("handles swapped axes (Measure in columns, Dimension in rows) without blanking (HD-GD1-02)", () => {
    const res = buildCategorySeries(SAMPLE_ROWS, {
      chartType: "BAR",
      columns: ["Quantity"],
      rows: ["Country"],
      aggregation: "SUM",
      sortOrder: "DESC",
    });

    expect(res.isHorizontal).toBe(true);
    expect(res.xField).toBe("Country");
    expect(res.yField).toBe("Quantity");
    expect(res.data.length).toBeGreaterThan(0);
    expect(res.data[0]).toEqual({ name: "United Kingdom", value: 150 });
  });

  it("preserves chronological/original order for LINE and AREA even with sortOrder (HD-GD1-04)", () => {
    const timeRows = [
      { Month: "2026-01", Sales: 300 },
      { Month: "2026-02", Sales: 100 },
      { Month: "2026-03", Sales: 200 },
    ];
    const lineRes = buildCategorySeries(timeRows, {
      chartType: "LINE",
      columns: ["Month"],
      rows: ["Sales"],
      aggregation: "SUM",
      sortOrder: "ASC",
    });
    expect(lineRes.data.map((d) => d.name)).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("computes TABLE Totals on raw rows for COUNT and AVG, and highlights numeric columns on Columns shelf (HD-GD1-04)", () => {
    // 8 raw rows across 7 countries: COUNT should total 8 (not 7!), AVG should be 390/8 = 48.75
    const countTable = buildHighlightTable(SAMPLE_ROWS, {
      chartType: "TABLE",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "COUNT",
      analytics: { showTotals: true },
    });
    expect(countTable.totals.Quantity).toBe(8);

    const avgTable = buildHighlightTable(SAMPLE_ROWS, {
      chartType: "TABLE",
      columns: ["Quantity"],
      rows: ["Country"],
      aggregation: "AVG",
      analytics: { showTotals: true },
    });
    expect(avgTable.numericHeaders).toContain("Quantity");
    expect(avgTable.columnRanges.Quantity).toBeDefined();
    expect(avgTable.totals.Quantity).toBe(48.75);
    expect(computeOverallMeasureValue(SAMPLE_ROWS, "Quantity", "AVG")).toBe(48.75);
  });

  it("handles 0-row datasets gracefully across all builders (Stage 3 edge-case)", () => {
    const emptyCat = buildCategorySeries([], {
      chartType: "BAR",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
    });
    expect(emptyCat.data).toEqual([]);
    expect(emptyCat.totalValue).toBe(0);
    expect(emptyCat.averageValue).toBe(0);

    const emptyPie = buildPieSeries([], {
      chartType: "PIE",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
    });
    expect(emptyPie).toEqual([]);

    const emptyScatter = buildScatterPoints([], {
      chartType: "SCATTER",
      columns: ["Quantity"],
      rows: ["UnitPrice"],
      aggregation: "SUM",
    });
    expect(emptyScatter.points).toEqual([]);

    const emptyTable = buildHighlightTable([], {
      chartType: "TABLE",
      columns: ["Country"],
      rows: ["Quantity"],
      aggregation: "SUM",
      analytics: { showTotals: true },
    });
    expect(emptyTable.rows).toEqual([]);
    expect(computeOverallMeasureValue([], "Quantity", "SUM")).toBe(0);
  });

  it("groups PIE slices beyond top 5 into 'Khác' and preserves long labels (Stage 3 edge-case)", () => {
    const rows = [
      { Category: "Danh mục sản phẩm siêu dài 01 - Điện tử tiêu dùng", Sales: 500 },
      { Category: "Cat 2", Sales: 400 },
      { Category: "Cat 3", Sales: 300 },
      { Category: "Cat 4", Sales: 200 },
      { Category: "Cat 5", Sales: 100 },
      { Category: "Cat 6", Sales: 50 },
      { Category: "Cat 7", Sales: 50 },
    ];
    const slices = buildPieSeries(rows, {
      chartType: "PIE",
      columns: ["Category"],
      rows: ["Sales"],
      aggregation: "SUM",
    });
    expect(slices).toHaveLength(6);
    expect(slices[0].name).toBe("Danh mục sản phẩm siêu dài 01 - Điện tử tiêu dùng");
    const other = slices.find((s) => s.name === "Khác");
    expect(other).toBeDefined();
    expect(other!.value).toBe(100);
    const totalPct = slices.reduce((acc, s) => acc + s.percent, 0);
    expect(totalPct).toBeCloseTo(100, 0);
  });

  it("computes Table Calculations PERCENT_OF_TOTAL and RUNNING_TOTAL on charts and tables (Stage 4)", () => {
    const monthly = [
      { Month: "T1", Revenue: 100 },
      { Month: "T2", Revenue: 200 },
      { Month: "T3", Revenue: 100 },
    ];

    const pctSeries = buildCategorySeries(monthly, {
      chartType: "BAR",
      columns: ["Month"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "PERCENT_OF_TOTAL",
    });
    expect(pctSeries.data.map((d) => d.value)).toEqual([25, 50, 25]);

    const runningSeries = buildCategorySeries(monthly, {
      chartType: "LINE",
      columns: ["Month"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
    });
    expect(runningSeries.data.map((d) => d.value)).toEqual([100, 300, 400]);

    const pctTable = buildHighlightTable(monthly, {
      chartType: "TABLE",
      columns: ["Month"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "PERCENT_OF_TOTAL",
      analytics: { showTotals: true },
    });
    expect(pctTable.rows.map((r) => r.Revenue)).toEqual([25, 50, 25]);
    expect(pctTable.totals.Revenue).toBe(100);

    const runningTable = buildHighlightTable(monthly, {
      chartType: "TABLE",
      columns: ["Month"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
      analytics: { showTotals: true },
    });
    expect(runningTable.rows.map((r) => r.Revenue)).toEqual([100, 300, 400]);
    expect(runningTable.totals.Revenue).toBe(400);
  });

  it("ignores RUNNING_TOTAL and PERCENT_OF_TOTAL when computing PIE slice proportions", () => {
    const regional = [
      { Region: "Miền Nam", Revenue: 2018.7 },
      { Region: "Miền Trung", Revenue: 1251 },
      { Region: "Miền Bắc", Revenue: 1220.4 },
    ];
    const basePie = buildPieSeries(regional, {
      chartType: "PIE",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "NONE",
    });
    const runningPie = buildPieSeries(regional, {
      chartType: "PIE",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
    });
    const pctPie = buildPieSeries(regional, {
      chartType: "PIE",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "PERCENT_OF_TOTAL",
    });

    expect(runningPie).toEqual(basePie);
    expect(pctPie).toEqual(basePie);
    expect(basePie.map((s) => s.percent)).toEqual([45, 27.9, 27.2]);
  });
});
