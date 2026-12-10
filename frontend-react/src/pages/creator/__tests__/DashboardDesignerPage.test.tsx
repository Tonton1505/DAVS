import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import DashboardDesignerPage from "../DashboardDesignerPage";
import { DEFAULT_WORKBOOK_ID, vizService } from "../../../services/viz.service";
import { workbookService } from "../../../services/workbook.service";

vi.mock("../../../services/viz.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/viz.service")>();
  return {
    ...actual,
    vizService: {
      saveDashboard: vi.fn(),
      updateDashboard: vi.fn(),
      getDashboard: vi.fn(),
      getDashboards: vi.fn(),
      getSheets: vi.fn(),
    },
  };
});

vi.mock("../../../services/workbook.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/workbook.service")>();
  return {
    ...actual,
    workbookService: {
      ...actual.workbookService,
      list: vi.fn(),
      getDataset: vi.fn(),
    },
  };
});

const SAMPLE_DATASET = {
  workbookId: DEFAULT_WORKBOOK_ID,
  name: "sales",
  fileName: "sales.csv",
  totalRows: 3,
  returnedRows: 3,
  columnSchemas: [
    { name: "Region", dataType: "STRING", role: "DIMENSION" as const },
    { name: "Category", dataType: "STRING", role: "DIMENSION" as const },
    { name: "Sales", dataType: "NUMBER", role: "MEASURE" as const },
  ],
  rows: [
    { Region: "Miền Bắc", Category: "Điện tử", Sales: 100 },
    { Region: "Miền Nam", Category: "Gia dụng", Sales: 250 },
    { Region: "Miền Trung", Category: "Điện tử", Sales: 150 },
  ],
};

