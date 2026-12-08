import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SheetChartRenderer from "../SheetChartRenderer";
import WorkbookBottomTabs from "../WorkbookBottomTabs";
import {
  computeKpiTileMetric,
  extractDistinctFilterValues,
  getTileColSpanClass,
  parseSheetConfig,
} from "../../../pages/viewer/dashboard-view-utils";

const SAMPLE_ROWS: Array<Record<string, unknown>> = [
  { Country: "United Kingdom", Category: "Tech", Revenue: 1000, Cost: 400 },
  { Country: "Germany", Category: "Tech", Revenue: 600, Cost: 250 },
  { Country: "France", Category: "Office", Revenue: 500, Cost: 200 },
  { Country: "Spain", Category: "Office", Revenue: 400, Cost: 150 },
  { Country: "Italy", Category: "Furniture", Revenue: 300, Cost: 120 },
  { Country: "Netherlands", Category: "Furniture", Revenue: 200, Cost: 80 },
  { Country: "Belgium", Category: "Tech", Revenue: 100, Cost: 40 },
];

describe("SheetChartRenderer & WorkbookBottomTabs (Contract C)", () => {
  it("renders TABLE with highlight values, totals, sorting, and row click cross-filter", async () => {
    const user = userEvent.setup();
    const onMarkClick = vi.fn();

    render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "TABLE",
          columns: ["Country"],
          rows: ["Revenue"],
          aggregation: "SUM",
          analytics: { showTotals: true },
        }}
        onMarkClick={onMarkClick}
      />,
    );

    expect(screen.getByText("United Kingdom")).toBeInTheDocument();
    expect(screen.getByText("Tổng cộng")).toBeInTheDocument();
    expect(screen.getByText("3.100")).toBeInTheDocument();

    await user.click(screen.getByText("Germany"));
    expect(onMarkClick).toHaveBeenCalledWith("Country", "Germany");
  });

  it("renders empty state when filters match zero rows", () => {
    render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "BAR",
          columns: ["Country"],
          rows: ["Revenue"],
          aggregation: "SUM",
        }}
        crossFilter={{ sourceTileId: "t1", field: "Country", value: "Japan" }}
      />,
    );
    expect(
      screen.getByText("Không có dữ liệu phù hợp với điều kiện lọc hiện tại."),
    ).toBeInTheDocument();
  });

  it("shows guidance for SCATTER with non-numeric axis and STACKED_BAR without color", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "SCATTER",
          columns: ["Country"],
          rows: ["Revenue"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByText(/Biểu đồ phân tán \(Scatter\) cần cả 2 trục/i)).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "STACKED_BAR",
          columns: ["Country"],
          rows: ["Revenue"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByText(/Cần cột phân loại ở ô Color/i)).toBeInTheDocument();
  });

  it("renders quick filter marks for BAR and triggers onMarkClick cleanly without double fire", async () => {
    const user = userEvent.setup();
    const onMarkClick = vi.fn();

    render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "BAR",
          columns: ["Country"],
          rows: ["Revenue"],
          aggregation: "SUM",
          sortOrder: "DESC",
        }}
        onMarkClick={onMarkClick}
      />,
    );

    await user.click(screen.getByRole("button", { name: "United Kingdom" }));
    expect(onMarkClick).toHaveBeenCalledTimes(1);
    expect(onMarkClick).toHaveBeenCalledWith("Country", "United Kingdom");
  });

  it("renders WorkbookBottomTabs in readOnly vs authoring modes", async () => {
    const user = userEvent.setup();
    const onSelectTab = vi.fn();
    const onCreateSheet = vi.fn();

    const { rerender } = render(
      <WorkbookBottomTabs
        workbookId="wb-1"
        activeTab={{ kind: "DASHBOARD", id: "d-1" }}
        dashboards={[{ id: "d-1", name: "Tổng quan" }]}
        sheets={[{ id: "s-1", name: "Sheet 1" }]}
        readOnly
        onSelectTab={onSelectTab}
        onCreateSheet={onCreateSheet}
      />,
    );

    expect(screen.queryByText("Nguồn dữ liệu")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+ Sheet/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Sheet 1/i }));
    expect(onSelectTab).toHaveBeenCalledWith({ kind: "SHEET", id: "s-1" });

    rerender(
      <WorkbookBottomTabs
        workbookId="wb-1"
        activeTab={{ kind: "SHEET", id: "s-1" }}
        dashboards={[{ id: "d-1", name: "Tổng quan" }]}
        sheets={[{ id: "s-1", name: "Sheet 1" }]}
        readOnly={false}
        onSelectTab={onSelectTab}
        onCreateSheet={onCreateSheet}
      />,
    );
    expect(screen.getByText("Nguồn dữ liệu")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Sheet/i }));
    expect(onCreateSheet).toHaveBeenCalledTimes(1);
  });

  it("computes KPI metrics accurately across aggregations and JSON-string configs", () => {
    const sum = computeKpiTileMetric(
      SAMPLE_ROWS,
      {
        id: "k1",
        tileType: "KPI",
        x: 0,
        y: 0,
        width: 4,
        height: 2,
        config: JSON.stringify({ field: "Revenue", aggregation: "SUM", prefix: "$" }) as never,
      },
      { Category: "Tech" },
      null,
    );
    expect(sum.value).toBe(1700);
    expect(sum.formatted).toBe("$1.700");
    expect(sum.rowCount).toBe(3);

    const avg = computeKpiTileMetric(
      SAMPLE_ROWS,
      {
        id: "k2",
        tileType: "KPI",
        x: 0,
        y: 0,
        width: 4,
        height: 2,
        config: { field: "Revenue", aggregation: "AVG" },
      },
      {},
      { sourceTileId: "t1", field: "Category", value: "Office" },
    );
    expect(avg.value).toBe(450);

    expect(getTileColSpanClass(15)).toBe("md:col-span-12");
    expect(getTileColSpanClass(0)).toBe("md:col-span-1");
    expect(extractDistinctFilterValues(SAMPLE_ROWS, "Category")).toEqual([
      "Furniture",
      "Office",
      "Tech",
    ]);
    expect(
      parseSheetConfig({ id: "s1", name: "S1", config: '{"chartType":"PIE"}' }).chartType,
    ).toBe("PIE");
  });
});
