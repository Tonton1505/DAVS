import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import client from "../../../lib/axios/client";
import Header from "../../../components/layout/Header";
import Sidebar from "../../../components/layout/Sidebar";
import { roleCan, routeAccess } from "../../../common/permission-config/role-permissions";
import { useAuthStore } from "../../../stores/auth.store";
import { useNotificationStore } from "../../../stores/notification.store";
import { aiStudioService } from "../../../services/ai-studio.service";
import { pipelineService } from "../../../services/pipeline.service";
import { sqlWorkspaceService } from "../../../services/sql-workspace.service";
import { vizService } from "../../../services/viz.service";
import { workbookService } from "../../../services/workbook.service";
import DataPipelinePage from "../DataPipelinePage";
import SqlWorkspacePage from "../SqlWorkspacePage";

vi.mock("../../../services/pipeline.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/pipeline.service")>();
  return {
    ...actual,
    pipelineService: {
      ...actual.pipelineService,
      listMySqlConnections: vi.fn(),
      createMySqlConnection: vi.fn(),
      testMySqlConnection: vi.fn(),
    },
  };
});

vi.mock("../../../services/sql-workspace.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../services/sql-workspace.service")>();
  return {
    ...actual,
    sqlWorkspaceService: {
      ...actual.sqlWorkspaceService,
      getSchema: vi.fn(),
      executeSql: vi.fn(),
      saveAsDataset: vi.fn(),
      listHistory: vi.fn(),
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

vi.mock("../../../services/ai-studio.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/ai-studio.service")>();
  return {
    ...actual,
    aiStudioService: {
      ...actual.aiStudioService,
      listJobs: vi.fn(),
    },
  };
});

vi.mock("../../../services/viz.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/viz.service")>();
  return {
    ...actual,
    vizService: {
      ...actual.vizService,
      getDashboards: vi.fn(),
    },
  };
});

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{`${loc.pathname}${loc.search}`}</div>;
}

function TestRoleGuard() {
  const role = useAuthStore((s) => s.role);
  const loc = useLocation();
  if (!role) return <Navigate to="/login" replace />;
  const rule = routeAccess.find(([re]) => re.test(loc.pathname));
  if (rule && !roleCan(role, rule[1])) return <Navigate to="/403" replace />;
  return <Outlet />;
}

