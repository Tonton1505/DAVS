import { describe, expect, it } from "vitest";
import {
  aggregateValues,
  buildCategorySeries,
  buildHighlightTable,
  buildPieSeries,
  buildScatterPoints,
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
});
