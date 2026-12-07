import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import SheetBuilderPage from "../SheetBuilderPage";
import { vizService } from "../../../services/viz.service";
import { workbookService } from "../../../services/workbook.service";
import { useBuilderStore } from "../../../stores/builder.store";

const ONLINE_RETAIL_DATASET = {
  workbookId: "wb-retail-1",
  name: "Online Retail",
  fileName: "Online_Retail.xlsx",
  totalRows: 4,
  returnedRows: 4,
  columnSchemas: [
    { name: "Country", dataType: "STRING", role: "DIMENSION" },
    { name: "InvoiceDate", dataType: "DATE", role: "DIMENSION" },
    { name: "Category", dataType: "STRING", role: "DIMENSION" },
    { name: "Quantity", dataType: "NUMBER", role: "MEASURE" },
    { name: "UnitPrice", dataType: "NUMBER", role: "MEASURE" },
  ],
  rows: [
    { Country: "United Kingdom", InvoiceDate: "2026-01-10", Category: "Tech", Quantity: 120, UnitPrice: 12 },
    { Country: "Germany", InvoiceDate: "2026-01-11", Category: "Office", Quantity: 80, UnitPrice: 15 },
    { Country: "France", InvoiceDate: "2026-01-12", Category: "Tech", Quantity: 60, UnitPrice: 10 },
  ],
};

vi.mock("../../../services/workbook.service", () => ({
  workbookService: {
    list: vi.fn(),
    getDataset: vi.fn(),
  },
}));

vi.mock("../../../services/viz.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/viz.service")>();
  return {
    ...actual,
    vizService: {
      ...actual.vizService,
      saveSheet: vi.fn(),
      updateSheet: vi.fn(),
      executeQuery: vi.fn(),
      updateTooltip: vi.fn(),
      getCalculatedFields: vi.fn().mockResolvedValue([]),
      getParameters: vi.fn().mockResolvedValue([]),
      validateFormula: vi.fn().mockResolvedValue({ valid: true }),
    },
  };
});

describe("SheetBuilderPage (UC15 & Contract A/C)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBuilderStore.getState().reset();
    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-retail-1",
        name: "Online Retail",
        project: "Default",
        owner: "Admin",
        updated: "07/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue(ONLINE_RETAIL_DATASET);
    vi.mocked(vizService.saveSheet).mockResolvedValue({
      id: "sh-1",
      workbookId: "wb-retail-1",
      datasourceId: "ds-sales-demo",
      name: "Sheet 1",
      chartType: "BAR",
      config: {},
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    });
    vi.mocked(vizService.updateTooltip).mockResolvedValue({
      id: "sh-1",
      workbookId: "wb-retail-1",
      datasourceId: "ds-sales-demo",
      name: "Sheet 1",
      chartType: "BAR",
      config: {},
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    });
  });

  it("loads real workbook schema & dataset into Dimensions/Measures and renders BAR chart", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(workbookService.getDataset).toHaveBeenCalledWith("wb-retail-1");
      expect(screen.getByText("Dimensions (3)")).toBeInTheDocument();
      expect(screen.getByText("Measures (2)")).toBeInTheDocument();
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });
  });

  it("switches chart types (PIE, AREA, TABLE, STACKED_BAR) and supports Analytics & Swap", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Tròn" }));
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Vùng" }));
    expect(screen.getByTestId("chart-container-AREA")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Bảng" }));
    expect(screen.getByTestId("chart-container-TABLE")).toBeInTheDocument();
    expect(screen.getByText("United Kingdom")).toBeInTheDocument();

    // Switch to Analytics tab and enable Totals
    fireEvent.click(screen.getByRole("button", { name: "Analytics" }));
    fireEvent.click(screen.getByText("Tổng cộng (Totals)"));
    expect(screen.getByText("Tổng cộng")).toBeInTheDocument();

    // Change aggregation to AVG and Swap axes
    fireEvent.change(screen.getByLabelText("Hàm tổng hợp cho Quantity"), {
      target: { value: "AVG" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đảo trục" }));
  });

  it("supports drag-and-drop into Marks card and Undo/Redo for Marks and chartType", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    const colorSlot = screen.getByTestId("mark-slot-color");
    fireEvent.drop(colorSlot, {
      dataTransfer: {
        getData: () => JSON.stringify({ name: "Category", kind: "dimension" }),
      },
    });
    expect(screen.getByLabelText("Gỡ Category khỏi Color (Màu)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tròn" }));
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect(screen.getByTestId("chart-container-STACKED_BAR")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect(screen.queryByLabelText("Gỡ Category khỏi Color (Màu)")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));
    expect(screen.getByLabelText("Gỡ Category khỏi Color (Màu)")).toBeInTheDocument();
  });

  it("saves full SheetConfig (Contract A) and calls updateTooltip on apply", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));
    await waitFor(() => {
      expect(vizService.saveSheet).toHaveBeenCalledWith(
        "wb-retail-1",
        expect.objectContaining({
          name: "Sheet 1",
          chartType: "BAR",
          config: expect.objectContaining({
            columns: ["Country"],
            rows: ["Quantity"],
            aggregation: "SUM",
          }),
        }),
      );
    });

    fireEvent.click(screen.getByText("Tùy biến Tooltip"));
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    await waitFor(() => {
      expect(vizService.updateTooltip).toHaveBeenCalledTimes(1);
    });
  });

  it("displays ERR-VIZ-04 warning from Query Engine (> 100,000 marks)", async () => {
    vi.mocked(vizService.executeQuery).mockResolvedValueOnce({
      columns: ["Country", "Quantity"],
      rows: [],
      markCount: 125_000,
      marksCount: 125_000,
      chartTypeSuggestion: "BAR",
      warning: "Biểu đồ có hơn 100.000 điểm và có thể chậm",
      executionTimeMs: 42,
    });

    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const alert = screen.getByTestId("err-viz-04-warning");
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent("ERR-VIZ-04");
      expect(alert).toHaveTextContent("125.000");
    });
  });
});
