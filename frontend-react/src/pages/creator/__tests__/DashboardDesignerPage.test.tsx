import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import DashboardDesignerPage from "../DashboardDesignerPage";
import { DEFAULT_WORKBOOK_ID, vizService } from "../../../services/viz.service";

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

describe("DashboardDesignerPage (UC17)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(vizService.getDashboards).mockResolvedValue([]);
    vi.mocked(vizService.getSheets).mockResolvedValue([]);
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

  it("renders 12-column grid canvas, available sheets and object tools", () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Sheets khả dụng")).toBeInTheDocument();
    expect(screen.getByText("Đối tượng hỗ trợ")).toBeInTheDocument();
    expect(screen.getByText(/Lưới 12 cột/i)).toBeInTheDocument();
    expect(screen.getByText("Thuộc tính Dashboard")).toBeInTheDocument();
  });

  it("loads real workbook sheets and persisted dashboard layout on mount (VAL-VIZ-14)", async () => {
    vi.mocked(vizService.getSheets).mockResolvedValue([
      {
        id: "sheet-uuid-1",
        workbookId: DEFAULT_WORKBOOK_ID,
        name: "Doanh thu theo quý",
        chartType: "BAR",
        config: {},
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
            id: "tile-text-1",
            tileType: "TEXT",
            title: "Ghi chú Q4",
            content: "Nội dung đã lưu sau F5",
            x: 0,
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
      expect(screen.getByText("Doanh thu theo quý")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Nhập tên dashboard...")).toHaveValue("Báo cáo đã lưu");
      expect(screen.getByDisplayValue("Chú thích nguồn bền vững")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Nội dung đã lưu sau F5")).toBeInTheDocument();
    });
  });

  it("switches device preview between desktop, tablet, and phone", () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    const tabletBtn = screen.getByText("Tablet");
    fireEvent.click(tabletBtn);

    expect(screen.getByText(/Chế độ tablet/i)).toBeInTheDocument();

    const phoneBtn = screen.getByText("Phone");
    fireEvent.click(phoneBtn);

    expect(screen.getByText(/Chế độ phone/i)).toBeInTheDocument();
  });

  it("adds objects such as Text and Filter and supports Undo/Redo (UC17 [4a])", () => {
    render(
      <MemoryRouter>
        <DashboardDesignerPage />
      </MemoryRouter>,
    );

    const undoBtn = screen.getByRole("button", { name: /Hoàn tác/i });
    const redoBtn = screen.getByRole("button", { name: /Làm lại/i });
    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    fireEvent.click(screen.getByText("Văn bản"));
    expect(screen.getByDisplayValue("Nhập ghi chú hoặc phân tích tại đây...")).toBeInTheDocument();
    expect(undoBtn).not.toBeDisabled();

    fireEvent.click(screen.getByText("Bộ lọc"));
    expect(screen.getByText("Bộ lọc nhanh: Vùng kinh doanh")).toBeInTheDocument();

    // Undo removes Filter
    fireEvent.click(undoBtn);
    expect(screen.queryByText("Bộ lọc nhanh: Vùng kinh doanh")).not.toBeInTheDocument();
    expect(redoBtn).not.toBeDisabled();

    // Redo restores Filter
    fireEvent.click(redoBtn);
    expect(screen.getByText("Bộ lọc nhanh: Vùng kinh doanh")).toBeInTheDocument();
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
});
