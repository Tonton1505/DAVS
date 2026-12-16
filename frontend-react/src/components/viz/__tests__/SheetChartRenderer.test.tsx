import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SheetChartRenderer from "../SheetChartRenderer";
import { CHART_TOOLTIP_PROPS, formatPieSliceLabel } from "../../../utils/chart-aggregator";

const ROWS = [
  { Country: "United Kingdom", Category: "Electronics", Quantity: 120, UnitPrice: 10 },
  { Country: "Germany", Category: "Office", Quantity: 90, UnitPrice: 14 },
  { Country: "France", Category: "Electronics", Quantity: 70, UnitPrice: 12 },
  { Country: "Spain", Category: "Office", Quantity: 50, UnitPrice: 9 },
  { Country: "Italy", Category: "Electronics", Quantity: 30, UnitPrice: 8 },
  { Country: "Belgium", Category: "Office", Quantity: 20, UnitPrice: 6 },
  { Country: "Portugal", Category: "Electronics", Quantity: 10, UnitPrice: 5 },
];

describe("SheetChartRenderer (Contract C - 7 Chart Types)", () => {
  it("renders BAR, LINE, AREA, PIE, and TABLE charts", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "BAR",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "LINE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "AVG",
          analytics: { showAverageLine: true, constantLine: 50 },
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-LINE")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "AREA",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-AREA")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "PIE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "TABLE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          analytics: { showTotals: true },
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-TABLE")).toBeInTheDocument();
    expect(screen.getByText("Tổng cộng")).toBeInTheDocument();

    fireEvent.click(screen.getByText("United Kingdom"));
  });

  it("shows guidance on STACKED_BAR when marks.color is missing and renders when provided", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "STACKED_BAR",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByText(/Color \(Màu\)/i)).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "STACKED_BAR",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          marks: { color: "Category" },
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-STACKED_BAR")).toBeInTheDocument();
  });

  it("shows guidance on SCATTER when missing 2nd numeric axis and renders when valid", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "SCATTER",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByText(/cần 2 trường số khác nhau/i)).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "SCATTER",
          columns: ["Quantity"],
          rows: ["UnitPrice"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-SCATTER")).toBeInTheDocument();
  });

  it("calls onMarkClick when clicking a table dimension cell", () => {
    const onMarkClick = vi.fn();
    render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "TABLE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
        onMarkClick={onMarkClick}
      />,
    );

    fireEvent.click(screen.getByText("Germany"));
    expect(onMarkClick).toHaveBeenCalledWith("Country", "Germany");
  });

  it("renders horizontal BAR layout when Measure is in columns and Dimension is in rows (HD-GD1-02)", () => {
    render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "BAR",
          columns: ["Quantity"],
          rows: ["Country"],
          aggregation: "SUM",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-BAR")).toHaveAttribute("data-layout", "vertical");
  });

  it("renders PIE, STACKED_BAR, and AREA cleanly with showMarkLabels enabled (HD-GD1-03, HD-GD1-07)", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "PIE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "STACKED_BAR",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          showMarkLabels: true,
          marks: { color: "Category" },
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-STACKED_BAR")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "AREA",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-AREA")).toBeInTheDocument();
  });

  it("formats PIE slice labels without multiplying 0–100 percent twice (UAT-01)", () => {
    expect(
      formatPieSliceLabel(
        {
          name: "Office Supplies",
          percent: 54.7,
          payload: { name: "Office Supplies", value: 547, percent: 54.7 },
        },
        false,
      ),
    ).toBe("Office Supplies (54.7%)");

    expect(
      formatPieSliceLabel(
        {
          name: "Office Supplies",
          percent: 54.7,
          payload: { name: "Office Supplies", value: 547, percent: 54.7 },
        },
        true,
      ),
    ).toBe("54.7%");

    // Tiny slice under 1% stored in 0–100 scale stays 0.5% (not 50.0%)
    expect(
      formatPieSliceLabel(
        {
          name: "Tiny",
          percent: 0.5,
          payload: { name: "Tiny", value: 5, percent: 0.5 },
        },
        false,
      ),
    ).toBe("Tiny (0.5%)");

    // Legacy 0–1 Recharts fraction without payload.percent scales properly to %
    expect(formatPieSliceLabel({ name: "Electronics", percent: 0.35 }, false)).toBe(
      "Electronics (35.0%)",
    );
  });

  it("renders clean empty states on 0-row datasets for BAR, PIE, and TABLE (Stage 3 edge-case)", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={[]}
        config={{
          chartType: "BAR",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-empty-BAR")).toHaveTextContent(/Chưa có dữ liệu nguồn/i);

    rerender(
      <SheetChartRenderer
        rows={[]}
        config={{
          chartType: "PIE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-empty-PIE")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={[]}
        config={{
          chartType: "TABLE",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-empty-TABLE")).toBeInTheDocument();
  });

  it("truncates long column headers & cell values in TABLE while exposing full text via title tooltip (Stage 3 edge-case)", () => {
    const longHeader = "Tên_cột_phân_tích_doanh_số_cực_kỳ_dài_2026";
    const longValue = "Giá trị danh mục sản phẩm xuất khẩu đặc biệt khu vực Đông Nam Á";
    render(
      <SheetChartRenderer
        rows={[{ [longHeader]: longValue, Quantity: 1200 }]}
        config={{
          chartType: "TABLE",
          columns: [longHeader],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );

    const headerEl = screen.getByTitle(`${longHeader} — Bấm để sắp xếp`);
    expect(headerEl).toBeInTheDocument();

    const cellEl = screen.getByTitle(longValue);
    expect(cellEl).toBeInTheDocument();
    expect(cellEl).toHaveClass("truncate");
  });

  it("renders KPI_CARD with primary aggregated metric, breakdown bars, and compact Dashboard mode (Stage 4 Tuesday)", () => {
    const onMarkClick = vi.fn();
    const { rerender } = render(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "KPI_CARD",
          columns: [],
          rows: ["Quantity"],
          aggregation: "SUM",
          analytics: { constantLine: 300 },
        }}
      />,
    );

    // Total Quantity in ROWS = 120 + 90 + 70 + 50 + 30 + 20 + 10 = 390
    expect(screen.getByTestId("chart-container-KPI_CARD")).toBeInTheDocument();
    expect(screen.getByTestId("kpi-card-primary-value")).toHaveTextContent("390");
    expect(screen.getByText("MIN")).toBeInTheDocument();
    expect(screen.getByText("MAX")).toBeInTheDocument();
    expect(screen.getByText(/Đạt \/ Vượt ngưỡng/i)).toBeInTheDocument();

    // With Dimension on columns + compact Dashboard mode + cross-filter click
    rerender(
      <SheetChartRenderer
        rows={ROWS}
        compact
        onMarkClick={onMarkClick}
        config={{
          chartType: "KPI_CARD",
          columns: ["Country"],
          rows: ["Quantity"],
          aggregation: "SUM",
        }}
      />,
    );

    expect(screen.getByText(/Top theo Country/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText("United Kingdom"));
    expect(onMarkClick).toHaveBeenCalledWith("Country", "United Kingdom");

    // Empty shelves guidance
    rerender(
      <SheetChartRenderer
        rows={ROWS}
        config={{
          chartType: "KPI_CARD",
          columns: [],
          rows: [],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-no-fields-KPI_CARD")).toBeInTheDocument();
  });

  it("exposes high-contrast white tooltip itemStyle and labelStyle on dark #111827 background", () => {
    expect(CHART_TOOLTIP_PROPS.contentStyle.background).toBe("#111827");
    expect(CHART_TOOLTIP_PROPS.contentStyle.color).toBe("#FFFFFF");
    expect(CHART_TOOLTIP_PROPS.itemStyle.color).toBe("#FFFFFF");
    expect(CHART_TOOLTIP_PROPS.labelStyle.color).toBe("#FFFFFF");
  });
});
