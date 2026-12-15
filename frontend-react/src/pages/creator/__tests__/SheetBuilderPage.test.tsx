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
      getSheets: vi.fn().mockResolvedValue([]),
      getDashboards: vi.fn().mockResolvedValue([]),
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

    // Change aggregation to AVG -> Status Bar updates to true AVG (86.67) and Swap axes switches BAR to horizontal
    fireEvent.change(screen.getByLabelText("Hàm tổng hợp cho Quantity"), {
      target: { value: "AVG" },
    });
    expect(screen.getAllByText("86,67").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "Đảo trục" }));
    fireEvent.click(screen.getByRole("button", { name: "Cột" }));
    expect(screen.getByTestId("chart-container-BAR")).toHaveAttribute("data-layout", "vertical");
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

  it("resets savedSheetId and marks when switching workbook and surfaces ERR-VIZ-05 on save (HD-GD1-05)", async () => {
    vi.mocked(workbookService.list).mockResolvedValue([
      { id: "wb-retail-1", name: "Online Retail", project: "Default", owner: "Admin", updated: "07/12/2026" },
      { id: "wb-other-2", name: "Sales 2026", project: "Default", owner: "Admin", updated: "07/12/2026" },
    ]);

    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    // Drop mark & save in Workbook 1 -> savedSheetId becomes "sh-1"
    fireEvent.drop(screen.getByTestId("mark-slot-color"), {
      dataTransfer: { getData: () => JSON.stringify({ name: "Category", kind: "dimension" }) },
    });
    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));
    await waitFor(() => expect(vizService.saveSheet).toHaveBeenCalledTimes(1));

    // Switch to Workbook 2 -> marks cleared, savedSheetId reset -> next Save calls saveSheet (NOT updateSheet)
    fireEvent.change(screen.getByLabelText("Chọn Workbook"), {
      target: { value: "wb-other-2" },
    });
    await waitFor(() => expect(workbookService.getDataset).toHaveBeenCalledWith("wb-other-2"));
    expect(screen.queryByLabelText("Gỡ Category khỏi Color (Màu)")).not.toBeInTheDocument();

    vi.mocked(vizService.saveSheet).mockRejectedValueOnce({
      response: { data: { code: "ERR-VIZ-05", message: "Tên đã được sử dụng. Vui lòng chọn tên khác." } },
    });
    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));
    await waitFor(() => {
      expect(vizService.updateSheet).not.toHaveBeenCalled();
      expect(vizService.saveSheet).toHaveBeenCalledTimes(2);
    });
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

    // UAT-05: Newly saved sheet immediately appears in WorkbookBottomTabs
    expect(await screen.findByRole("tab", { name: /Sheet 1/i })).toBeInTheDocument();

    fireEvent.click(screen.getByText("Tùy biến Tooltip"));
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    await waitFor(() => {
      expect(vizService.updateTooltip).toHaveBeenCalledTimes(1);
    });
  });

  it("displays ERR-VIZ-04 warning when dataset exceeds 100,000 marks (HD-GD1-08)", async () => {
    const manyRows = Array.from({ length: 100_001 }, (_, i) => ({
      Country: `C-${i}`,
      Quantity: 1,
    }));
    vi.mocked(workbookService.getDataset).mockResolvedValueOnce({
      ...ONLINE_RETAIL_DATASET,
      totalRows: 100_001,
      returnedRows: 100_001,
      rows: manyRows,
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
    });
  });

  it("handles 0-row workbook dataset gracefully and renders WorkbookBottomTabs (Stage 3 edge-case)", async () => {
    vi.mocked(workbookService.getDataset).mockResolvedValueOnce({
      ...ONLINE_RETAIL_DATASET,
      totalRows: 0,
      returnedRows: 0,
      rows: [],
    });

    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Chưa có dữ liệu nguồn/i)).toBeInTheDocument();
      expect(
        screen.getByRole("navigation", { name: /Thanh chuyển tab Workbook/i }),
      ).toBeInTheDocument();
    });
  });

  it("supports adding a field filter in Sheet Studio so the chart and row count update immediately (F6)", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("sheet-filters-shelf")).toBeInTheDocument();
      expect(screen.getAllByText("Country").length).toBeGreaterThan(0);
    });

    // Switch to TABLE view so we can assert filtered categories cleanly
    fireEvent.click(screen.getByRole("button", { name: "Bảng" }));
    await waitFor(() => {
      expect(screen.getByText("United Kingdom")).toBeInTheDocument();
      expect(screen.getByText("France")).toBeInTheDocument();
    });

    // Open filter dialog via "+ Thêm bộ lọc", uncheck all, then select only "France"
    fireEvent.click(screen.getByRole("button", { name: /Thêm bộ lọc/i }));
    fireEvent.change(screen.getByLabelText("Trường cần lọc"), {
      target: { value: "Country" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bỏ chọn" }));
    fireEvent.click(screen.getByLabelText("France"));
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng bộ lọc" }));

    await waitFor(() => {
      expect(screen.getByText("Country (1)")).toBeInTheDocument();
      expect(screen.getByText("France")).toBeInTheDocument();
      expect(screen.queryByText("United Kingdom")).not.toBeInTheDocument();
    });
  });

  it("supports selecting KPI Card ('Thẻ KPI') in Show Me and saving KPI_CARD sheet config (Stage 4 Tuesday)", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Thẻ KPI" }));
    expect(screen.getByTestId("chart-container-KPI_CARD")).toBeInTheDocument();
    expect(screen.getByTestId("kpi-card-primary-value")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));
    await waitFor(() => {
      expect(vizService.saveSheet).toHaveBeenCalledWith(
        "wb-retail-1",
        expect.objectContaining({
          chartType: "KPI_CARD",
        }),
      );
    });
  });
});
