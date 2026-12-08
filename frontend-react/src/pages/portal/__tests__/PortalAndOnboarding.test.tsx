import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "../../viewer/HomePage";
import FavoritesPage from "../FavoritesPage";
import RecentsPage from "../RecentsPage";
import SharedWithMePage from "../SharedWithMePage";
import CollectionsPage from "../CollectionsPage";
import RecycleBinPage from "../RecycleBinPage";
import { portalService } from "../../../services/portal.service";
import { projectService } from "../../../services/project.service";
import { dashboardService } from "../../../services/dashboard.service";
import { useAuthStore } from "../../../stores/auth.store";
import { useWorkbookStore } from "../../../stores/workbook.store";
import { roleCan, routeAccess } from "../../../common/permission-config/role-permissions";

vi.mock("../../../services/portal.service", async () => {
  const actual = await vi.importActual<typeof import("../../../services/portal.service")>(
    "../../../services/portal.service",
  );
  return {
    ...actual,
    portalService: {
      toggleFavorite: vi.fn(),
      listFavorites: vi.fn(),
      listRecents: vi.fn(),
      listSharedWithMe: vi.fn(),
      listRecycleBin: vi.fn(),
      restoreWorkbook: vi.fn(),
      restoreProject: vi.fn(),
    },
  };
});

vi.mock("../../../services/project.service", () => ({
  projectService: {
    list: vi.fn(),
    getContent: vi.fn(),
    listCollections: vi.fn(),
    createCollection: vi.fn(),
    addToCollection: vi.fn(),
  },
}));

vi.mock("../../../services/dashboard.service", () => ({
  dashboardService: {
    getView: vi.fn(),
  },
}));

vi.mock("../../../services/user.service", () => ({
  userService: {
    listLicenses: vi.fn().mockResolvedValue([]),
  },
}));