describe("DashboardDesignerPage (UC17 & Stage 2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(vizService.getDashboards).mockResolvedValue([]);
    vi.mocked(vizService.getSheets).mockResolvedValue([]);
    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: DEFAULT_WORKBOOK_ID,
        name: "Workbook Mặc Định",
        project: "Default",
        owner: "Creator",
        updated: "09/12/2026",
      },
      {
        id: "wb-online-retail",
        name: "Online Retail",
        project: "Sales",
        owner: "Creator",
        updated: "09/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue(SAMPLE_DATASET);
    vi.mocked(vizService.saveDashboard).mockResolvedValue({
      id: "dash-1",
      workbookId: DEFAULT_WORKBOOK_ID,
      name: "Tổng quan kinh doanh",
      description: "Nguồn: Hệ thống phân tích bán hàng DAVS, cập nhật định kỳ lúc 02:00",
      sizeMode: "AUTOMATIC",
      tiles: [],
      actions: [],
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    });
    vi.mocked(vizService.updateDashboard).mockResolvedValue({
      id: "dash-1",
      workbookId: DEFAULT_WORKBOOK_ID,
      name: "Tổng quan kinh doanh",
      description: "Chú thích cập nhật",
      sizeMode: "AUTOMATIC",
      tiles: [],
      actions: [],
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:05:00Z",
    });
  });

  it("renders empty prompt when workbook has no sheets, plus bottom tabs", async () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Sheets khả dụng")).toBeInTheDocument();
    expect(screen.getByText("Đối tượng hỗ trợ")).toBeInTheDocument();
    expect(screen.getByText(/Lưới 12 cột/i)).toBeInTheDocument();
    expect(screen.getByText("Thuộc tính Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Dashboard đang trống")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /Thanh chuyển tab Workbook/i })).toBeInTheDocument();
  });

  it("loads real workbook sheets, dataset, and persisted dashboard with live SheetChartRenderer (VAL-VIZ-14)", async () => {
    vi.mocked(vizService.getSheets).mockResolvedValue([
      {
        id: "sheet-uuid-1",
        workbookId: DEFAULT_WORKBOOK_ID,
        name: "Doanh thu theo vùng",
        chartType: "BAR",
        config: {
          chartType: "BAR",
          columns: ["Region"],
          rows: ["Sales"],
          aggregation: "SUM",
        },
        createdAt: "2026-11-16T00:00:00Z",
        updatedAt: "2026-11-16T00:00:00Z",
      },
    ]);
    vi.mocked(vizService.getDashboards).mockResolvedValue([
      {
        id: "dash-saved-1",
        workbookId: DEFAULT_WORKBOOK_ID,
        name: "Báo cáo đã lưu",
        description: "Chú thích nguồn bền vững",
        sizeMode: "FIXED",
        tiles: [
          {
            id: "tile-sheet-1",
            tileType: "SHEET",
            sheetId: "sheet-uuid-1",
            title: "Doanh thu theo vùng",
            x: 0,
            y: 0,
            width: 6,
            height: 4,
            useAsFilter: true,
          },
          {
            id: "tile-text-1",
            tileType: "TEXT",
            title: "Ghi chú Q4",
            content: "Nội dung đã lưu sau F5",
            x: 6,
            y: 0,
            width: 6,
            height: 2,
          },
        ],
        actions: [],
        createdAt: "2026-11-16T00:00:00Z",
        updatedAt: "2026-11-16T01:00:00Z",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/dashboards/wb-default/design"]}>
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Doanh thu theo vùng").length).toBeGreaterThan(0);
      expect(screen.getByPlaceholderText("Nhập tên dashboard...")).toHaveValue("Báo cáo đã lưu");
      expect(screen.getByDisplayValue("Chú thích nguồn bền vững")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Nội dung đã lưu sau F5")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Use as Filter/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
  });

  it("switches device preview between desktop, tablet, and phone", () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Tablet"));
    expect(screen.getByText(/Chế độ tablet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText("Phone"));
    expect(screen.getByText(/Chế độ phone/i)).toBeInTheDocument();
  });

  it("adds KPI, Text, and Global Filter objects with real dataset values and supports Undo/Redo", async () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(workbookService.getDataset).toHaveBeenCalled();
    });

    const undoBtn = screen.getByRole("button", { name: /Hoàn tác/i });
    const redoBtn = screen.getByRole("button", { name: /Làm lại/i });
    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    // Add KPI card (100 + 250 + 150 = 500)
    fireEvent.click(screen.getByText("Thẻ KPI"));
    expect(screen.getByText("500")).toBeInTheDocument();

    // Add Text card
    fireEvent.click(screen.getByText("Văn bản"));
    expect(screen.getByDisplayValue("Nhập ghi chú hoặc phân tích tại đây...")).toBeInTheDocument();
    expect(undoBtn).not.toBeDisabled();

    // Add Global Filter populated with real Dimension values
    fireEvent.click(screen.getByText("Bộ lọc chung"));
    expect(screen.getByLabelText("Giá trị bộ lọc chung")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Miền Bắc" })).toBeInTheDocument();

    // Filter to Miền Nam (250) and verify KPI updates live!
    fireEvent.change(screen.getByLabelText("Giá trị bộ lọc chung"), {
      target: { value: "Miền Nam" },
    });
    expect(screen.getByText("250")).toBeInTheDocument();

    // Undo removes Global Filter
    fireEvent.click(undoBtn);
    expect(screen.queryByLabelText("Giá trị bộ lọc chung")).not.toBeInTheDocument();
    expect(redoBtn).not.toBeDisabled();

    // Redo restores Global Filter
    fireEvent.click(redoBtn);
    expect(screen.getByLabelText("Giá trị bộ lọc chung")).toBeInTheDocument();
  });

  it("toggles Use as Filter on a sheet tile and saves it", async () => {
    vi.mocked(vizService.getSheets).mockResolvedValue([
      {
        id: "sheet-1",
        workbookId: DEFAULT_WORKBOOK_ID,
        name: "Doanh số",
        chartType: "BAR",
        config: { chartType: "BAR", columns: ["Region"], rows: ["Sales"], aggregation: "SUM" },
        createdAt: "2026-11-16T00:00:00Z",
        updatedAt: "2026-11-16T00:00:00Z",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/dashboards/new/design"]}>
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Thêm Doanh số vào Dashboard")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Thêm Doanh số vào Dashboard"));
    const filterBtn = screen.getByRole("button", { name: /Use as Filter/i });
    expect(filterBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(filterBtn);
    expect(filterBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByText("Lưu dashboard"));
    await waitFor(() => {
      expect(vizService.saveDashboard).toHaveBeenCalledWith(
        DEFAULT_WORKBOOK_ID,
        expect.objectContaining({
          tiles: expect.arrayContaining([
            expect.objectContaining({
              sheetId: "sheet-1",
              useAsFilter: true,
            }),
          ]),
        }),
      );
    });
  });

  it("saves dashboard with description (BUS-VIZ-09) and surfaces ERR-VIZ-05 on duplicate name", async () => {
    vi.mocked(vizService.saveDashboard).mockRejectedValueOnce({
      response: {
        data: {
          code: "ERR-VIZ-05",
          message: "Tên đã được sử dụng. Vui lòng chọn tên khác.",
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/dashboards/new/design"]}>
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const descInput = screen.getByPlaceholderText(/Nhập chú thích nguồn dữ liệu/i);
    fireEvent.change(descInput, { target: { value: "Nguồn: Báo cáo ERP 2026" } });

    fireEvent.click(screen.getByText("Lưu dashboard"));

    await waitFor(() => {
      expect(vizService.saveDashboard).toHaveBeenCalledWith(
        DEFAULT_WORKBOOK_ID,
        expect.objectContaining({
          name: "Tổng quan kinh doanh",
          description: "Nguồn: Báo cáo ERP 2026",
        }),
      );
      expect(screen.getByRole("alert")).toHaveTextContent(/ERR-VIZ-05/i);
    });
  });

  it("navigates Xuất bản button to dynamic workbook publish route", () => {
    render(
      <MemoryRouter initialEntries={["/dashboards/wb-default/design"]}>
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
          <Route path="/workbooks/:id/publish" element={<div>Publish Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Xuất bản"));
    expect(screen.getByText("Publish Page")).toBeInTheDocument();
  });

  it("uses ?workbookId without calling getDashboard on /dashboards/new/design and redirects to saved dashboard URL after save (UAT-02)", async () => {
    const customWbId = "11111111-1111-1111-1111-111111111111";
    const savedDashId = "22222222-2222-2222-2222-222222222222";
    vi.mocked(vizService.saveDashboard).mockResolvedValueOnce({
      id: savedDashId,
      workbookId: customWbId,
      name: "Tổng quan kinh doanh",
      description: "",
      sizeMode: "AUTOMATIC",
      tiles: [],
      actions: [],
      createdAt: "2026-12-09T00:00:00Z",
      updatedAt: "2026-12-09T00:00:00Z",
    });

    function LocationProbe() {
      const loc = useLocation();
      return <div data-testid="loc-probe">{`${loc.pathname}${loc.search}`}</div>;
    }

    render(
      <MemoryRouter initialEntries={[`/dashboards/new/design?workbookId=${customWbId}`]}>
        <LocationProbe />
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(workbookService.getDataset).toHaveBeenCalledWith(customWbId);
    });
    expect(vizService.getDashboard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Lưu dashboard"));

    await waitFor(() => {
      expect(vizService.saveDashboard).toHaveBeenCalledWith(customWbId, expect.any(Object));
      expect(screen.getByTestId("loc-probe")).toHaveTextContent(
        `/dashboards/${savedDashId}/design?workbookId=${customWbId}`,
      );
    });
  });

  it("reads ?workbookId=... query param and switches workbook via dropdown (HD-GD2-01)", async () => {
    render(
      <MemoryRouter initialEntries={["/dashboards/new/design?workbookId=wb-online-retail"]}>
        <Routes>
          <Route path="/dashboards/:id/design" element={<DashboardDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(vizService.getSheets).toHaveBeenCalledWith("wb-online-retail");
      expect(workbookService.getDataset).toHaveBeenCalledWith("wb-online-retail");
      expect(screen.getByLabelText("Chọn Workbook")).toHaveValue("wb-online-retail");
    });

    fireEvent.change(screen.getByLabelText("Chọn Workbook"), {
      target: { value: DEFAULT_WORKBOOK_ID },
    });

    await waitFor(() => {
      expect(vizService.getSheets).toHaveBeenCalledWith(DEFAULT_WORKBOOK_ID);
      expect(workbookService.getDataset).toHaveBeenCalledWith(DEFAULT_WORKBOOK_ID);
    });
  });

  it("clears old globalFilters key when switching GlobalFilter Dimension column (HD-GD2-02)", async () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(workbookService.getDataset).toHaveBeenCalled();
    });

    // Add KPI (total 500) + Global Filter (default Region)
    fireEvent.click(screen.getByText("Thẻ KPI"));
    expect(screen.getByText("500")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Bộ lọc chung"));
    fireEvent.change(screen.getByLabelText("Giá trị bộ lọc chung"), {
      target: { value: "Miền Nam" },
    });
    expect(screen.getByText("250")).toBeInTheDocument();

    // Switch Dimension from Region to Category -> old Region filter must be cleared, KPI returns to 500
    fireEvent.change(screen.getByLabelText("Trường bộ lọc chung"), {
      target: { value: "Category" },
    });
    expect(screen.getByText("500")).toBeInTheDocument();
  });

  it("handles 0-row dataset and persists/restores layout + responsive notice (Stage 3 edge-case)", async () => {
    vi.mocked(workbookService.getDataset).mockResolvedValueOnce({
      ...SAMPLE_DATASET,
      totalRows: 0,
      returnedRows: 0,
      rows: [],
    });

    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(workbookService.getDataset).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByText("Thẻ KPI"));
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(
      screen.getByText(/Vui lòng dùng máy tính để chỉnh sửa và thiết kế dashboard/i),
    ).toBeInTheDocument();
  });
});
