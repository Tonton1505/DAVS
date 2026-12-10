import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import ProjectsPage from "../ProjectsPage";
import { useAuthStore } from "../../../stores/auth.store";
import { useUIStore } from "../../../stores/ui.store";
import { projectService, type ProjectTreeNodeDto } from "../../../services/project.service";
import { workbookService } from "../../../services/workbook.service";
import { datasourceService } from "../../../services/datasource.service";
import {
  buildMiniChartPreview,
  clearWorkbookThumbnailCache,
  collectDescendantIds,
  filterAndSortExploreItems,
} from "../explore-utils";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../services/project.service", () => ({
  projectService: {
    getContent: vi.fn(),
    getTree: vi.fn(),
    rename: vi.fn(),
    move: vi.fn(),
    changeOwner: vi.fn(),
    deleteProject: vi.fn(),
    listCollections: vi.fn(),
    createCollection: vi.fn(),
    addToCollection: vi.fn(),
  },
}));

vi.mock("../../../services/workbook.service", () => ({
  workbookService: {
    getDataset: vi.fn(),
    update: vi.fn(),
    deleteWorkbook: vi.fn(),
    downloadVersion: vi.fn(),
  },
}));

vi.mock("../../../services/datasource.service", () => ({
  datasourceService: {
    list: vi.fn(),
  },
}));

vi.mock("../../../services/permission.service", () => ({
  formatPermissionMode: (mode: string) => mode,
  permissionService: {
    listRules: vi.fn().mockResolvedValue([]),
  },
}));

const SAMPLE_TREE: ProjectTreeNodeDto[] = [
  {
    id: "p1",
    name: "Kinh doanh",
    description: "Dự án kinh doanh",
    parentId: null,
    ownerId: "u1",
    permissionMode: "CUSTOM",
    isDefault: false,
    depth: 0,
    children: [
      {
        id: "p1-sub",
        name: "Khu vực Miền Nam",
        description: null,
        parentId: "p1",
        ownerId: "u1",
        permissionMode: "INHERIT",
        isDefault: false,
        depth: 1,
        children: [],
      },
    ],
  },
  {
    id: "p2",
    name: "Tài chính",
    description: "Dự án tài chính",
    parentId: null,
    ownerId: "u1",
    permissionMode: "LOCKED",
    isDefault: true,
    depth: 0,
    children: [],
  },
];