describe("5.1.4 Onboarding Quickstart & 5 Portal / Recycle Bin Pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAuthStore.getState().setSession({
      accessToken: "token",
      role: "creator",
      name: "Nhật Nam",
    });
    useWorkbookStore.setState({ items: [], loading: false });
    vi.mocked(projectService.list).mockResolvedValue([]);
    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "d1",
      workbookId: "w1",
      workbookName: "Online Retail",
      name: "Online Retail",
      description: null,
      definition: null,
      dataAsOf: "2026-12-08T00:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: true,
      canDownload: true,
      canComment: true,
      canWebEdit: true,
    });
  });

  it("HomePage shows 4-step Quickstart strip with collapse/reopen persistence and routes", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sheets/new/edit" element={<div>Studio Sheet Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Bắt đầu nhanh với DAVS (4 bước)")).toBeInTheDocument();
    expect(screen.getByText("Tải dữ liệu lên")).toBeInTheDocument();
    expect(screen.getByText("Kéo thả tạo biểu đồ (Sheet)")).toBeInTheDocument();
    expect(screen.getByText("Ghép thành Dashboard sống")).toBeInTheDocument();
    expect(screen.getByText("Chia sẻ & Xuất báo cáo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Thu gọn/i }));
    expect(screen.queryByText("Kéo thả tạo biểu đồ (Sheet)")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mở lại/i })).toBeInTheDocument();
    unmount();

    // Re-mounting reads persisted collapsed state, then reopening expands 4 cards and navigates
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sheets/new/edit" element={<div>Studio Sheet Page</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText("Kéo thả tạo biểu đồ (Sheet)")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mở lại/i }));
    expect(screen.getByText("Kéo thả tạo biểu đồ (Sheet)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tạo Sheet biểu đồ/i }));
    expect(await screen.findByText("Studio Sheet Page")).toBeInTheDocument();
  });

  it("HomePage keeps 4-step guide visible for viewer while disabling authoring shortcuts", () => {
    useAuthStore.getState().setSession({
      accessToken: "token",
      role: "viewer",
      name: "Người xem",
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/projects" element={<div>Projects Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Bắt đầu nhanh với DAVS (4 bước)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tải lên Workbook" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Kết nối DB" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Tạo Sheet biểu đồ/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Thiết kế Dashboard/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Mở Khám phá \/ Dự án/i }));
    expect(screen.getByText("Projects Page")).toBeInTheDocument();
  });

  it("FavoritesPage renders Empty State, Contract B favorites list, and toggles unfavorite", async () => {
    vi.mocked(portalService.listFavorites).mockResolvedValueOnce([]);
    const { unmount } = render(
      <MemoryRouter>
        <FavoritesPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Chưa có mục yêu thích nào")).toBeInTheDocument();
    unmount();

    vi.mocked(portalService.listFavorites).mockResolvedValueOnce([
      {
        resourceType: "WORKBOOK",
        resourceId: "wb-1",
        name: "Online Retail",
        projectName: "Default",
        updatedAt: "2026-12-06T10:00:00Z",
      },
    ]);
    vi.mocked(portalService.toggleFavorite).mockResolvedValueOnce({ favorited: false });

    render(
      <MemoryRouter>
        <FavoritesPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Online Retail")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bỏ yêu thích Online Retail/i }));
    await waitFor(() => {
      expect(portalService.toggleFavorite).toHaveBeenCalledWith("WORKBOOK", "wb-1");
      expect(screen.queryByText("Online Retail")).not.toBeInTheDocument();
    });
  });

  it("RecentsPage and SharedWithMePage render Contract B data and clean Empty States", async () => {
    vi.mocked(portalService.listRecents).mockResolvedValueOnce([
      {
        resourceType: "DASHBOARD",
        resourceId: "dash-9",
        name: "Doanh số Q4",
        projectName: "Sales",
        viewedAt: "2026-12-06T12:30:00Z",
      },
    ]);

    const { unmount } = render(
      <MemoryRouter>
        <RecentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Doanh số Q4")).toBeInTheDocument();
    expect(screen.getByText(/Dự án: Sales/)).toBeInTheDocument();
    unmount();

    vi.mocked(portalService.listSharedWithMe).mockResolvedValueOnce([]);
    const { unmount: unmountShared } = render(
      <MemoryRouter>
        <SharedWithMePage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Chưa có nội dung nào được chia sẻ với bạn"),
    ).toBeInTheDocument();
    unmountShared();

    // HTTP 404 falls back gracefully to EmptyState (no crash/white screen), while 500 surfaces Alert
    vi.mocked(portalService.listRecents).mockRejectedValueOnce({
      response: { status: 404, data: { code: "ERR-HTTP-404" } },
    });
    const { unmount: unmount404 } = render(
      <MemoryRouter>
        <RecentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Chưa có lịch sử xem gần đây")).toBeInTheDocument();
    unmount404();

    vi.mocked(portalService.listRecents).mockRejectedValueOnce({
      response: { status: 500, data: { code: "ERR-SYS-01", message: "Lỗi máy chủ nội bộ." } },
    });
    render(
      <MemoryRouter>
        <RecentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-SYS-01");
  });

  it("CollectionsPage handles empty state, ?new=1 creation, and adding real items", async () => {
    vi.mocked(projectService.listCollections).mockResolvedValueOnce([]);
    vi.mocked(projectService.createCollection).mockResolvedValueOnce({
      id: "col-1",
      name: "Báo cáo Điều hành",
      description: "Tổng hợp tuần",
      ownerId: "u1",
      itemCount: 0,
      items: [],
      createdAt: "2026-12-08T00:00:00Z",
      updatedAt: "2026-12-08T00:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/collections?new=1"]}>
        <CollectionsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Tạo bộ sưu tập mới")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tên bộ sưu tập/i), {
      target: { value: "Báo cáo Điều hành" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tạo bộ sưu tập" }));

    vi.mocked(projectService.getContent).mockResolvedValueOnce({
      projectId: null,
      projectName: "Tất cả dự án",
      breadcrumbs: [],
      items: [
        {
          id: "wb-99",
          resourceType: "WORKBOOK",
          name: "Online Retail",
          description: null,
          projectId: "p1",
          ownerId: "u1",
          ownerName: "Creator",
          permissionMode: "INHERIT",
          isDefault: false,
          currentVersion: 1,
          childCount: 0,
          allowedActions: ["VIEW"],
          updatedAt: "2026-12-08T00:00:00Z",
        },
      ],
      totalCount: 1,
    });
    vi.mocked(projectService.addToCollection).mockResolvedValueOnce({
      id: "col-1",
      name: "Báo cáo Điều hành",
      description: "Tổng hợp tuần",
      ownerId: "u1",
      itemCount: 1,
      items: [
        {
          collectionId: "col-1",
          resourceType: "WORKBOOK",
          resourceId: "wb-99",
          resourceName: "Online Retail",
          addedAt: "2026-12-08T01:00:00Z",
        },
      ],
      createdAt: "2026-12-08T00:00:00Z",
      updatedAt: "2026-12-08T01:00:00Z",
    });

    await waitFor(() => {
      expect(projectService.createCollection).toHaveBeenCalledWith({
        name: "Báo cáo Điều hành",
        description: undefined,
      });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Báo cáo Điều hành")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Thêm nội dung/i }));
    expect(await screen.findByText(/\[Workbook\] Online Retail/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thêm vào bộ sưu tập" }));
    await waitFor(() => {
      expect(projectService.addToCollection).toHaveBeenCalledWith("col-1", {
        resourceType: "WORKBOOK",
        resourceId: "wb-99",
      });
      expect(screen.getByText("Online Retail")).toBeInTheDocument();
    });
  });

  it("RecycleBinPage lists deleted items, restores workbook/project, and surfaces errors", async () => {
    vi.mocked(portalService.listRecycleBin).mockResolvedValueOnce([
      {
        resourceType: "WORKBOOK",
        id: "wb-del-1",
        name: "Online Retail",
        parentProjectName: "Default",
        deletedAt: "2026-12-06T11:00:00Z",
        ownerName: "Site Administrator",
      },
      {
        resourceType: "PROJECT",
        id: "prj-del-2",
        name: "Dự án Marketing Cũ",
        parentProjectName: "Root",
        deletedAt: "2026-12-06T11:30:00Z",
        ownerName: "Creator",
      },
    ]);
    vi.mocked(portalService.restoreWorkbook).mockResolvedValueOnce({
      id: "wb-del-1",
      projectId: "p-default",
      projectName: "Default",
      name: "Online Retail",
      description: null,
      currentVersion: 1,
      ownerId: "u1",
      ownerName: "Site Administrator",
      importStatus: "IMPORTED",
      needsReconnect: false,
      sizeBytes: 1024,
      fileName: "Online_Retail.xlsx",
      labels: [],
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-08T00:00:00Z",
    });
    vi.mocked(portalService.restoreProject).mockRejectedValueOnce({
      response: { data: { code: "ERR-PRJ-09", message: "Dự án đã quá thời hạn khôi phục." } },
    });

    render(
      <MemoryRouter>
        <RecycleBinPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Online Retail")).toBeInTheDocument();
    expect(screen.getByText("Dự án Marketing Cũ")).toBeInTheDocument();

    const restoreBtns = screen.getAllByRole("button", { name: /Khôi phục/i });
    fireEvent.click(restoreBtns[0]);
    await waitFor(() => {
      expect(portalService.restoreWorkbook).toHaveBeenCalledWith("wb-del-1");
      expect(screen.queryByText("Online Retail")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Khôi phục/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-PRJ-09");
  });

  it("protects /recycle-bin route from viewer and explorer while allowing creator and admin", () => {
    const rule = routeAccess.find(([re]) => re.test("/recycle-bin"));
    expect(rule).toBeDefined();
    expect(roleCan("viewer", rule![1])).toBe(false);
    expect(roleCan("explorer", rule![1])).toBe(false);
    expect(roleCan("creator", rule![1])).toBe(true);
    expect(roleCan("admin", rule![1])).toBe(true);
  });
});
