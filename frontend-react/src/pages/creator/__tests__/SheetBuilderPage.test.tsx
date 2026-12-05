import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import SheetBuilderPage from "../SheetBuilderPage";
import { vizService, DEFAULT_SALES_2026_ROWS } from "../../../services/viz.service";
import { useBuilderStore } from "../../../stores/builder.store";

vi.mock("../../../services/viz.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/viz.service")>();
  return {
    ...actual,
    vizService: {
      ...actual.vizService,
      saveSheet: vi.fn(),
      executeQuery: vi.fn(),
      updateTooltip: vi.fn(),
      validateFormula: vi.fn().mockResolvedValue({ valid: true }),
    },
  };
});

describe("SheetBuilderPage (UC15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBuilderStore.getState().reset();
    vi.mocked(vizService.saveSheet).mockResolvedValue({
      id: "sh-1",
      workbookId: "wb-default",
      datasourceId: "ds-sales-demo",
      name: "Doanh số theo tháng",
      chartType: "BAR",
      config: {},
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    });
    vi.mocked(vizService.updateTooltip).mockResolvedValue({
      id: "sh-1",
      workbookId: "wb-default",
      datasourceId: "ds-sales-demo",
      name: "Doanh số theo tháng",
      chartType: "BAR",
      config: {},
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    });
  });

  it("renders shelves, dimensions, measures and Show Me suggestions", () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Dimensions")).toBeInTheDocument();
    expect(screen.getByText("Measures")).toBeInTheDocument();
    expect(screen.getAllByText("Cột").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Hàng")).toBeInTheDocument();
    expect(screen.getByText("Show Me")).toBeInTheDocument();
    expect(screen.getByText("Thuộc tính Sheet")).toBeInTheDocument();
  });

  it("allows switching chart type from Show Me panel", () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    const lineChartBtn = screen.getByText("Đường");
    fireEvent.click(lineChartBtn);

    expect(screen.getByDisplayValue("Biểu đồ đường (Line Chart)")).toBeInTheDocument();
  });

  it("opens tooltip customization dialog and calls vizService.updateTooltip on apply", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Tùy biến Tooltip"));
    await waitFor(() => {
      expect(screen.getByText("Tùy biến Tooltip (BUS-VIZ-10)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    await waitFor(() => {
      expect(vizService.updateTooltip).toHaveBeenCalledTimes(1);
    });
  });

  it("triggers save sheet action successfully", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));

    await waitFor(() => {
      expect(vizService.saveSheet).toHaveBeenCalled();
    });
  });

  it("renders PIE, AREA, and TABLE charts from Show Me and updates data when dropping Dimension/Measure", () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Tròn"));
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();
    expect(
      screen.getByText(/Biểu đồ tròn hiển thị tối đa 6 phần/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Vùng" }));
    expect(screen.getByTestId("chart-container-AREA")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Bảng" }));
    expect(screen.getByTestId("chart-container-TABLE")).toBeInTheDocument();

    const colShelf = screen.getAllByText("Cột")[0].closest("div")!;
    fireEvent.drop(colShelf, {
      dataTransfer: {
        getData: () => JSON.stringify({ name: "Vùng", kind: "dimension" }),
      },
    });
    const rowShelf = screen.getByText("Hàng").closest("div")!;
    fireEvent.drop(rowShelf, {
      dataTransfer: {
        getData: () => JSON.stringify({ name: "Lợi nhuận", kind: "measure" }),
      },
    });

    expect(screen.getByText("Miền Bắc")).toBeInTheDocument();
    expect(screen.getByText("Miền Nam")).toBeInTheDocument();
    expect(screen.getByText("Miền Trung")).toBeInTheDocument();
  });

  it("supports drag-and-drop into Marks card and Undo/Redo for Marks and chartType", () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    // Drop "Vùng" onto Color mark slot
    const colorSlot = screen.getByTestId("mark-slot-color");
    fireEvent.drop(colorSlot, {
      dataTransfer: {
        getData: () => JSON.stringify({ name: "Vùng", kind: "dimension" }),
      },
    });
    expect(screen.getByLabelText("Gỡ Vùng khỏi Color (Màu)")).toBeInTheDocument();

    // Switch chart type to PIE
    fireEvent.click(screen.getByRole("button", { name: "Tròn" }));
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();

    // Undo chart type -> back to default LINE
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect(screen.getByTestId("chart-container-LINE")).toBeInTheDocument();

    // Undo Marks drop -> Vùng removed from Color
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect(screen.queryByLabelText("Gỡ Vùng khỏi Color (Màu)")).not.toBeInTheDocument();

    // Redo Marks drop -> Vùng restored on Color
    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));
    expect(screen.getByLabelText("Gỡ Vùng khỏi Color (Màu)")).toBeInTheDocument();

    // Redo chart type -> PIE restored
    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));
    expect(screen.getByTestId("chart-container-PIE")).toBeInTheDocument();
  });

  it("displays ERR-VIZ-04 warning from real Query Engine markCount / warning (> 100,000 marks)", async () => {
    vi.mocked(vizService.executeQuery).mockResolvedValueOnce({
      columns: ["month", "value"],
      rows: DEFAULT_SALES_2026_ROWS,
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
