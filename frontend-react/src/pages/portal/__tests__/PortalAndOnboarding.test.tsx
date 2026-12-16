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
      permanentDeleteRecycleBinItem: vi.fn(),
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
    removeFromCollection: vi.fn(),
    deleteCollection: vi.fn(),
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
    useWorkbookStore.setState({
      items: [],
      loading: false,
      load: vi.fn().mockResolvedValue(undefined),
    });
    vi.mocked(projectService.list).mockResolvedValue([]);
    vi.mocked(portalService.listFavorites).mockResolvedValue([]);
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

  it("HomePage gives viewer/explorer 4 clickable steps and syncs favorite stars from /v1/favorites (NN-GD1-04)", async () => {
    useAuthStore.getState().setSession({
      accessToken: "token",
      role: "viewer",
      name: "Người xem",
    });
    useWorkbookStore.setState({
      items: [
        {
          id: "wb-fav-1",
          name: "Doanh số Online Retail",
          project: "Default",
          owner: "Admin",
          updated: "08/12/2026",
          favorite: false,
        },
      ],
      loading: false,
      load: vi.fn().mockResolvedValue(undefined),
    });
    vi.mocked(portalService.listFavorites).mockResolvedValueOnce([
      {
        resourceType: "WORKBOOK",
        resourceId: "wb-fav-1",
        name: "Doanh số Online Retail",
        projectName: "Default",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/projects" element={<div>Projects Page</div>} />
          <Route path="/favorites" element={<div>Favorites Page Target</div>} />
          <Route path="/shared-with-me" element={<div>Shared Page Target</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Bắt đầu nhanh với DAVS (4 bước)")).toBeInTheDocument();
    expect(screen.getByText("Khám phá Dự án")).toBeInTheDocument();
    expect(screen.getByText("Xem & Lọc chéo")).toBeInTheDocument();
    expect(screen.getByText("Yêu thích & Bộ sưu tập")).toBeInTheDocument();
    expect(screen.getByText("Xuất báo cáo & Chia sẻ")).toBeInTheDocument();

    // All 4 viewer onboarding actions must be enabled (no disabled gray buttons)
    expect(screen.getByRole("button", { name: /Mở Khám phá \/ Dự án/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /Xem Dashboard gần đây/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Yêu thích" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Bộ sưu tập" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /Mở Chia sẻ với tôi/i })).not.toBeDisabled();

    // Favorite star on recent dashboard card syncs from portalService.listFavorites()
    expect(await screen.findByLabelText("Đã yêu thích")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mở Chia sẻ với tôi/i }));
    expect(await screen.findByText("Shared Page Target")).toBeInTheDocument();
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

  it("RecentsPage and SharedWithMePage render real data, Empty State on 200 [], and alert on 404/500 (NN-GD1-01)", async () => {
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

    vi.mocked(portalService.listSharedWithMe).mockResolvedValueOnce([
      {
        resourceType: "WORKBOOK",
        resourceId: "wb-shared-1",
        name: "Báo cáo Tài chính Q4",
        projectName: "Finance",
        sharedBy: "Nguyễn Văn A",
        permissionLevel: "INTERACT",
        message: "Mời anh xem số liệu mới",
        sharedAt: "2026-12-08T08:00:00Z",
      },
    ]);
    const { unmount: unmountShared } = render(
      <MemoryRouter>
        <SharedWithMePage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Báo cáo Tài chính Q4")).toBeInTheDocument();
    expect(screen.getByText(/Chia sẻ bởi: Nguyễn Văn A/)).toBeInTheDocument();
    expect(screen.getByText("Tương tác")).toBeInTheDocument();
    unmountShared();

    // NN-GD1-01: HTTP 404 must NOT be swallowed silently into fake empty — it surfaces Alert
    vi.mocked(portalService.listRecents).mockRejectedValueOnce({
      response: {
        status: 404,
        data: { code: "ERR-HTTP-404", message: "Không tìm thấy tài nguyên yêu cầu." },
      },
    });
    const { unmount: unmount404 } = render(
      <MemoryRouter>
        <RecentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("ERR-HTTP-404");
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

  it("CollectionsPage filters out existing items in Add dialog, removes items, and deletes collections (NN-GD1-05)", async () => {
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

    const allContentResponse = {
      projectId: null,
      projectName: "Tất cả dự án",
      breadcrumbs: [],
      items: [
        {
          id: "wb-99",
          resourceType: "WORKBOOK" as const,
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
    };

    vi.mocked(projectService.getContent).mockResolvedValue(allContentResponse);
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

    // Add first item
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

    // Opening Add dialog again filters out already-present Online Retail and shows clear notice
    fireEvent.click(screen.getByRole("button", { name: /Thêm nội dung/i }));
    expect(
      await screen.findByText("Tất cả Dự án và Workbook khả dụng đã có trong bộ sưu tập này."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thêm vào bộ sưu tập" })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Đóng" })[0]);

    // Remove item from collection
    vi.mocked(projectService.removeFromCollection).mockResolvedValueOnce({
      id: "col-1",
      name: "Báo cáo Điều hành",
      description: "Tổng hợp tuần",
      ownerId: "u1",
      itemCount: 0,
      items: [],
      createdAt: "2026-12-08T00:00:00Z",
      updatedAt: "2026-12-08T02:00:00Z",
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Gỡ Online Retail khỏi Báo cáo Điều hành/i }),
    );
    await waitFor(() => {
      expect(projectService.removeFromCollection).toHaveBeenCalledWith(
        "col-1",
        "WORKBOOK",
        "wb-99",
      );
      expect(screen.getByText("Bộ sưu tập này chưa có nội dung nào.")).toBeInTheDocument();
    });

    // Delete entire collection via ConfirmDialog
    vi.mocked(projectService.deleteCollection).mockResolvedValueOnce();
    fireEvent.click(screen.getByRole("button", { name: /Xóa bộ sưu tập Báo cáo Điều hành/i }));
    expect(await screen.findByText(/Xóa bộ sưu tập "Báo cáo Điều hành"\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận xóa" }));
    await waitFor(() => {
      expect(projectService.deleteCollection).toHaveBeenCalledWith("col-1");
      expect(screen.getByText("Chưa có bộ sưu tập nào")).toBeInTheDocument();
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

  it("RecycleBinPage confirms permanent deletion and removes the item cleanly (I3)", async () => {
    vi.mocked(portalService.listRecycleBin).mockResolvedValueOnce([
      {
        resourceType: "WORKBOOK",
        id: "wb-del-1",
        name: "Online Retail",
        parentProjectName: "Default",
        deletedAt: "2026-12-06T11:00:00Z",
        ownerName: "Site Administrator",
      },
    ]);
    vi.mocked(portalService.permanentDeleteRecycleBinItem).mockResolvedValueOnce();

    render(
      <MemoryRouter>
        <RecycleBinPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Online Retail")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Xóa vĩnh viễn/i }));
    expect(await screen.findByText("Xóa vĩnh viễn khỏi Thùng rác?")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("confirm-permanent-delete-btn"));

    await waitFor(() => {
      expect(portalService.permanentDeleteRecycleBinItem).toHaveBeenCalledWith("WORKBOOK", "wb-del-1");
      expect(screen.queryByText("Online Retail")).not.toBeInTheDocument();
    });
  });

  it("protects /recycle-bin and /projects/new routes from viewer and explorer while allowing creator and admin", () => {
    for (const path of ["/recycle-bin", "/projects/new"]) {
      const rule = routeAccess.find(([re]) => re.test(path));
      expect(rule).toBeDefined();
      expect(roleCan("viewer", rule![1])).toBe(false);
      expect(roleCan("explorer", rule![1])).toBe(false);
      expect(roleCan("creator", rule![1])).toBe(true);
      expect(roleCan("admin", rule![1])).toBe(true);
    }
  });
});
