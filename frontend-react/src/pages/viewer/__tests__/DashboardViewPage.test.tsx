import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import DashboardViewPage from "../DashboardViewPage";
import { dashboardService } from "../../../services/dashboard.service";
import { customViewService } from "../../../services/custom-view.service";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ id: "00000000-0000-0000-0000-000000000501" }),
  };
});

vi.mock("../../../services/dashboard.service", () => ({
  dashboardService: {
    getView: vi.fn(),
    query: vi.fn(),
  },
}));

vi.mock("../../../services/custom-view.service", () => ({
  customViewService: {
    list: vi.fn(),
    create: vi.fn(),
    setDefault: vi.fn(),
    setShared: vi.fn(),
    delete: vi.fn(),
    saveAsWorkbook: vi.fn(),
  },
}));

vi.mock("../../../services/project.service", () => ({
  projectService: {
    list: vi.fn().mockResolvedValue([{ id: "p1", name: "Dự án Marketing", isDefault: false }]),
  },
}));

vi.mock("../../../stores/auth.store", () => ({
  useAuthStore: (selector: (s: { role: string }) => unknown) => selector({ role: "creator" }),
}));

describe("DashboardViewPage (UC19 & UC20)", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000501",
      workbookId: "wb-1",
      workbookName: "Báo cáo doanh số Q4",
      name: "Dashboard Doanh Số Toàn Quốc",
      description: "Tổng hợp doanh thu",
      definition: "{}",
      dataAsOf: "2026-11-16T12:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: true,
      canDownload: true,
      canComment: true,
      canWebEdit: true,
    });

    vi.mocked(dashboardService.query).mockResolvedValue({
      dashboardId: "00000000-0000-0000-0000-000000000501",
      chartId: null,
      appliedFilters: { region: "Tất cả vùng" },
      totalRows: 2,
      data: [
        { month: "T1", value: 82, region: "Miền Bắc", Vung: "Miền Bắc" },
        { month: "T2", value: 96, region: "Miền Nam", Vung: "Miền Nam" },
      ],
      dataAsOf: "2026-11-16T12:00:00Z",
    });

    vi.mocked(customViewService.list).mockResolvedValue([
      {
        id: "cv-1",
        dashboardId: "00000000-0000-0000-0000-000000000501",
        name: "View Miền Bắc",
        filters: { region: "Miền Bắc" },
        parameters: { top: 5 },
        isDefault: false,
        isShared: true,
        ownerId: "u-1",
        ownerName: "Nguyễn Văn A",
        createdAt: "2026-11-16T10:00:00Z",
        updatedAt: "2026-11-16T10:00:00Z",
      },
    ]);
  });

  it("renders dashboard title, breadcrumb and dataAsOf timestamp", async () => {
    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Dashboard Doanh Số Toàn Quốc").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Báo cáo doanh số Q4/)).toBeInTheDocument();
      expect(screen.getByText(/dataAsOf/)).toBeInTheDocument();
    });
  });

  it("allows changing region and resetting filters", async () => {
    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Dashboard Doanh Số Toàn Quốc").length).toBeGreaterThanOrEqual(1);
    });

    const regionSelect = screen.getByRole("combobox");
    fireEvent.change(regionSelect, { target: { value: "Miền Nam" } });

    expect(screen.getByDisplayValue("Miền Nam")).toBeInTheDocument();

    const resetButton = screen.getByRole("button", { name: "Đặt lại" });
    fireEvent.click(resetButton);

    expect(screen.getByDisplayValue("Tất cả vùng")).toBeInTheDocument();
  });

  it("opens Custom Views modal when clicking Custom Views button", async () => {
    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Góc nhìn tùy chỉnh")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Góc nhìn tùy chỉnh"));

    await waitFor(() => {
      expect(screen.getByText("View tùy chỉnh (Custom Views)")).toBeInTheDocument();
      expect(screen.getByText("View Miền Bắc")).toBeInTheDocument();
    });
  });

  it("opens Save-As modal when clicking Lưu bản riêng", async () => {
    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Lưu bản riêng")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Lưu bản riêng"));

    await waitFor(() => {
      expect(screen.getByText("Lưu bản sao workbook (Save-As)")).toBeInTheDocument();
    });
  });

  it("toggles comments panel when clicking Bình luận", async () => {
    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Bình luận")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Bình luận"));

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Viết bình luận/)).toBeInTheDocument();
    });
  });

  it("queries /api/v1/dashboards/query and reflects RLS-filtered rows (BUS-VIZ-15)", async () => {
    vi.mocked(dashboardService.query).mockResolvedValue({
      dashboardId: "00000000-0000-0000-0000-000000000501",
      chartId: null,
      appliedFilters: { region: "Tất cả vùng" },
      totalRows: 2,
      data: [
        { month: "T1", value: 82, region: "Miền Bắc", Vung: "Miền Bắc" },
        { month: "T4", value: 118, region: "Miền Bắc", Vung: "Miền Bắc" },
      ],
      dataAsOf: "2026-11-16T12:00:00Z",
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(dashboardService.query).toHaveBeenCalledWith(
        expect.objectContaining({
          dashboardId: "00000000-0000-0000-0000-000000000501",
        }),
      );
      expect(screen.getByText(/Tổng: 200 triệu \(2 bản ghi\)/)).toBeInTheDocument();
      expect(screen.getByText(/Tổng hợp theo khu vực \(1 vùng được phép xem\)/)).toBeInTheDocument();
      expect(screen.getByText("Miền Bắc", { selector: "div" })).toBeInTheDocument();
    });
  });

  it("renders interactive RLS charts instead of .twb file card even if backend returns Q4 FILE previewType", async () => {
    vi.mocked(dashboardService.getView).mockResolvedValueOnce({
      id: "00000000-0000-0000-0000-000000000501",
      workbookId: "00000000-0000-0000-0000-000000000401",
      workbookName: "Báo cáo bán hàng Q4",
      name: "Tổng quan kinh doanh",
      description: "Dashboard Q4",
      definition: JSON.stringify({
        fileName: "Báo cáo bán hàng Q4.twb",
        sizeBytes: 0,
        previewType: "FILE",
      }),
      dataAsOf: "2026-12-15T10:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: false,
      canDownload: true,
      canComment: true,
      canWebEdit: false,
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Doanh số theo tháng")).toBeInTheDocument();
      expect(screen.getByText("Doanh số theo vùng")).toBeInTheDocument();
      expect(screen.queryByText(/Tệp đã lưu:/)).not.toBeInTheDocument();
    });
  });

  it("disables banner Reset, Undo, and all filter controls when canFilter is false (UC19 [3a])", async () => {
    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000501",
      workbookId: "wb-1",
      workbookName: "Báo cáo doanh số Q4",
      name: "Dashboard Doanh Số Toàn Quốc",
      description: "Tổng hợp doanh thu",
      definition: "{}",
      dataAsOf: "2026-11-16T12:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: false,
      canDownload: true,
      canComment: true,
      canWebEdit: false,
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Đặt lại" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Hoàn tác" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Đặt lại bộ lọc" })).toBeDisabled();
      expect(screen.getByRole("combobox")).toBeDisabled();
      expect(screen.getByRole("slider")).toBeDisabled();
    });
  });

  it("navigates Chỉnh sửa to SCR-20 Web Edit (/explore/{workbookId}) and shows Vietnamese ERR-PRJ-06 in Save-As", async () => {
    vi.mocked(customViewService.saveAsWorkbook).mockRejectedValue({
      response: {
        data: {
          code: "ERR-PRJ-06",
          message: "Workbook cùng tên đã tồn tại trong dự án đích. Vui lòng chọn tên khác.",
        },
      },
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Chỉnh sửa")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Chỉnh sửa"));
    expect(mockNavigate).toHaveBeenCalledWith("/explore/wb-1");

    fireEvent.click(screen.getByText("Lưu bản riêng"));
    await waitFor(() => {
      expect(screen.getByText("Lưu bản sao")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Lưu bản sao"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/ERR-PRJ-06/i);
      expect(screen.getByRole("alert")).toHaveTextContent(/Workbook cùng tên đã tồn tại/i);
    });
  });

  it("renders tabular workbook view and shows ExportDialog on Tải xuống click", async () => {
    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "ed7a2861-5e27-48bd-85f5-1ed52608f015",
      workbookId: "ed7a2861-5e27-48bd-85f5-1ed52608f015",
      workbookName: "Online Retail",
      name: "Online Retail",
      description: "Sales dataset",
      definition: JSON.stringify({
        fileName: "Online_Retail.xlsx",
        previewType: "TABULAR",
        columns: ["InvoiceNo", "Country"],
        totalRows: 500,
        sampleRows: [{ InvoiceNo: "536365", Country: "United Kingdom" }],
        labelColumn: "Country",
        metricColumn: "Quantity",
        primarySeries: [{ name: "United Kingdom", value: 420 }],
      }),
      dataAsOf: "2026-12-05T06:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: true,
      canDownload: true,
      canComment: true,
      canWebEdit: true,
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Online Retail").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("536365")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Tải xuống/ }));

    await waitFor(() => {
      expect(screen.getByText("Xuất báo cáo")).toBeInTheDocument();
    });
  });

  it("displays forbidden message instead of fallback view on HTTP 403", async () => {
    vi.mocked(dashboardService.getView).mockRejectedValue({
      response: {
        status: 403,
        data: { code: "ERR-PRJ-03", message: "Bạn không có quyền thực hiện thao tác này." },
      },
    });

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Bạn không có quyền thực hiện thao tác này.",
      );
      expect(screen.queryByRole("button", { name: /Tải xuống/ })).not.toBeInTheDocument();
    });
  });

  it("hides unfiltered totals and regions while initial RLS query is still in flight", async () => {
    let resolveQuery: ((value: unknown) => void) | undefined;
    vi.mocked(dashboardService.query).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve as (value: unknown) => void;
        }),
    );

    render(
      <MemoryRouter>
        <DashboardViewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Đang áp dụng phân quyền dữ liệu \(RLS\)/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/1774 triệu/)).not.toBeInTheDocument();

    resolveQuery?.({
      dashboardId: "00000000-0000-0000-0000-000000000501",
      chartId: null,
      appliedFilters: { region: "Tất cả vùng" },
      totalRows: 1,
      data: [{ month: "T1", value: 120, region: "Miền Bắc", Vung: "Miền Bắc" }],
      dataAsOf: "2026-12-16T12:00:00Z",
    });

    await waitFor(() => {
      expect(screen.getByText(/Tổng: 120 triệu \(1 bản ghi\)/)).toBeInTheDocument();
      expect(screen.getByText("Miền Bắc", { selector: "div" })).toBeInTheDocument();
    });
  });
});