describe("Stage 4 Day 16/12 — Data Lineage mini, Notification Center & RBAC QA Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession({
      accessToken: "test-jwt",
      role: "creator",
      name: "Nhật Nam",
    });
    useNotificationStore.setState({ items: [], loading: false });

    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-raw-1",
        name: "Doanh_Thu_Tho_Q4",
        project: "Sales",
        owner: "Nhật Nam",
        updated: "16/12/2026",
      },
    ]);

    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-raw-1",
      name: "Doanh_Thu_Tho_Q4",
      fileName: "raw.csv",
      totalRows: 5,
      returnedRows: 5,
      columnSchemas: [
        { name: "vung", dataType: "STRING", role: "DIMENSION" },
        { name: "doanh_thu", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        { vung: "Miền Bắc", doanh_thu: 120 },
        { vung: "Miền Nam", doanh_thu: 150 },
        { vung: "Miền Trung", doanh_thu: 130 },
        { vung: "Miền Tây", doanh_thu: null },
        { vung: "Miền Bắc", doanh_thu: 120 },
      ],
    });

    vi.mocked(pipelineService.listMySqlConnections).mockResolvedValue([
      {
        id: "mysql-1",
        name: "MySQL Production",
        host: "127.0.0.1",
        port: 3306,
        databaseName: "sales_db",
        username: "root",
        status: "ACTIVE",
        lastTestedAt: "2026-12-16T08:00:00Z",
        createdBy: "u-1",
        createdAt: "2026-12-16T08:00:00Z",
        updatedAt: "2026-12-16T08:00:00Z",
      },
    ]);

    vi.mocked(aiStudioService.listJobs).mockResolvedValue([
      {
        id: "job-ai-77",
        jobId: "job-ai-77",
        name: "Dự báo Doanh thu Q1",
        pipelineId: null,
        datasetId: "wb-raw-1",
        algorithm: "LINEAR_REGRESSION",
        targetColumn: "doanh_thu",
        featureColumns: ["vung"],
        hyperparams: {},
        computeResource: { type: "CPU", spec: "4 vCPU", cores: 4, memoryGb: 8 },
        status: "COMPLETED",
        metrics: { r2: 0.91 },
        clusterSizes: [],
        predictions: [],
        featureImportance: [],
        executionLogs: [],
        outputWorkbookId: "wb-clean-99",
      },
    ]);

    vi.mocked(vizService.getDashboards).mockResolvedValue([
      {
        id: "dash-q4-1",
        workbookId: "wb-raw-1",
        name: "Dashboard Doanh thu Q4",
        sizeMode: "FIXED",
        tiles: [],
        actions: [],
        createdAt: "2026-12-16T09:00:00Z",
        updatedAt: "2026-12-16T09:00:00Z",
      },
    ]);

    vi.mocked(sqlWorkspaceService.getSchema).mockResolvedValue([
      {
        tableName: "dataset",
        rowCount: 5,
        columns: [
          { name: "vung", dataType: "STRING", nullable: false },
          { name: "doanh_thu", dataType: "NUMBER", nullable: true },
        ],
      },
    ]);

    vi.mocked(sqlWorkspaceService.saveAsDataset).mockResolvedValue({
      id: "wb-clean-99",
      projectId: "proj-1",
      projectName: "Sales",
      name: "Doanh_Thu_Tho_Q4 (Clean)",
      description: null,
      currentVersion: 1,
      ownerId: "u-1",
      ownerName: "Nhật Nam",
      importStatus: "READY",
      needsReconnect: false,
      sizeBytes: 512,
      fileName: "clean.csv",
      labels: [],
      createdAt: "2026-12-16T10:00:00Z",
      updatedAt: "2026-12-16T10:00:00Z",
    });

    vi.mocked(sqlWorkspaceService.listHistory).mockResolvedValue([
      {
        id: "hist-sql-1",
        sourceType: "WORKBOOK",
        sourceId: "wb-raw-1",
        sqlText: "SELECT vung, AVG(doanh_thu) FROM dataset GROUP BY vung;",
        statementType: "SELECT",
        rowCount: 3,
        affectedRows: 0,
        executionMs: 8,
        status: "SUCCESS",
        executedAt: "2026-12-16T09:30:00Z",
      },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ role: null, name: "", accessToken: null, refreshToken: null });
  });

  // 1. DataPipelinePage — Data Lineage mini renders all 4 nodes & Source node jumps to SQL Workspace
  it("1. renders Data Lineage mini at bottom of /pipeline and jumps to source SQL Workspace on clicking Nguồn", async () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/sql-workspace" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("pipeline-lineage-section")).toBeInTheDocument();
    expect(screen.getByTestId("lineage-node-source")).toBeInTheDocument();
    expect(screen.getByTestId("lineage-node-pipeline")).toBeInTheDocument();
    expect(screen.getByTestId("lineage-node-clean")).toBeInTheDocument();
    expect(screen.getByTestId("lineage-node-downstream")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("lineage-node-ai-jobs")).toHaveTextContent("AI Jobs (1)");
      expect(screen.getByTestId("lineage-node-dashboards")).toHaveTextContent("Dashboards (1)");
    });

    fireEvent.click(screen.getByTestId("lineage-node-source"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/sql-workspace?sourceType=WORKBOOK&sourceId=wb-raw-1",
      );
    });
  });

  // 2. DataPipelinePage — Data Lineage mini Clean Dataset node jumps to Sheet Studio with clean workbookId
  it("2. jumps from Data Lineage mini Dữ liệu sạch node straight to Sheet Studio with clean workbookId", async () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/sheets/:id/edit" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("stat-raw-rows")).toHaveTextContent("5");
    });

    fireEvent.click(screen.getByTestId("btn-run-pipeline"));
    await waitFor(() => {
      expect(sqlWorkspaceService.saveAsDataset).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByTestId("lineage-node-clean"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/sheets/new/edit?workbookId=wb-clean-99",
      );
    });
  });

  // 3. DataPipelinePage — Data Lineage mini AI Jobs & Dashboards nodes jump directly to target resources
  it("3. jumps from Data Lineage mini AI Jobs and Dashboards nodes directly to matched resources", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/ai-studio" element={<LocationEcho />} />
          <Route path="/dashboards/:id" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("lineage-node-ai-jobs")).toHaveTextContent("Dự báo Doanh thu Q1");
    });

    fireEvent.click(screen.getByTestId("lineage-node-ai-jobs"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/ai-studio?datasetId=wb-raw-1&jobId=job-ai-77",
      );
    });
    unmount();

    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/dashboards/:id" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("lineage-node-dashboards")).toHaveTextContent(
        "Dashboard Doanh thu Q4",
      );
    });

    fireEvent.click(screen.getByTestId("lineage-node-dashboards"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent("/dashboards/dash-q4-1");
    });
  });

  // 4. DataPipelinePage — Switching to MySQL source loads schema tables & profiles remote table rows
  it("4. switches DataPipelinePage Layer 1 to MySQL source, loads tables and profiles rows", async () => {
    vi.mocked(sqlWorkspaceService.getSchema).mockResolvedValueOnce([
      {
        tableName: "orders",
        rowCount: 3,
        columns: [
          { name: "order_id", dataType: "INT", nullable: false },
          { name: "total", dataType: "DECIMAL", nullable: true },
        ],
      },
    ]);
    vi.mocked(sqlWorkspaceService.executeSql).mockResolvedValueOnce({
      statementType: "SELECT",
      columns: [
        { name: "order_id", dataType: "INT", nullable: false },
        { name: "total", dataType: "DECIMAL", nullable: true },
      ],
      rows: [
        { order_id: 1, total: 500 },
        { order_id: 2, total: null },
        { order_id: 3, total: 750 },
      ],
      totalRows: 3,
      affectedRows: 0,
      executionMs: 11,
      updatedSchema: [],
      message: "OK",
    });

    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("source-tab-mysql")).toHaveTextContent("MySQL (1)");
    });

    fireEvent.click(screen.getByTestId("source-tab-mysql"));

    await waitFor(() => {
      expect(sqlWorkspaceService.getSchema).toHaveBeenCalledWith("MYSQL", "mysql-1");
      expect(screen.getByTestId("stat-raw-rows")).toHaveTextContent("3");
      expect(screen.getByTestId("stat-raw-nulls")).toHaveTextContent("1");
    });
  });

  // 5. SqlWorkspacePage — UPDATE statement immediately updates Data Grid & shows affected row metadata
  it("5. immediately refreshes bottom Data Grid after DML UPDATE execution in SqlWorkspacePage", async () => {
    vi.mocked(sqlWorkspaceService.executeSql).mockResolvedValueOnce({
      statementType: "UPDATE",
      columns: [
        { name: "vung", dataType: "STRING", nullable: false },
        { name: "doanh_thu", dataType: "NUMBER", nullable: true },
      ],
      rows: [
        { vung: "Miền Bắc", doanh_thu: 200 },
        { vung: "Miền Nam", doanh_thu: 150 },
      ],
      totalRows: 2,
      affectedRows: 1,
      executionMs: 15,
      updatedSchema: [
        {
          tableName: "dataset",
          rowCount: 2,
          columns: [
            { name: "vung", dataType: "STRING", nullable: false },
            { name: "doanh_thu", dataType: "NUMBER", nullable: true },
          ],
        },
      ],
      message: "Đã cập nhật 1 dòng",
    });

    render(
      <MemoryRouter initialEntries={["/sql-workspace"]}>
        <Routes>
          <Route path="/sql-workspace" element={<SqlWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("btn-run-sql")).not.toBeDisabled();
    });

    fireEvent.change(screen.getByTestId("sql-editor-textarea"), {
      target: { value: "UPDATE dataset SET doanh_thu = 200 WHERE vung = 'Miền Bắc';" },
    });
    fireEvent.click(screen.getByTestId("btn-run-sql"));

    await waitFor(() => {
      expect(screen.getByTestId("sql-execution-meta")).toHaveTextContent("UPDATE");
      expect(screen.getByTestId("sql-execution-meta")).toHaveTextContent("Ảnh hưởng 1 dòng");
      expect(screen.getByTestId("sql-data-grid-table")).toHaveTextContent("200");
    });
  });

  // 6. SqlWorkspacePage — History tab reloads historical SQL query back into editor
  it("6. reloads a query from History tab back into SQL Editor when clicking Nạp lại", async () => {
    render(
      <MemoryRouter initialEntries={["/sql-workspace"]}>
        <Routes>
          <Route path="/sql-workspace" element={<SqlWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("sql-tab-history"));
    await waitFor(() => {
      expect(screen.getByText(/AVG\(doanh_thu\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Nạp lại" }));
    const editor = screen.getByTestId("sql-editor-textarea") as HTMLTextAreaElement;
    expect(editor.value).toBe("SELECT vung, AVG(doanh_thu) FROM dataset GROUP BY vung;");
  });

  // 7. Header Notification Center — fetches real /v1/notifications & displays unread count + list
  it("7. connects Header Bell to /v1/notifications, displays unread count badge and notification list", async () => {
    const getSpy = vi.spyOn(client, "get").mockResolvedValue({
      data: [
        {
          id: "n-1",
          title: "Pipeline Q4 hoàn tất",
          message: "Đã lọc 12 dòng ngoại lai và lưu dữ liệu sạch.",
          isRead: false,
          link: "/pipeline",
          createdAt: "2026-12-16T10:15:00Z",
        },
        {
          id: "n-2",
          title: "Mô hình AI Studio đạt R² = 0.94",
          message: "Linear Regression đã huấn luyện xong.",
          isRead: false,
          link: "/ai-studio",
          createdAt: "2026-12-16T10:20:00Z",
        },
        {
          id: "n-3",
          title: "Báo cáo đã được chia sẻ",
          message: "Admin chia sẻ Dashboard Doanh thu.",
          isRead: true,
          link: "/dashboards/d-1",
          createdAt: "2026-12-15T18:00:00Z",
        },
      ],
    } as never);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith("/v1/notifications");
      expect(screen.getByTestId("notification-unread-badge")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));

    expect(await screen.findByTestId("notification-popover")).toBeInTheDocument();
    expect(screen.getByText("Pipeline Q4 hoàn tất")).toBeInTheDocument();
    expect(screen.getByText("Mô hình AI Studio đạt R² = 0.94")).toBeInTheDocument();
    expect(screen.getByText("2 chưa đọc")).toBeInTheDocument();
    expect(screen.getAllByTestId("notification-unread-dot")).toHaveLength(2);
  });

  // 8. Header Notification Center — "Đánh dấu đã đọc tất cả" calls POST /v1/notifications/read-all
  it("8. marks all notifications read via POST /v1/notifications/read-all and clears unread badge", async () => {
    vi.spyOn(client, "get").mockResolvedValue({
      data: [
        {
          id: "n-10",
          title: "Thông báo chưa đọc 1",
          message: "Chi tiết 1",
          isRead: false,
        },
        {
          id: "n-11",
          title: "Thông báo chưa đọc 2",
          message: "Chi tiết 2",
          isRead: false,
        },
      ],
    } as never);
    const postSpy = vi.spyOn(client, "post").mockResolvedValue({ data: {} } as never);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("notification-unread-badge")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    const markAllBtn = await screen.findByTestId("btn-mark-all-read");
    expect(markAllBtn).not.toBeDisabled();

    fireEvent.click(markAllBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith("/v1/notifications/read-all");
      expect(screen.queryByTestId("notification-unread-badge")).not.toBeInTheDocument();
      expect(screen.queryByTestId("notification-unread-dot")).not.toBeInTheDocument();
      expect(screen.getByTestId("btn-mark-all-read")).toBeDisabled();
    });
  });

  // 9. Header Notification Center — clicking single notification marks read & navigates; error falls back to clean empty state
  it("9. marks individual notification read via PATCH and gracefully handles empty/error API state", async () => {
    vi.spyOn(client, "get").mockResolvedValueOnce({
      data: [
        {
          id: "n-single",
          title: "Mở AI Studio ngay",
          message: "Job mới vừa xong",
          isRead: false,
          link: "/ai-studio",
        },
      ],
    } as never);
    const patchSpy = vi.spyOn(client, "patch").mockResolvedValueOnce({ data: {} } as never);

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
        <Routes>
          <Route path="/" element={<div>Home</div>} />
          <Route path="/ai-studio" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("notification-unread-badge")).toHaveTextContent("1");
    });

    vi.spyOn(client, "get").mockResolvedValueOnce({
      data: [
        {
          id: "n-single",
          title: "Mở AI Studio ngay",
          message: "Job mới vừa xong",
          isRead: false,
          link: "/ai-studio",
        },
      ],
    } as never);
    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    fireEvent.click(await screen.findByTestId("notification-item-n-single"));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith("/v1/notifications/n-single/read");
      expect(screen.getByTestId("location-echo")).toHaveTextContent("/ai-studio");
    });
    unmount();

    // Error fallback renders clean empty state without throwing
    useNotificationStore.setState({ items: [], loading: false });
    vi.spyOn(client, "get").mockRejectedValue(new Error("Network 404"));
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    expect(await screen.findByTestId("notification-empty-state")).toHaveTextContent(
      "Chưa có thông báo mới.",
    );
  });

  // 10. Viewer RBAC enforcement — hides Data & AI menu and redirects /pipeline & /sql-workspace to /403
  it("10. blocks Viewer role from Data & AI Sidebar items and redirects /pipeline & /sql-workspace to /403", async () => {
    useAuthStore.getState().setSession({
      accessToken: "viewer-jwt",
      role: "viewer",
      name: "Viewer User",
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Data & AI")).not.toBeInTheDocument();
    expect(screen.queryByText("Data Pipeline")).not.toBeInTheDocument();
    expect(screen.queryByText("SQL Workspace")).not.toBeInTheDocument();
    expect(screen.queryByText("AI Studio")).not.toBeInTheDocument();
    expect(screen.queryByText("Stories")).not.toBeInTheDocument();
    unmount();

    for (const forbiddenPath of ["/pipeline", "/sql-workspace", "/ai-studio", "/stories"]) {
      const { unmount: unmountRoute } = render(
        <MemoryRouter initialEntries={[forbiddenPath]}>
          <Routes>
            <Route element={<TestRoleGuard />}>
              <Route path="/pipeline" element={<div>Pipeline Allowed</div>} />
              <Route path="/sql-workspace" element={<div>SQL Allowed</div>} />
              <Route path="/ai-studio" element={<div>AI Allowed</div>} />
              <Route path="/stories" element={<div>Stories Allowed</div>} />
              <Route path="/403" element={<div data-testid="forbidden-403">403 Forbidden</div>} />
            </Route>
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByTestId("forbidden-403")).toBeInTheDocument();
      unmountRoute();
    }
  });
});