function renderExplore(path = "/projects") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:id" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProjectsPage — Tableau Explore (5.3.1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearWorkbookThumbnailCache();
    useAuthStore.setState({ role: "creator" });
    useUIStore.setState({ toasts: [] });

    vi.mocked(projectService.getTree).mockResolvedValue(SAMPLE_TREE);
    vi.mocked(projectService.getContent).mockResolvedValue({
      projectId: null,
      projectName: "Tất cả dự án",
      breadcrumbs: [],
      items: [
        {
          id: "p1",
          resourceType: "PROJECT",
          name: "Kinh doanh",
          description: "Dự án kinh doanh",
          projectId: null,
          ownerId: "u1",
          ownerName: "Creator",
          permissionMode: "CUSTOM",
          isDefault: false,
          currentVersion: 1,
          childCount: 2,
          allowedActions: ["VIEW", "RENAME", "MOVE", "CHANGE_PERMISSIONS", "DELETE"],
          updatedAt: "2026-12-01T10:00:00Z",
        },
        {
          id: "w1",
          resourceType: "WORKBOOK",
          name: "Online Retail",
          description: "Báo cáo bán lẻ đa quốc gia",
          projectId: "p1",
          ownerId: "u1",
          ownerName: "Nhật Nam",
          permissionMode: "INHERIT",
          isDefault: false,
          currentVersion: 3,
          childCount: 0,
          allowedActions: [
            "VIEW",
            "CHANGE_PERMISSIONS",
            "VERSION_HISTORY",
            "ADD_TO_COLLECTION",
            "DOWNLOAD",
            "DELETE",
          ],
          updatedAt: "2026-12-09T09:00:00Z",
        },
        {
          id: "w2",
          resourceType: "WORKBOOK",
          name: "Alpha Sales",
          description: "Báo cáo tổng hợp",
          projectId: "p1",
          ownerId: "u1",
          ownerName: "Nhật Nam",
          permissionMode: "INHERIT",
          isDefault: false,
          currentVersion: 1,
          childCount: 0,
          allowedActions: ["VIEW", "VERSION_HISTORY", "ADD_TO_COLLECTION", "DELETE"],
          updatedAt: "2026-12-05T09:00:00Z",
        },
      ],
      totalCount: 3,
    });

    vi.mocked(datasourceService.list).mockResolvedValue([
      {
        id: "ds1",
        name: "Kho dữ liệu Bán lẻ",
        description: "PostgreSQL Production",
        connectorType: "POSTGRESQL",
        mode: "EXTRACT",
        suggestedMode: "EXTRACT",
        status: "ACTIVE",
        ownerId: "u1",
        projectId: "p1",
        fileName: null,
        rowCount: 15000,
        certified: true,
        qualityWarning: null,
        sensitivity: null,
        dependentWorkbooksCount: 2,
        connection: null,
        schedule: null,
        lastRefreshedAt: "2026-12-08T08:00:00Z",
        createdAt: "2026-12-01T08:00:00Z",
        updatedAt: "2026-12-08T08:00:00Z",
      },
    ]);

    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "w1",
      name: "Online Retail",
      fileName: "online_retail.xlsx",
      totalRows: 500,
      returnedRows: 3,
      columnSchemas: [
        { name: "Country", dataType: "STRING", role: "DIMENSION" },
        { name: "Revenue", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        { Country: "United Kingdom", Revenue: 2000 },
        { Country: "Germany", Revenue: 900 },
        { Country: "France", Revenue: 600 },
      ],
    });
  });

  it("renders collapsible Project Tree on the left, expands/collapses branches, and navigates on click", async () => {
    const user = userEvent.setup();
    renderExplore();

    const sidebar = await screen.findByTestId("project-tree-sidebar");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(within(sidebar).getByText("Kinh doanh")).toBeInTheDocument();
    expect(within(sidebar).getByText("Khu vực Miền Nam")).toBeInTheDocument();
    expect(within(sidebar).getByText("Tài chính")).toBeInTheDocument();

    // Collapse child branch
    await user.click(within(sidebar).getByRole("button", { name: "Thu gọn Kinh doanh" }));
    expect(within(sidebar).queryByText("Khu vực Miền Nam")).not.toBeInTheDocument();

    // Expand child branch again
    await user.click(within(sidebar).getByRole("button", { name: "Mở rộng Kinh doanh" }));
    expect(within(sidebar).getByText("Khu vực Miền Nam")).toBeInTheDocument();

    // Click project node -> navigates
    await user.click(within(sidebar).getByRole("button", { name: "Tài chính" }));
    expect(mockNavigate).toHaveBeenCalledWith("/projects/p2");

    // Collapse entire tree sidebar
    await user.click(within(sidebar).getByRole("button", { name: "Thu gọn cây dự án" }));
    expect(screen.getByTestId("project-tree-sidebar")).toHaveAttribute("data-collapsed", "true");

    // Re-expand sidebar
    await user.click(screen.getByRole("button", { name: "Mở rộng cây dự án" }));
    expect(screen.getByTestId("project-tree-sidebar")).toHaveAttribute("data-collapsed", "false");
  });

  it("switches smoothly between Grid View (with real chart thumbnail) and clean List View table", async () => {
    const user = userEvent.setup();
    renderExplore();

    // Grid View default + real chart thumbnail
    const gridView = await screen.findByTestId("explore-grid-view");
    expect(gridView).toBeInTheDocument();

    await waitFor(() => {
      const thumb = screen.getByTestId("workbook-thumbnail-w1");
      expect(thumb).toHaveAttribute("data-has-real-chart", "true");
      expect(within(thumb).getByText(/Revenue theo Country/i)).toBeInTheDocument();
      expect(workbookService.getDataset).toHaveBeenCalledWith("w1", { preview: true });
    });

    // Switch to List View
    await user.click(screen.getByRole("button", { name: "Danh sách" }));
    const listView = await screen.findByTestId("explore-list-view");
    expect(listView).toBeInTheDocument();

    // Workbook row only exposes 2 primary buttons (Xem Dashboard + Quyền) + `...` menu (no scattered row icons)
    const wbRow = within(listView).getByTestId("explore-row-workbook-w1");
    expect(within(wbRow).getByRole("button", { name: "Xem Dashboard" })).toBeInTheDocument();
    expect(
      within(wbRow).getByRole("button", { name: "Phân quyền cho Online Retail" }),
    ).toBeInTheDocument();
    expect(
      within(wbRow).getByRole("button", { name: "Thao tác cho Online Retail" }),
    ).toBeInTheDocument();
    // No scattered delete/rename/history buttons visible outside `...` menu
    expect(within(wbRow).queryByTitle("Đổi tên")).not.toBeInTheDocument();
    expect(within(wbRow).queryByTitle("Xóa workbook")).not.toBeInTheDocument();
    expect(within(wbRow).queryByTitle("Lịch sử phiên bản")).not.toBeInTheDocument();
  });

  it("filters by content type (All / Project / Workbook / DataSource) and sorts A-Z, Z-A, and UpdatedAt", async () => {
    const user = userEvent.setup();
    renderExplore();

    await screen.findByTestId("explore-grid-view");

    // Filter -> Workbook only
    const filterGroup = screen.getByRole("group", { name: "Lọc loại nội dung" });
    await user.click(within(filterGroup).getByRole("button", { name: /Workbook/i }));
    expect(screen.getByTestId("explore-card-workbook-w1")).toBeInTheDocument();
    expect(screen.getByTestId("explore-card-workbook-w2")).toBeInTheDocument();
    expect(screen.queryByTestId("explore-card-project-p1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("explore-card-datasource-ds1")).not.toBeInTheDocument();

    // Sort A-Z -> Alpha Sales before Online Retail
    await user.selectOptions(screen.getByLabelText("Sắp xếp nội dung"), "name_asc");
    let cards = screen.getAllByTestId(/^explore-card-workbook-/);
    expect(cards[0]).toHaveAttribute("data-testid", "explore-card-workbook-w2");
    expect(cards[1]).toHaveAttribute("data-testid", "explore-card-workbook-w1");

    // Sort Z-A -> Online Retail before Alpha Sales
    await user.selectOptions(screen.getByLabelText("Sắp xếp nội dung"), "name_desc");
    cards = screen.getAllByTestId(/^explore-card-workbook-/);
    expect(cards[0]).toHaveAttribute("data-testid", "explore-card-workbook-w1");
    expect(cards[1]).toHaveAttribute("data-testid", "explore-card-workbook-w2");

    // Filter -> DataSource only
    await user.click(within(filterGroup).getByRole("button", { name: /Nguồn dữ liệu/i }));
    expect(screen.getByTestId("explore-card-datasource-ds1")).toBeInTheDocument();
    expect(screen.queryByTestId("explore-card-workbook-w1")).not.toBeInTheDocument();
  });

  it("exposes all 8 synchronized actions in Workbook ... menu and hides authoring actions for Viewer", async () => {
    const user = userEvent.setup();
    const { unmount } = renderExplore();

    await screen.findByTestId("explore-card-workbook-w1");
    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));

    const menu = screen.getByRole("menu", { name: "Menu thao tác Online Retail" });
    expect(within(menu).getByRole("menuitem", { name: "Xem Dashboard" })).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Thiết kế trong Studio" }),
    ).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Đổi tên / Sửa mô tả" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Di chuyển dự án" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Phân quyền" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Lịch sử phiên bản" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Thêm vào Bộ sưu tập" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Xóa (vào Thùng rác)" })).toBeInTheDocument();

    // Navigate to Studio
    await user.click(within(menu).getByRole("menuitem", { name: "Thiết kế trong Studio" }));
    expect(mockNavigate).toHaveBeenCalledWith("/sheets/new/edit?workbookId=w1");
    unmount();

    // Viewer role must not see Studio / Rename / Move, must not fetch /datasources (NN-GD3-01)
    vi.mocked(datasourceService.list).mockClear();
    useAuthStore.setState({ role: "viewer" });
    renderExplore();
    await screen.findByTestId("explore-card-workbook-w1");
    expect(datasourceService.list).not.toHaveBeenCalled();
    const viewerFilterGroup = screen.getByRole("group", { name: "Lọc loại nội dung" });
    expect(
      within(viewerFilterGroup).queryByRole("button", { name: /Nguồn dữ liệu/i }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));
    const viewerMenu = screen.getByRole("menu", { name: "Menu thao tác Online Retail" });
    expect(
      within(viewerMenu).queryByRole("menuitem", { name: "Thiết kế trong Studio" }),
    ).not.toBeInTheDocument();
    expect(
      within(viewerMenu).queryByRole("menuitem", { name: "Đổi tên / Sửa mô tả" }),
    ).not.toBeInTheDocument();
    expect(
      within(viewerMenu).queryByRole("menuitem", { name: "Di chuyển dự án" }),
    ).not.toBeInTheDocument();
  });

  it("renames workbook via PATCH /v1/workbooks/{id} immediately without F5 and surfaces 409 ERR-PRJ-06", async () => {
    const user = userEvent.setup();
    vi.mocked(workbookService.update)
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: { code: "ERR-PRJ-06", message: "Tên workbook đã tồn tại trong dự án này." },
        },
      })
      .mockResolvedValueOnce({
        id: "w1",
        projectId: "p1",
        projectName: "Kinh doanh",
        name: "Online Retail 2026",
        description: "Mô tả mới 2026",
        currentVersion: 3,
        ownerId: "u1",
        ownerName: "Nhật Nam",
        importStatus: "READY",
        needsReconnect: false,
        sizeBytes: 1024,
        fileName: "online_retail.xlsx",
        labels: [],
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-10T08:00:00Z",
      });

    renderExplore();
    await screen.findByTestId("explore-card-workbook-w1");

    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));
    await user.click(screen.getByRole("menuitem", { name: "Đổi tên / Sửa mô tả" }));

    const nameInput = screen.getByPlaceholderText(/1–255 ký tự/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Alpha Sales");
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));

    // 409 ERR-PRJ-06 error surfaces inline in dialog
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tên workbook đã tồn tại trong dự án này.",
    );

    // Fix name and submit -> updates immediately without F5
    await user.clear(nameInput);
    await user.type(nameInput, "Online Retail 2026");
    const descInput = screen.getByPlaceholderText(/mô tả ngắn gọn/i);
    await user.clear(descInput);
    await user.type(descInput, "Mô tả mới 2026");
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => {
      expect(workbookService.update).toHaveBeenLastCalledWith("w1", {
        name: "Online Retail 2026",
        description: "Mô tả mới 2026",
      });
    });

    expect(await screen.findByText("Online Retail 2026")).toBeInTheDocument();
    expect(screen.getByText("Mô tả mới 2026")).toBeInTheDocument();
  }, 15_000);

  it("moves workbook to another project via PATCH /v1/workbooks/{id} and removes from current folder immediately", async () => {
    const user = userEvent.setup();
    vi.mocked(workbookService.update).mockResolvedValueOnce({
      id: "w1",
      projectId: "p2",
      projectName: "Tài chính",
      name: "Online Retail",
      description: "Báo cáo bán lẻ đa quốc gia",
      currentVersion: 3,
      ownerId: "u1",
      ownerName: "Nhật Nam",
      importStatus: "READY",
      needsReconnect: false,
      sizeBytes: 1024,
      fileName: "online_retail.xlsx",
      labels: [],
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-10T08:30:00Z",
    });

    // Open inside project p1
    renderExplore("/projects/p1");
    await screen.findByTestId("explore-card-workbook-w1");

    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));
    await user.click(screen.getByRole("menuitem", { name: "Di chuyển dự án" }));

    const targetSelect = await screen.findByLabelText("Dự án đích");
    await user.selectOptions(targetSelect, "p2");
    await user.click(screen.getByRole("button", { name: "Di chuyển" }));

    await waitFor(() => {
      expect(workbookService.update).toHaveBeenCalledWith("w1", { projectId: "p2" });
    });

    // Moved out of p1 -> removed from view immediately without F5
    await waitFor(() => {
      expect(screen.queryByTestId("explore-card-workbook-w1")).not.toBeInTheDocument();
    });
  });

  it("deletes workbook into Recycle Bin via ... menu and adds to collection", async () => {
    const user = userEvent.setup();
    vi.mocked(projectService.listCollections).mockResolvedValueOnce([
      {
        id: "col-1",
        name: "Báo cáo tuần",
        description: null,
        ownerId: "u1",
        itemCount: 2,
        items: [],
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ]);
    vi.mocked(projectService.addToCollection).mockResolvedValueOnce({
      id: "col-1",
      name: "Báo cáo tuần",
      description: null,
      ownerId: "u1",
      itemCount: 3,
      items: [],
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    });
    vi.mocked(workbookService.deleteWorkbook).mockResolvedValueOnce();

    renderExplore();
    await screen.findByTestId("explore-card-workbook-w1");

    // Add to collection
    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));
    await user.click(screen.getByRole("menuitem", { name: "Thêm vào Bộ sưu tập" }));
    await user.click(await screen.findByRole("button", { name: "Thêm vào" }));
    await waitFor(() => {
      expect(projectService.addToCollection).toHaveBeenCalledWith("col-1", {
        resourceType: "WORKBOOK",
        resourceId: "w1",
      });
    });

    // Delete workbook into Recycle Bin
    await user.click(screen.getByRole("button", { name: "Thao tác cho Online Retail" }));
    await user.click(screen.getByRole("menuitem", { name: "Xóa (vào Thùng rác)" }));
    const confirmInput = screen.getByPlaceholderText("Online Retail");
    await user.type(confirmInput, "Online Retail");
    await user.click(screen.getByRole("button", { name: "Xác nhận xóa" }));

    await waitFor(() => {
      expect(workbookService.deleteWorkbook).toHaveBeenCalledWith("w1");
      expect(screen.queryByTestId("explore-card-workbook-w1")).not.toBeInTheDocument();
    });
  });

  it("syncs ?q= query parameter from global search into Explore search box (NN-GD3-03)", async () => {
    renderExplore("/projects?q=Online");

    const searchInput = await screen.findByPlaceholderText(/Tìm kiếm theo tên hoặc mô tả/i);
    expect(searchInput).toHaveValue("Online");

    await waitFor(() => {
      expect(projectService.getContent).toHaveBeenCalledWith(
        expect.objectContaining({ q: "Online" }),
      );
    });
    expect(screen.getByTestId("explore-card-workbook-w1")).toBeInTheDocument();
    expect(screen.queryByTestId("explore-card-workbook-w2")).not.toBeInTheDocument();
  });

  it("unit-tests explore-utils helpers (mini chart preview, descendant blocking, sorting)", () => {
    const preview = buildMiniChartPreview({
      workbookId: "w1",
      name: "Test",
      fileName: "t.xlsx",
      totalRows: 100,
      returnedRows: 2,
      columnSchemas: [
        { name: "Region", dataType: "STRING", role: "DIMENSION" },
        { name: "Sales", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        { Region: "North", Sales: 300 },
        { Region: "South", Sales: 150 },
      ],
    });
    expect(preview?.bars).toHaveLength(2);
    expect(preview?.bars[0].label).toBe("North");
    expect(preview?.bars[0].ratio).toBe(1);
    expect(preview?.bars[1].ratio).toBe(0.5);

    const descendants = collectDescendantIds(SAMPLE_TREE, "p1");
    expect(descendants.has("p1")).toBe(true);
    expect(descendants.has("p1-sub")).toBe(true);
    expect(descendants.has("p2")).toBe(false);

    const sorted = filterAndSortExploreItems(
      [
        {
          id: "1",
          resourceType: "WORKBOOK",
          name: "Zeta",
          description: null,
          projectId: null,
          ownerId: null,
          ownerName: "A",
          permissionMode: "INHERIT",
          isDefault: false,
          currentVersion: 1,
          childCount: 0,
          allowedActions: [],
          updatedAt: "2026-12-01T00:00:00Z",
        },
        {
          id: "2",
          resourceType: "WORKBOOK",
          name: "Alpha",
          description: null,
          projectId: null,
          ownerId: null,
          ownerName: "B",
          permissionMode: "INHERIT",
          isDefault: false,
          currentVersion: 1,
          childCount: 0,
          allowedActions: [],
          updatedAt: "2026-12-05T00:00:00Z",
        },
      ],
      { typeFilter: "WORKBOOK", query: "", sort: "name_asc" },
    );
    expect(sorted.map((s) => s.name)).toEqual(["Alpha", "Zeta"]);
  });
});
