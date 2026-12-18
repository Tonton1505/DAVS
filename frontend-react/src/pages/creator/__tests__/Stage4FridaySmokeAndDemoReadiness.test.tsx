import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  roleCan,
  routeAccess,
} from "../../../common/permission-config/role-permissions";
import SheetChartRenderer from "../../../components/viz/SheetChartRenderer";
import {
  aiStudioService,
  DEFAULT_AI_ALGORITHMS,
} from "../../../services/ai-studio.service";
import { dashboardService } from "../../../services/dashboard.service";
import { storyService } from "../../../services/story.service";
import { vizService } from "../../../services/viz.service";
import { workbookService } from "../../../services/workbook.service";
import { useAuthStore } from "../../../stores/auth.store";
import {
  buildCategorySeries,
  filterDatasetRows,
} from "../../../utils/chart-aggregator";
import AiStudioPage from "../AiStudioPage";
import StoriesPage from "../StoriesPage";

vi.mock("../../../services/ai-studio.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../services/ai-studio.service")>();
  return {
    ...actual,
    aiStudioService: {
      ...actual.aiStudioService,
      getAlgorithms: vi.fn(),
      listCleanPipelines: vi.fn(),
      listJobs: vi.fn(),
      createJob: vi.fn(),
      exportWorkbook: vi.fn(),
    },
  };
});

vi.mock("../../../services/story.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/story.service")>();
  return {
    ...actual,
    storyService: {
      ...actual.storyService,
      list: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
    },
  };
});

vi.mock("../../../services/dashboard.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../services/dashboard.service")>();
  return {
    ...actual,
    dashboardService: {
      ...actual.dashboardService,
      getView: vi.fn(),
    },
  };
});

