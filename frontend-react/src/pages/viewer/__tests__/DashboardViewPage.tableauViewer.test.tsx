import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import DashboardViewPage from "../DashboardViewPage";
import { useAuthStore } from "../../../stores/auth.store";
import { useUIStore } from "../../../stores/ui.store";
import { dashboardService, type DashboardViewDto } from "../../../services/dashboard.service";
import { customViewService } from "../../../services/custom-view.service";
import { workbookService } from "../../../services/workbook.service";
import { portalService } from "../../../services/portal.service";
import { exportService } from "../../../services/export.service";
import { vizService } from "../../../services/viz.service";

vi.mock("../../../services/dashboard.service", () => ({
  dashboardService: {
    getView: vi.fn(),
    query: vi.fn(),
  },
}));

vi.mock("../../../services/custom-view.service", () => ({
  customViewService: {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    delete: vi.fn(),
    setDefault: vi.fn(),
  },
}));

vi.mock("../../../services/workbook.service", () => ({
  workbookService: {
    getDataset: vi.fn(),
  },
}));

vi.mock("../../../services/portal.service", () => ({
  portalService: {
    toggleFavorite: vi.fn(),
    listFavorites: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../../../services/export.service", () => ({
  exportService: {
    download: vi.fn(),
  },
}));

vi.mock("../../../services/viz.service", () => ({
  DEFAULT_WORKBOOK_ID: "00000000-0000-0000-0000-000000000201",
  vizService: {
    getDashboards: vi.fn().mockResolvedValue([]),
    getSheets: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../../../services/project.service", () => ({
  projectService: {
    list: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../../../services/share.service", () => ({
  shareService: {
    getShareLink: vi.fn().mockResolvedValue({ shareLink: "", embedCode: "" }),
    shareContent: vi.fn(),
    searchDirectory: vi.fn().mockResolvedValue([]),
  },
}));

const mockNavigate = vi.fn();
vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const ONLINE_RETAIL_ROWS: Array<Record<string, unknown>> = [
  { Country: "United Kingdom", Category: "Electronics", Revenue: 1200, Quantity: 12 },
  { Country: "United Kingdom", Category: "Furniture", Revenue: 800, Quantity: 8 },
  { Country: "Germany", Category: "Electronics", Revenue: 900, Quantity: 9 },
  { Country: "France", Category: "Furniture", Revenue: 600, Quantity: 6 },
];

const ONLINE_RETAIL_VIEW: DashboardViewDto = {
  id: "dash-retail-1",
  workbookId: "wb-retail-1",
  workbookName: "Online Retail",
  name: "Tổng quan Online Retail",
  description: "Báo cáo doanh thu đa quốc gia",
  definition: "{}",
  dataAsOf: "2026-12-08T10:00:00Z",
  canView: true,
  canInteract: true,
  canFilter: true,
  canDownload: true,
  canComment: true,
  canWebEdit: true,
  isFavorite: false,
  sheets: [
    {
      id: "sheet-1",
      name: "Doanh thu theo Quốc gia",
      chartType: "BAR",
      config: {
        chartType: "BAR",
        columns: ["Country"],
        rows: ["Revenue"],
        aggregation: "SUM",
        sortOrder: "DESC",
      },
    },
    {
      id: "sheet-2",
      name: "Bảng chi tiết Quốc gia",
      chartType: "TABLE",
      config: {
        chartType: "TABLE",
        columns: ["Country"],
        rows: ["Revenue"],
        aggregation: "SUM",
        analytics: { showTotals: true },
      },
    },
    {
      id: "sheet-3",
      name: "Tỷ trọng theo Danh mục",
      chartType: "PIE",
      config: {
        chartType: "PIE",
        columns: ["Category"],
        rows: ["Revenue"],
        aggregation: "SUM",
      },
    },
  ],
  tiles: [
    {
      id: "tile-kpi",
      tileType: "KPI",
      title: "Tổng doanh thu",
      x: 0,
      y: 0,
      width: 4,
      height: 2,
      config: { field: "Revenue", aggregation: "SUM", suffix: " USD" },
    },
    {
      id: "tile-filter",
      tileType: "FILTER",
      title: "Lọc Danh mục",
      x: 4,
      y: 0,
      width: 4,
      height: 2,
      config: { field: "Category" },
    },
    {
      id: "tile-text",
      tileType: "TEXT",
      title: "Ghi chú phân tích",
      content: "Dữ liệu Online Retail quý 4",
      x: 8,
      y: 0,
      width: 4,
      height: 2,
    },
    {
      id: "tile-sheet-1",
      tileType: "SHEET",
      sheetId: "sheet-1",
      title: "Doanh thu theo Quốc gia",
      x: 0,
      y: 2,
      width: 6,
      height: 5,
      useAsFilter: true,
    },
    {
      id: "tile-sheet-2",
      tileType: "SHEET",
      sheetId: "sheet-2",
      title: "Bảng chi tiết Quốc gia",
      x: 6,
      y: 2,
      width: 6,
      height: 5,
      useAsFilter: false,
    },
    {
      id: "tile-sheet-3",
      tileType: "SHEET",
      sheetId: "sheet-3",
      title: "Tỷ trọng theo Danh mục",
      x: 0,
      y: 7,
      width: 12,
      height: 5,
      useAsFilter: false,
    },
  ],
};

function renderPage(path = "/dashboards/dash-retail-1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboards/:id" element={<DashboardViewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DashboardViewPage — Tableau Viewer (5.2.4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ role: "creator" });
    useUIStore.setState({ toasts: [] });
    vi.mocked(dashboardService.getView).mockResolvedValue(ONLINE_RETAIL_VIEW);
    vi.mocked(customViewService.list).mockResolvedValue([]);
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-retail-1",
      name: "Online Retail",
      fileName: "online_retail.xlsx",
      totalRows: ONLINE_RETAIL_ROWS.length,
      returnedRows: ONLINE_RETAIL_ROWS.length,
      columnSchemas: [],
      rows: ONLINE_RETAIL_ROWS,
    });
    vi.mocked(vizService.getDashboards).mockResolvedValue([]);
    vi.mocked(vizService.getSheets).mockResolvedValue([]);
  });

  it("renders 12-column live tiles (SHEET, KPI, TEXT, FILTER) without hardcoded region filter", async () => {
    renderPage();

    const grid = await screen.findByTestId("dashboard-tiles-grid");
    expect(grid).toHaveClass("md:grid-cols-12");

    expect(screen.getByTestId("dashboard-tile-tile-kpi")).toHaveClass("md:col-span-4");
    expect(screen.getByTestId("dashboard-tile-tile-sheet-1")).toHaveClass("md:col-span-6");
    expect(screen.getByTestId("dashboard-tile-tile-sheet-3")).toHaveClass("md:col-span-12");

    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    expect(screen.getByText("Dữ liệu Online Retail quý 4")).toBeInTheDocument();
    expect(screen.getByText("Dùng làm bộ lọc")).toBeInTheDocument();
    // Hardcoded sample region controls must NOT appear on live dashboard
    expect(screen.queryByText("Miền Bắc")).not.toBeInTheDocument();
    expect(screen.queryByText("Miền Nam")).not.toBeInTheDocument();
  });

  it("executes real cross-filter when clicking a mark on useAsFilter=true tile, supports clear, reset and undo", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    const tile1 = screen.getByTestId("dashboard-tile-tile-sheet-1");
    const tile2 = screen.getByTestId("dashboard-tile-tile-sheet-2");

    // Click "United Kingdom" on tile 1 (useAsFilter = true)
    await user.click(within(tile1).getByRole("button", { name: "United Kingdom" }));

    // Cross-filter chip appears
    const chip = await screen.findByTestId("cross-filter-chip");
    expect(chip).toHaveTextContent("Đang lọc chéo: Country = United Kingdom");

    // KPI updates immediately (1200 + 800 = 2000)
    expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("2.000 USD");

    // Tile 2 (Table) is filtered to United Kingdom only
    expect(within(tile2).getByText("United Kingdom")).toBeInTheDocument();
    expect(within(tile2).queryByText("Germany")).not.toBeInTheDocument();
    expect(within(tile2).queryByText("France")).not.toBeInTheDocument();

    // Tile 1 (source tile) still shows Germany/France so user can switch or toggle
    expect(within(tile1).getByRole("button", { name: "Germany" })).toBeInTheDocument();

    // Clear cross-filter via chip X button
    await user.click(screen.getByRole("button", { name: "Xóa lọc chéo" }));
    expect(screen.queryByTestId("cross-filter-chip")).not.toBeInTheDocument();
    expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    expect(within(tile2).getByText("Germany")).toBeInTheDocument();

    // Undo restores United Kingdom cross-filter
    await user.click(screen.getByRole("button", { name: /Hoàn tác/i }));
    expect(screen.getByTestId("cross-filter-chip")).toHaveTextContent(
      "Đang lọc chéo: Country = United Kingdom",
    );
    expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("2.000 USD");

    // Reset button clears cross-filter
    const resetButtons = screen.getAllByRole("button", { name: /Đặt lại/i });
    await user.click(resetButtons[0]);
    expect(screen.queryByTestId("cross-filter-chip")).not.toBeInTheDocument();
    expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
  });

  it("does not trigger cross-filter on useAsFilter=false tiles and respects canFilter=false", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    // Clicking a row in tile-sheet-2 (useAsFilter = false) must NOT trigger cross-filter
    const tile2 = screen.getByTestId("dashboard-tile-tile-sheet-2");
    await user.click(within(tile2).getByText("Germany"));
    expect(screen.queryByTestId("cross-filter-chip")).not.toBeInTheDocument();
    unmount();

    // Re-render with canFilter = false
    vi.mocked(dashboardService.getView).mockResolvedValueOnce({
      ...ONLINE_RETAIL_VIEW,
      id: "dash-retail-locked",
      canFilter: false,
    });
    renderPage("/dashboards/dash-retail-locked");

    const filterSelect = await screen.findByLabelText("Lọc Danh mục");
    expect(filterSelect).toBeDisabled();
    // Quick cross-filter buttons must not be rendered when canFilter is false
    expect(screen.queryByTestId("chart-quick-filter-marks")).not.toBeInTheDocument();
  });

  it("filters tiles via Global Filter tile and switches tabs via readOnly WorkbookBottomTabs", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    // Apply global filter Category = Electronics (1200 + 900 = 2100)
    await user.selectOptions(screen.getByLabelText("Lọc Danh mục"), "Electronics");
    expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("2.100 USD");
    expect(screen.getByText("Category = Electronics")).toBeInTheDocument();

    // Verify bottom tabs are readOnly (no "+ Sheet" / "+ Dashboard" / "Nguồn dữ liệu")
    const tablist = screen.getByRole("tablist");
    expect(within(tablist).queryByText("Nguồn dữ liệu")).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("button", { name: /\+ Sheet/i })).not.toBeInTheDocument();

    // Switch to Sheet 2 tab
    await user.click(within(tablist).getByRole("tab", { name: /Bảng chi tiết Quốc gia/i }));
    const zoomed = await screen.findByTestId("zoomed-sheet-view");
    expect(within(zoomed).getByText("Bảng chi tiết Quốc gia")).toBeInTheDocument();
    expect(within(zoomed).getByText("United Kingdom")).toBeInTheDocument();

    // Switch back to Dashboard overview
    await user.click(screen.getByRole("button", { name: /Quay lại Dashboard tổng quan/i }));
    expect(await screen.findByTestId("dashboard-tiles-grid")).toBeInTheDocument();
  });

  it("toggles real Favorite via POST /v1/favorites/toggle and surfaces API error honestly", async () => {
    const user = userEvent.setup();
    vi.mocked(portalService.toggleFavorite)
      .mockResolvedValueOnce({ favorited: true })
      .mockRejectedValueOnce(new Error("Lỗi kết nối máy chủ"));

    renderPage();
    await screen.findByTestId("dashboard-tiles-grid");

    const starBtn = screen.getByRole("button", { name: /Yêu thích/i });
    expect(starBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(starBtn);
    await waitFor(() => {
      expect(portalService.toggleFavorite).toHaveBeenCalledWith("DASHBOARD", "dash-retail-1");
      expect(screen.getByRole("button", { name: /Đã yêu thích/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    // Second click fails -> state must stay true and show error toast
    await user.click(screen.getByRole("button", { name: /Đã yêu thích/i }));
    await waitFor(() => {
      const toasts = useUIStore.getState().toasts;
      expect(toasts.some((t) => t.tone === "error")).toBe(true);
    });
    expect(screen.getByRole("button", { name: /Đã yêu thích/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("toggles Full Screen mode and exits on Escape, and Refresh reloads without double-fetch or clearing filters", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    // Activate Full Screen
    await user.click(screen.getByRole("button", { name: /^Toàn màn hình$/i }));
    expect(screen.getByRole("button", { name: /Thoát toàn màn hình/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(document.querySelector('[data-fullscreen="true"]')).toBeInTheDocument();

    // Press Escape to exit Full Screen
    await user.keyboard("{Escape}");
    expect(document.querySelector('[data-fullscreen="false"]')).toBeInTheDocument();

    // Set cross-filter then click Refresh
    const tile1 = screen.getByTestId("dashboard-tile-tile-sheet-1");
    await user.click(within(tile1).getByRole("button", { name: "United Kingdom" }));
    expect(screen.getByTestId("cross-filter-chip")).toBeInTheDocument();

    const getViewCallsBefore = vi.mocked(dashboardService.getView).mock.calls.length;
    const getDatasetCallsBefore = vi.mocked(workbookService.getDataset).mock.calls.length;

    await user.click(screen.getByRole("button", { name: /Làm mới/i }));

    await waitFor(() => {
      expect(vi.mocked(dashboardService.getView).mock.calls.length).toBe(getViewCallsBefore + 1);
      expect(vi.mocked(workbookService.getDataset).mock.calls.length).toBe(
        getDatasetCallsBefore + 1,
      );
    });
    // Active cross-filter must remain intact after Refresh
    expect(screen.getByTestId("cross-filter-chip")).toHaveTextContent(
      "Đang lọc chéo: Country = United Kingdom",
    );
  });

  it("passes active crossFilter and globalFilters into ExportDialog -> exportService.download", async () => {
    const user = userEvent.setup();
    vi.mocked(exportService.download).mockResolvedValue({
      data: new Blob(["ok"]),
      headers: { "content-disposition": 'attachment; filename="retail.pdf"' },
    } as never);

    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId("kpi-value-tile-kpi")).toHaveTextContent("3.500 USD");
    });

    // Apply both crossFilter and globalFilter
    const tile1 = screen.getByTestId("dashboard-tile-tile-sheet-1");
    await user.click(within(tile1).getByRole("button", { name: "United Kingdom" }));
    await user.selectOptions(screen.getByLabelText("Lọc Danh mục"), "Electronics");

    // Open ExportDialog and click Xuất
    await user.click(screen.getByRole("button", { name: /Tải xuống/i }));
    expect(
      await screen.findByText(/Tệp xuất sẽ áp dụng đúng điều kiện lọc đang bật/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Xuất$/i }));

    await waitFor(() => {
      expect(exportService.download).toHaveBeenCalledWith(
        expect.objectContaining({
          dashboardId: "dash-retail-1",
          filters: {
            crossFilter: { field: "Country", value: "United Kingdom" },
            globalFilters: { Category: "Electronics" },
          },
        }),
      );
    });
  });

  it("shows auto-extracted charts + Studio CTA for uploaded tabular workbook without tiles, hides CTA for viewer/explorer", async () => {
    const user = userEvent.setup();
    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "wb-upload-1",
      workbookId: "wb-upload-1",
      workbookName: "DuLieuBanHang.xlsx",
      name: "DuLieuBanHang.xlsx",
      description: null,
      definition: JSON.stringify({
        previewType: "TABULAR",
        fileName: "DuLieuBanHang.xlsx",
        columns: ["Country", "Revenue"],
        totalRows: 2,
        labelColumn: "Country",
        metricColumn: "Revenue",
        primarySeries: [
          { name: "United Kingdom", value: 2000 },
          { name: "Germany", value: 900 },
        ],
        sampleRows: [
          { Country: "United Kingdom", Revenue: 2000 },
          { Country: "Germany", Revenue: 900 },
        ],
      }),
      dataAsOf: "2026-12-08T10:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: true,
      canDownload: true,
      canComment: true,
      canWebEdit: true,
    });
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-upload-1",
      name: "DuLieuBanHang.xlsx",
      fileName: "DuLieuBanHang.xlsx",
      totalRows: 2,
      returnedRows: 0,
      columnSchemas: [],
      rows: [],
    });

    const { unmount } = renderPage("/dashboards/wb-upload-1");

    const ctaBtn = await screen.findByRole("button", { name: /Thiết kế trong Studio/i });
    expect(screen.queryByText("Miền Bắc")).not.toBeInTheDocument();
    expect(screen.queryByText("Miền Nam")).not.toBeInTheDocument();

    await user.click(ctaBtn);
    expect(mockNavigate).toHaveBeenCalledWith("/sheets/new/edit?workbookId=wb-upload-1");
    unmount();

    // Explorer & Viewer must NOT see "Thiết kế trong Studio" (prevents /403)
    useAuthStore.setState({ role: "explorer" });
    renderPage("/dashboards/wb-upload-1");
    await screen.findByText(/Xem trước dữ liệu/i);
    expect(
      screen.queryByRole("button", { name: /Thiết kế trong Studio/i }),
    ).not.toBeInTheDocument();
  });
});
