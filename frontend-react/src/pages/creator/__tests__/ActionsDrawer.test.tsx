import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ActionsDrawer from "../ActionsDrawer";
import { vizService, type DashboardActionDto } from "../../../services/viz.service";

vi.mock("../../../services/viz.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/viz.service")>();
  return {
    ...actual,
    vizService: {
      ...actual.vizService,
      getTrustedDomains: vi.fn(),
      saveDashboardActions: vi.fn(),
      updateTooltip: vi.fn(),
    },
  };
});

describe("ActionsDrawer (UC18)", () => {
  const initialActions: DashboardActionDto[] = [
    {
      id: "act-1",
      name: "Lọc theo vùng",
      actionType: "FILTER",
      triggerEvent: "SELECT",
      sourceSheetId: "Doanh số theo tháng",
      targetSheetId: "Top sản phẩm",
      config: { highlight: true },
    },
  ];

  const sheets = ["Doanh số theo tháng", "Top sản phẩm", "Cơ cấu kênh"];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(vizService.getTrustedDomains).mockResolvedValue({
      domains: ["bao-cao.congty.vn", "congty.vn", "davs.edu.vn", "analytics.company.com"],
    });
    vi.mocked(vizService.saveDashboardActions).mockResolvedValue({
      id: "dash-1",
      workbookId: "00000000-0000-0000-0000-000000000201",
      name: "Dash",
      sizeMode: "FIXED",
      tiles: [],
      actions: [],
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    });
    vi.mocked(vizService.updateTooltip).mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000301",
      workbookId: "00000000-0000-0000-0000-000000000201",
      name: "Doanh số theo tháng",
      chartType: "BAR",
      config: {},
      createdAt: "2026-11-16T00:00:00Z",
      updatedAt: "2026-11-16T00:00:00Z",
    });
  });

  it("renders list of current actions and allows deleting an action", async () => {
    const handleActionsChange = vi.fn();
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={sheets}
        actions={initialActions}
        onActionsChange={handleActionsChange}
      />,
    );

    expect(screen.getByText("Tương tác & Hành động (UC18)")).toBeInTheDocument();
    expect(screen.getByText("Lọc theo vùng")).toBeInTheDocument();

    const deleteBtn = screen.getByTitle("Xóa hành động");
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(handleActionsChange).toHaveBeenCalledWith([]);
    });
  });

  it("enforces ERR-VIZ-07 when source sheet equals target sheet", () => {
    const handleActionsChange = vi.fn();
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={sheets}
        actions={initialActions}
        onActionsChange={handleActionsChange}
      />,
    );

    fireEvent.click(screen.getByText("Thêm hành động"));
    expect(screen.getByText("Tạo hành động tương tác mới")).toBeInTheDocument();

    const targetSelect = screen.getByDisplayValue("Top sản phẩm");
    fireEvent.change(targetSelect, { target: { value: "Doanh số theo tháng" } });
    fireEvent.click(screen.getByText("Lưu hành động"));

    expect(
      screen.getByText(/ERR-VIZ-07: Sheet nguồn và sheet đích không được trùng nhau/i),
    ).toBeInTheDocument();
    expect(handleActionsChange).not.toHaveBeenCalled();
  });

  it("enforces BUS-VIZ-12 for non-HTTPS and untrusted domain https://example.com/reports", () => {
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={sheets}
        actions={initialActions}
        onActionsChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText("Thêm hành động"));
    fireEvent.change(screen.getByDisplayValue("Lọc dữ liệu (Filter)"), {
      target: { value: "URL" },
    });

    const urlInput = screen.getByPlaceholderText("https://bao-cao.congty.vn/reports");
    fireEvent.change(urlInput, { target: { value: "http://insecure-site.com" } });
    fireEvent.click(screen.getByText("Lưu hành động"));
    expect(
      screen.getByText(/BUS-VIZ-12: URL hành động bắt buộc phải dùng giao thức https:\/\/ bảo mật/i),
    ).toBeInTheDocument();

    fireEvent.change(urlInput, { target: { value: "https://example.com/reports" } });
    fireEvent.click(screen.getByText("Lưu hành động"));
    expect(screen.getByRole("alert")).toHaveTextContent(/example\.com/i);
    expect(screen.getByRole("alert")).toHaveTextContent(/BUS-VIZ-12/i);
  });

  it("persists actions via saveDashboardActions and saves Tooltip via updateTooltip", async () => {
    const handleActionsChange = vi.fn();
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={sheets}
        availableSheets={[
          { id: "00000000-0000-0000-0000-000000000301", name: "Doanh số theo tháng" },
        ]}
        actions={initialActions}
        onActionsChange={handleActionsChange}
        dashboardId="dash-1"
      />,
    );

    fireEvent.click(screen.getByText("Thêm hành động"));
    fireEvent.change(screen.getByDisplayValue("Lọc dữ liệu (Filter)"), {
      target: { value: "URL" },
    });
    fireEvent.change(screen.getByPlaceholderText("https://bao-cao.congty.vn/reports"), {
      target: { value: "https://bao-cao.congty.vn/reports" },
    });
    fireEvent.click(screen.getByText("Lưu hành động"));

    await waitFor(() => {
      expect(vizService.saveDashboardActions).toHaveBeenCalledWith(
        "00000000-0000-0000-0000-000000000201",
        "dash-1",
        expect.objectContaining({ actions: expect.any(Array) }),
      );
      expect(handleActionsChange).toHaveBeenCalled();
    });

    // Switch to Tooltip tab and save
    fireEvent.click(screen.getByText("Chỉnh sửa Tooltip"));
    fireEvent.click(screen.getByText("Lưu cấu hình Tooltip"));

    await waitFor(() => {
      expect(vizService.updateTooltip).toHaveBeenCalledWith(
        "00000000-0000-0000-0000-000000000201",
        "00000000-0000-0000-0000-000000000301",
        expect.objectContaining({ showTooltip: true }),
      );
    });
  });

  it("blocks saving FILTER action when dashboard has 0 sheets instead of using fake fallback names", () => {
    const handleActionsChange = vi.fn();
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={[]}
        actions={[]}
        onActionsChange={handleActionsChange}
        dashboardId="dash-1"
      />,
    );

    fireEvent.click(screen.getByText("Thêm hành động"));
    fireEvent.click(screen.getByText("Lưu hành động"));

    expect(screen.getByRole("alert")).toHaveTextContent(/Chưa có sheet nào/i);
    expect(vizService.saveDashboardActions).not.toHaveBeenCalled();
    expect(handleActionsChange).not.toHaveBeenCalled();
  });

  it("enforces ERR-VIZ-07 when dashboard has only 1 sheet", () => {
    const handleActionsChange = vi.fn();
    render(
      <ActionsDrawer
        open={true}
        onClose={vi.fn()}
        sheets={["Sheet duy nhất"]}
        actions={[]}
        onActionsChange={handleActionsChange}
      />,
    );

    fireEvent.click(screen.getByText("Thêm hành động"));
    fireEvent.click(screen.getByText("Lưu hành động"));

    expect(
      screen.getByText(/ERR-VIZ-07: Sheet nguồn và sheet đích không được trùng nhau/i),
    ).toBeInTheDocument();
    expect(handleActionsChange).not.toHaveBeenCalled();
  });
});
