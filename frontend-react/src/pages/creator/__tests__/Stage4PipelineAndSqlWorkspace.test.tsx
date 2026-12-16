import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import DataPipelinePage from "../DataPipelinePage";
import SqlWorkspacePage from "../SqlWorkspacePage";
import { pipelineService } from "../../../services/pipeline.service";
import { sqlWorkspaceService } from "../../../services/sql-workspace.service";
import { workbookService } from "../../../services/workbook.service";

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

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{`${loc.pathname}${loc.search}`}</div>;
}

describe("Stage 4 Day 15/12 — DataPipelinePage (5-Layer Vertical) & SqlWorkspacePage (Split Top/Bottom)", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-raw-1",
        name: "Doanh_Thu_Tho_Q4",
        project: "Sales",
        owner: "Creator",
        updated: "15/12/2026",
      },
    ]);

    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-raw-1",
      name: "Doanh_Thu_Tho_Q4",
      fileName: "raw.csv",
      totalRows: 7,
      returnedRows: 7,
      columnSchemas: [
        { name: "vung", dataType: "STRING", role: "DIMENSION" },
        { name: "doanh_thu", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        { vung: "  Mien Bac  ", doanh_thu: 100 },
        { vung: "  Mien Bac  ", doanh_thu: 100 }, // duplicate
        { vung: "Mien Nam", doanh_thu: 110 },
        { vung: "Mien Trung", doanh_thu: 105 },
        { vung: "Mien Tay", doanh_thu: 102 },
        { vung: "Mien Dong", doanh_thu: null }, // null
        { vung: "Ngoai Lai", doanh_thu: 99999 }, // IQR outlier
      ],
    });

    vi.mocked(pipelineService.listMySqlConnections).mockResolvedValue([
      {
        id: "mysql-conn-1",
        name: "MySQL Sales Local",
        host: "127.0.0.1",
        port: 3306,
        databaseName: "davs_sales",
        username: "root",
        status: "ACTIVE",
        lastTestedAt: "2026-12-15T10:00:00Z",
        createdBy: "u-1",
        createdAt: "2026-12-15T10:00:00Z",
        updatedAt: "2026-12-15T10:00:00Z",
      },
    ]);

    vi.mocked(pipelineService.testMySqlConnection).mockResolvedValue({
      connected: true,
      version: "8.0.36",
      message: "Kết nối thành công",
      tables: ["orders", "customers"],
      schemas: [],
    });

    vi.mocked(pipelineService.createMySqlConnection).mockResolvedValue({
      id: "mysql-conn-new",
      name: "MySQL Mới",
      host: "127.0.0.1",
      port: 3306,
      databaseName: "shop_db",
      username: "root",
      status: "ACTIVE",
      lastTestedAt: "2026-12-15T10:05:00Z",
      createdBy: "u-1",
      createdAt: "2026-12-15T10:05:00Z",
      updatedAt: "2026-12-15T10:05:00Z",
    });

    vi.mocked(sqlWorkspaceService.getSchema).mockResolvedValue([
      {
        tableName: "dataset",
        rowCount: 7,
        columns: [
          { name: "vung", dataType: "STRING", nullable: false },
          { name: "doanh_thu", dataType: "NUMBER", nullable: true },
        ],
      },
      {
        tableName: "orders",
        rowCount: 25,
        columns: [
          { name: "order_id", dataType: "INT", nullable: false },
          { name: "amount", dataType: "DECIMAL", nullable: false },
        ],
      },
    ]);

    vi.mocked(sqlWorkspaceService.executeSql).mockResolvedValue({
      statementType: "SELECT",
      columns: [
        { name: "vung", dataType: "STRING", nullable: false },
        { name: "doanh_thu", dataType: "NUMBER", nullable: true },
      ],
      rows: [
        { vung: "Mien Bac", doanh_thu: 100 },
        { vung: "Mien Nam", doanh_thu: 110 },
      ],
      totalRows: 2,
      affectedRows: 0,
      executionMs: 12,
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
      message: "Truy vấn thành công",
    });

    vi.mocked(sqlWorkspaceService.saveAsDataset).mockResolvedValue({
      id: "wb-clean-99",
      projectId: "proj-1",
      projectName: "Sales",
      name: "Doanh_Thu_Tho_Q4 (Clean)",
      description: null,
      currentVersion: 1,
      ownerId: "u-1",
      ownerName: "Creator",
      importStatus: "READY",
      needsReconnect: false,
      sizeBytes: 1024,
      fileName: "clean.csv",
      labels: [],
      createdAt: "2026-12-15T10:10:00Z",
      updatedAt: "2026-12-15T10:10:00Z",
    });

    vi.mocked(sqlWorkspaceService.listHistory).mockResolvedValue([
      {
        id: "hist-1",
        sourceType: "WORKBOOK",
        sourceId: "wb-raw-1",
        sqlText: "SELECT vung, SUM(doanh_thu) FROM dataset GROUP BY vung;",
        statementType: "SELECT",
        rowCount: 4,
        affectedRows: 0,
        executionMs: 9,
        status: "SUCCESS",
        executedAt: "2026-12-15T09:50:00Z",
      },
    ]);
  });

  it("renders all 5 vertical pipeline layers, profiles raw data, runs pipeline, and navigates to AI Studio / Chart Studio", async () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/sql-workspace" element={<LocationEcho />} />
          <Route path="/ai-studio" element={<LocationEcho />} />
          <Route path="/sheets/:id/edit" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    // All 5 layers visible vertically on one tab
    expect(screen.getByTestId("pipeline-layer-1")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-layer-2")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-layer-3")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-layer-4")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-layer-5")).toBeInTheDocument();

    // Layer 2 raw statistics loaded accurately (7 rows, 2 cols, 1 null, 1 duplicate)
    await waitFor(() => {
      expect(screen.getByTestId("stat-raw-rows")).toHaveTextContent("7");
      expect(screen.getByTestId("stat-raw-cols")).toHaveTextContent("2");
      expect(screen.getByTestId("stat-raw-nulls")).toHaveTextContent("1");
      expect(screen.getByTestId("stat-raw-duplicates")).toHaveTextContent("1");
    });

    // Layer 3: toggle switch works
    const iqrSwitch = screen.getByTestId("toggle-step-FILTER_OUTLIERS_IQR");
    expect(iqrSwitch).toHaveAttribute("aria-checked", "true");
    fireEvent.click(iqrSwitch);
    expect(iqrSwitch).toHaveAttribute("aria-checked", "false");
    fireEvent.click(iqrSwitch);
    expect(iqrSwitch).toHaveAttribute("aria-checked", "true");

    // Layer 5: Run Pipeline -> comparison table + clean preview + 2 CTA buttons
    fireEvent.click(screen.getByTestId("btn-run-pipeline"));

    await waitFor(() => {
      expect(screen.getByTestId("pipeline-comparison-table")).toBeInTheDocument();
      expect(screen.getByTestId("pipeline-clean-preview-table")).toBeInTheDocument();
      expect(sqlWorkspaceService.saveAsDataset).toHaveBeenCalledTimes(1);
    });

    // Click "Đưa vào AI Studio →"
    fireEvent.click(screen.getByTestId("btn-send-to-ai-studio"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/ai-studio?datasetId=wb-clean-99",
      );
    });
  });

  it("tests and saves a new MySQL connection from Layer 1 modal", async () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("btn-open-mysql-modal"));

    fireEvent.change(screen.getByTestId("mysql-input-name"), {
      target: { value: "MySQL Mới" },
    });
    fireEvent.change(screen.getByTestId("mysql-input-database"), {
      target: { value: "shop_db" },
    });

    fireEvent.click(screen.getByTestId("btn-test-mysql"));
    await waitFor(() => {
      expect(pipelineService.testMySqlConnection).toHaveBeenCalledWith(
        expect.objectContaining({
          host: "127.0.0.1",
          port: 3306,
          databaseName: "shop_db",
          username: "root",
        }),
      );
      expect(screen.getByTestId("mysql-test-success")).toHaveTextContent("8.0.36");
    });

    fireEvent.click(screen.getByTestId("btn-save-mysql"));
    await waitFor(() => {
      expect(pipelineService.createMySqlConnection).toHaveBeenCalledTimes(1);
    });
  });

  it("navigates from Pipeline Layer 4 directly to SQL Query Workspace with current dataset", async () => {
    render(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Routes>
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/sql-workspace" element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("btn-open-sql-workspace")).not.toBeDisabled();
    });

    fireEvent.click(screen.getByTestId("btn-open-sql-workspace"));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/sql-workspace?sourceType=WORKBOOK&sourceId=wb-raw-1",
      );
    });
  });

  it("supports collapsible schema tree, table click auto-insert, quick templates, Ctrl+Enter SQL execution, and 3 result tabs", async () => {
    render(
      <MemoryRouter initialEntries={["/sql-workspace"]}>
        <Routes>
          <Route path="/sql-workspace" element={<SqlWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Wait for schema tree to load
    await waitFor(() => {
      expect(screen.getByTestId("schema-table-orders")).toBeInTheDocument();
    });

    // Clicking table inserts SELECT * FROM orders LIMIT 50;
    fireEvent.click(screen.getByTestId("schema-table-orders"));
    const editor = screen.getByTestId("sql-editor-textarea") as HTMLTextAreaElement;
    expect(editor.value).toBe("SELECT * FROM orders LIMIT 50;");

    // Quick template GROUP BY
    fireEvent.click(screen.getByTestId("btn-sql-template-GROUP_BY"));
    expect(editor.value).toContain("GROUP BY");

    // Quick template UPDATE & DELETE
    fireEvent.click(screen.getByTestId("btn-sql-template-UPDATE"));
    expect(editor.value).toContain("UPDATE orders");
    fireEvent.click(screen.getByTestId("btn-sql-template-DELETE"));
    expect(editor.value).toContain("DELETE FROM orders");

    // Collapse & expand left sidebar
    fireEvent.click(screen.getByTestId("btn-toggle-sql-sidebar"));
    expect(screen.queryByTestId("sql-left-sidebar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("btn-toggle-sql-sidebar"));
    expect(screen.getByTestId("sql-left-sidebar")).toBeInTheDocument();

    // Execute SQL via Ctrl+Enter -> updates Data Grid immediately
    fireEvent.change(editor, { target: { value: "SELECT * FROM dataset LIMIT 50;" } });
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });

    await waitFor(() => {
      expect(sqlWorkspaceService.executeSql).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("sql-data-grid-table")).toBeInTheDocument();
      expect(screen.getByText("Mien Bac")).toBeInTheDocument();
      expect(screen.getByText("Mien Nam")).toBeInTheDocument();
    });

    // Switch to Schema tab
    fireEvent.click(screen.getByTestId("sql-tab-schema"));
    expect(screen.getByTestId("sql-panel-schema")).toBeInTheDocument();

    // Switch to History tab & click "Nạp lại"
    fireEvent.click(screen.getByTestId("sql-tab-history"));
    expect(screen.getByTestId("sql-panel-history")).toBeInTheDocument();
    expect(screen.getByText(/GROUP BY vung/i)).toBeInTheDocument();

    // Save as clean dataset modal
    fireEvent.click(screen.getByTestId("btn-open-save-dataset"));
    fireEvent.click(screen.getByTestId("btn-confirm-save-dataset"));
    await waitFor(() => {
      expect(sqlWorkspaceService.saveAsDataset).toHaveBeenCalledTimes(1);
    });
  });

  it("shows clear inline error banner when SQL execution is blocked or fails", async () => {
    vi.mocked(sqlWorkspaceService.executeSql).mockRejectedValueOnce({
      response: {
        data: {
          code: "ERR-PRJ-08",
          message: "Không được phép thực thi lệnh DDL nguy hiểm (DROP TABLE).",
        },
      },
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
      target: { value: "DROP TABLE dataset;" },
    });
    fireEvent.click(screen.getByTestId("btn-run-sql"));

    await waitFor(() => {
      expect(screen.getByTestId("sql-error-banner")).toHaveTextContent("DROP TABLE");
    });
  });

  it("resets SQL editor table query when switching back from MySQL table to Workbook dataset and shows 1,000-row cap note", async () => {
    vi.mocked(sqlWorkspaceService.getSchema).mockImplementation(async (sourceType) => {
      if (sourceType === "MYSQL") {
        return [
          {
            tableName: "mysql_sales",
            rowCount: 25,
            columns: [{ name: "region", dataType: "STRING", nullable: false }],
          },
        ];
      }
      return [
        {
          tableName: "dataset",
          rowCount: 12,
          columns: [{ name: "vung", dataType: "STRING", nullable: false }],
        },
      ];
    });

    render(
      <MemoryRouter initialEntries={["/sql-workspace"]}>
        <Routes>
          <Route path="/sql-workspace" element={<SqlWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    const editor = screen.getByTestId("sql-editor-textarea") as HTMLTextAreaElement;
    expect(screen.getByText(/tối đa 1\.000 dòng/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("schema-table-dataset")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "MySQL" }));
    await waitFor(() => {
      expect(screen.getByTestId("schema-table-mysql_sales")).toBeInTheDocument();
      expect(editor.value).toBe("SELECT * FROM mysql_sales LIMIT 50;");
    });

    fireEvent.click(screen.getByRole("button", { name: "Workbook" }));
    await waitFor(() => {
      expect(screen.getByTestId("schema-table-dataset")).toBeInTheDocument();
      expect(editor.value).toBe("SELECT * FROM dataset LIMIT 50;");
    });
  });
});