vi.mock("../../../services/workbook.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../services/workbook.service")>();
  return {
    ...actual,
    workbookService: {
      ...actual.workbookService,
      list: vi.fn(),
      getDataset: vi.fn(),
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

describe("Stage 4 Friday (Đình Hiếu) — Final Code Freeze Smoke Test & 19/12 Demo Readiness", () => {
  const repoRoot = path.resolve(__dirname, "../../../../../");
  const feRoot = path.resolve(__dirname, "../../../../");

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession({
      accessToken: "demo-creator-token",
      role: "creator",
      name: "Đình Hiếu",
    });
    vi.mocked(aiStudioService.getAlgorithms).mockResolvedValue([...DEFAULT_AI_ALGORITHMS]);
    vi.mocked(aiStudioService.listCleanPipelines).mockResolvedValue([
      {
        pipelineId: "pipe-demo-1912",
        pipelineName: "Pipeline Làm Sạch Doanh Thu Q4",
        cleanWorkbookId: "wb-demo-clean",
      },
    ]);
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([]);
    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-demo-clean",
        name: "Du_Lieu_Ban_Hang_Clean",
        project: "Default",
        owner: "Đình Hiếu",
        updated: "18/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-demo-clean",
      name: "Du_Lieu_Ban_Hang_Clean",
      fileName: "Du_Lieu_Ban_Hang_Raw.csv",
      totalRows: 19,
      returnedRows: 19,
      columnSchemas: [
        { name: "Vung", dataType: "STRING", role: "DIMENSION" },
        { name: "Danh_Muc", dataType: "STRING", role: "DIMENSION" },
        { name: "So_Luong", dataType: "NUMBER", role: "MEASURE" },
        { name: "Don_Gia", dataType: "NUMBER", role: "MEASURE" },
        { name: "Chi_Phi_Quang_Cao", dataType: "NUMBER", role: "MEASURE" },
        { name: "Doanh_Thu", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        {
          Vung: "Miền Bắc",
          Danh_Muc: "Thiết bị số",
          So_Luong: 12,
          Don_Gia: 2500000,
          Chi_Phi_Quang_Cao: 1500000,
          Doanh_Thu: 30000000,
        },
        {
          Vung: "Miền Nam",
          Danh_Muc: "Phần mềm",
          So_Luong: 20,
          Don_Gia: 1800000,
          Chi_Phi_Quang_Cao: 1800000,
          Doanh_Thu: 36000000,
        },
        {
          Vung: "Miền Trung",
          Danh_Muc: "Phụ kiện",
          So_Luong: 15,
          Don_Gia: 900000,
          Chi_Phi_Quang_Cao: 700000,
          Doanh_Thu: 13500000,
        },
      ],
    });
    vi.mocked(vizService.getDashboards).mockResolvedValue([]);
    vi.mocked(storyService.list).mockResolvedValue([]);
    vi.mocked(dashboardService.getView).mockRejectedValue(new Error("offline"));
  });

  it("1. verifies Du_Lieu_Ban_Hang_Raw.csv demo dataset contains Null, Duplicate & Outlier rows for live Pipeline demo", () => {
    const csvPath = path.join(feRoot, "public", "Du_Lieu_Ban_Hang_Raw.csv");
    expect(fs.existsSync(csvPath)).toBe(true);

    const lines = fs
      .readFileSync(csvPath, "utf-8")
      .trim()
      .split(/\r?\n/);
    expect(lines[0]).toBe(
      "Ma_Don,Ngay_Ban,Vung,Danh_Muc,So_Luong,Don_Gia,Chi_Phi_Quang_Cao,Doanh_Thu",
    );
    expect(lines.length).toBeGreaterThanOrEqual(20);

    const dataLines = lines.slice(1);
    // Must contain intentional empty/Null cells
    const hasNullRow = dataLines.some((line) => line.includes(",,") || line.endsWith(","));
    expect(hasNullRow).toBe(true);

    // Must contain intentional exact duplicate rows for Deduplicate step
    const uniqueLines = new Set(dataLines);
    expect(uniqueLines.size).toBeLessThan(dataLines.length);

    // Must contain extreme outlier row (999000000) for IQR Outlier step
    expect(dataLines.some((line) => line.includes("999000000"))).toBe(true);
  });

  it("2. seeds the exact 3-slide presentation Story (Tổng quan → Phân tích chi tiết → Kết quả dự báo AI) in 1 click", async () => {
    vi.mocked(storyService.create).mockImplementation(async (payload) => ({
      id: "story-demo-1912",
      name: payload.name,
      description: payload.description ?? null,
      slides: payload.slides,
      createdAt: "2026-12-18T00:00:00Z",
      updatedAt: "2026-12-18T00:00:00Z",
    }));

    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("btn-seed-demo-story")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("btn-seed-demo-story"));

    await waitFor(() => {
      expect(storyService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Báo cáo Điều hành & Dự báo AI Quý 4",
          slides: [
            expect.objectContaining({ title: "Tổng quan kinh doanh" }),
            expect.objectContaining({ title: "Phân tích chi tiết" }),
            expect.objectContaining({ title: "Kết quả dự báo AI" }),
          ],
        }),
      );
      expect(screen.getByText("Báo cáo Điều hành & Dự báo AI Quý 4")).toBeInTheDocument();
      expect(screen.getByText("3 slides")).toBeInTheDocument();
    });
  });

  it("3. runs end-to-end Smoke Flow: Pipeline Clean Dataset → AI Studio Linear Regression → Export Workbook → KPI & Table Calc", async () => {
    vi.mocked(aiStudioService.createJob).mockResolvedValue({
      id: "job-demo-1912",
      jobId: "job-demo-1912",
      name: "Dự báo doanh thu bán hàng",
      pipelineId: "pipe-demo-1912",
      datasetId: "wb-demo-clean",
      algorithm: "LINEAR_REGRESSION",
      targetColumn: "Doanh_Thu",
      featureColumns: ["So_Luong", "Don_Gia", "Chi_Phi_Quang_Cao"],
      hyperparams: { trainSplit: 0.8, learningRate: 0.01, maxIterations: 500 },
      computeResource: { type: "GPU", spec: "T4 1x", cores: 4, memoryGb: 16 },
      status: "COMPLETED",
      metrics: { r2: 0.9845, rmse: 1120000, mae: 850000 },
      predictions: [
        { index: 1, label: "#1", actual: 30000000, predicted: 29800000 },
        { index: 2, label: "#2", actual: 36000000, predicted: 35900000 },
      ],
      featureImportance: [
        { feature: "So_Luong", importance: 0.52 },
        { feature: "Don_Gia", importance: 0.31 },
        { feature: "Chi_Phi_Quang_Cao", importance: 0.17 },
      ],
      clusterSizes: [],
      executionLogs: ["[INFO] GPU T4 1x (16 GB RAM) · R2 = 0.9845"],
    });
    vi.mocked(aiStudioService.exportWorkbook).mockResolvedValue({
      workbookId: "wb-ai-pred-1912",
      name: "Dự báo doanh thu bán hàng (AI Result)",
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
          <Route
            path="/sheets/new/edit"
            element={<div data-testid="demo-studio-ready">Studio Ready</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Từ Data Pipeline")).toBeInTheDocument();
      expect(screen.getByText(/# Doanh_Thu/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("ai-train-submit-btn"));
    await waitFor(() => {
      expect(screen.getByText("0.9845")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("ai-export-workbook-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("demo-studio-ready")).toBeInTheDocument();
    });

    unmount();

    const exportedRows = [
      { Vung: "Miền Bắc", Gia_Tri_Du_Doan: 50000000 },
      { Vung: "Miền Nam", Gia_Tri_Du_Doan: 30000000 },
      { Vung: "Miền Trung", Gia_Tri_Du_Doan: 20000000 },
    ];
    render(
      <SheetChartRenderer
        rows={exportedRows}
        config={{
          chartType: "KPI_CARD",
          columns: ["Vung"],
          rows: ["Gia_Tri_Du_Doan"],
          aggregation: "SUM",
          tableCalculation: "PERCENT_OF_TOTAL",
        }}
      />,
    );

    expect(screen.getByTestId("kpi-card-primary-value")).toHaveTextContent("100.000.000");
    expect(screen.getByText("50%")).toBeInTheDocument();

    const runningSeries = buildCategorySeries(exportedRows, {
      chartType: "LINE",
      columns: ["Vung"],
      rows: ["Gia_Tri_Du_Doan"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
    });
    expect(runningSeries.data.map((d) => d.value)).toEqual([
      50000000,
      80000000,
      100000000,
    ]);
  });

  it("4. enforces Stage 4 RBAC matrix across Data & AI authoring routes and Viewer RLS dashboard access", () => {
    for (const restrictedPath of ["/pipeline", "/sql-workspace", "/ai-studio", "/stories"]) {
      const rule = routeAccess.find(([re]) => re.test(restrictedPath));
      expect(rule).toBeDefined();
      expect(roleCan("viewer", rule![1])).toBe(false);
      expect(roleCan("creator", rule![1])).toBe(true);
      expect(roleCan("admin", rule![1])).toBe(true);
    }

    const viewerDashRule = routeAccess.find(([re]) =>
      re.test("/dashboards/00000000-0000-0000-0000-000000000501"),
    );
    expect(viewerDashRule).toBeDefined();
    expect(roleCan("viewer", viewerDashRule![1])).toBe(true);
  });

  it("5. verifies RLS Miền Bắc filtering isolates Northern rows with zero cross-region leakage", () => {
    const q4Rows = [
      { Vung: "Miền Bắc", Thang: "T10", DoanhThu: 420 },
      { Vung: "Miền Nam", Thang: "T10", DoanhThu: 510 },
      { Vung: "Miền Trung", Thang: "T10", DoanhThu: 230 },
      { Vung: "Miền Bắc", Thang: "T11", DoanhThu: 460 },
    ];
    const rlsFiltered = filterDatasetRows(q4Rows, {
      filters: [{ field: "Vung", operator: "IN", values: ["Miền Bắc"] }],
    });
    expect(rlsFiltered).toHaveLength(2);
    expect(rlsFiltered.every((r) => r.Vung === "Miền Bắc")).toBe(true);
  });

  it("6. confirms 19/12 presentation assets & rehearsal script readiness under Code Freeze", () => {
    const csvPath = path.join(feRoot, "public", "Du_Lieu_Ban_Hang_Raw.csv");
    const faviconPath = path.join(feRoot, "public", "favicon.ico");
    expect(fs.existsSync(csvPath)).toBe(true);
    expect(fs.existsSync(faviconPath)).toBe(true);

    const scriptPath = path.join(repoRoot, "docs", "Kich_Ban_Bao_Cao_19_12_DinhHieu.md");
    if (fs.existsSync(scriptPath)) {
      const content = fs.readFileSync(scriptPath, "utf-8");
      expect(content).toContain("Data Pipeline");
      expect(content).toContain("SQL Query Workspace");
      expect(content).toContain("Low-code AI Studio");
      expect(content).toContain("KPI Card");
      expect(content).toContain("Tỉ trọng (% of Total)");
      expect(content).toContain("Miền Bắc");
      expect(content).toContain("Story 3 Slide");
    }
  });
});
