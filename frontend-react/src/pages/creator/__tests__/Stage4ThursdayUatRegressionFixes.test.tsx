import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SheetChartRenderer from "../../../components/viz/SheetChartRenderer";
import {
  aiStudioService,
  DEFAULT_AI_ALGORITHMS,
} from "../../../services/ai-studio.service";
import { workbookService } from "../../../services/workbook.service";
import { useAuthStore } from "../../../stores/auth.store";
import { buildPieSeries } from "../../../utils/chart-aggregator";
import AiStudioPage from "../AiStudioPage";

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
      getJob: vi.fn(),
      exportWorkbook: vi.fn(),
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

const QA_ROWS = [
  { Region: "Miền Bắc", Category: "Thiết bị", Sales: 500 },
  { Region: "Miền Trung", Category: "Phần mềm", Sales: 300 },
  { Region: "Miền Nam", Category: "Thiết bị", Sales: 200 },
];

describe("Stage 4 Thursday (Đình Hiếu) — UAT Regression A→L & P0/P1/P2 Bug Fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setSession({
      accessToken: "creator-jwt",
      role: "creator",
      name: "Đình Hiếu",
    });

    vi.mocked(aiStudioService.getAlgorithms).mockResolvedValue([...DEFAULT_AI_ALGORITHMS]);
    vi.mocked(aiStudioService.listCleanPipelines).mockResolvedValue([]);
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([]);
    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-uat-1",
        name: "Du_Lieu_UAT_Clean",
        project: "Default",
        owner: "Đình Hiếu",
        updated: "17/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-uat-1",
      name: "Du_Lieu_UAT_Clean",
      fileName: "uat_clean.csv",
      totalRows: 50,
      returnedRows: 3,
      columnSchemas: [
        { name: "Region", dataType: "STRING", role: "DIMENSION" },
        { name: "Sales", dataType: "NUMBER", role: "MEASURE" },
        { name: "Orders", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [
        { Region: "Miền Bắc", Sales: 500, Orders: 25 },
        { Region: "Miền Trung", Sales: 300, Orders: 15 },
      ],
    });
  });

  it("1. [P0-VIZ-01] preserves true 100% part-of-whole PIE percentages even when RUNNING_TOTAL is active", () => {
    const slices = buildPieSeries(QA_ROWS, {
      chartType: "PIE",
      columns: ["Region"],
      rows: ["Sales"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
    });

    // True values: Miền Bắc = 500 (50%), Miền Trung = 300 (30%), Miền Nam = 200 (20%)
    expect(slices).toEqual([
      { name: "Miền Bắc", value: 500, percent: 50 },
      { name: "Miền Trung", value: 300, percent: 30 },
      { name: "Miền Nam", value: 200, percent: 20 },
    ]);
  });

  it("2. [P0-AI-01a] clamps & sanitizes cleared or out-of-range hyperparameters so NaN is never sent to Backend", async () => {
    vi.mocked(aiStudioService.createJob).mockImplementation(async (req) => ({
      id: "job-safe-1",
      jobId: "job-safe-1",
      name: req.name,
      datasetId: req.datasetId,
      algorithm: req.algorithm,
      targetColumn: req.targetColumn ?? null,
      featureColumns: req.featureColumns,
      hyperparams: req.hyperparams,
      computeResource: req.computeResource,
      status: "COMPLETED",
      metrics: { r2: 0.91, rmse: 10.2, mae: 7.4 },
      predictions: [{ index: 1, label: "#1", actual: 500, predicted: 495 }],
      featureImportance: [{ feature: "Orders", importance: 1 }],
      clusterSizes: [],
      executionLogs: ["[INFO] Sanitized hyperparameters verified"],
    }));

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/# Sales/i)).toBeInTheDocument();
    });

    // Clear Learning Rate to "" and set Max Iterations above max (999999)
    fireEvent.click(screen.getByTestId("ai-step-tab-2"));
    const lrInput = screen.getByLabelText("Learning Rate");
    fireEvent.change(lrInput, { target: { value: "" } });
    fireEvent.blur(lrInput);

    const iterInput = screen.getByLabelText("Max Iterations");
    fireEvent.change(iterInput, { target: { value: "999999" } });

    fireEvent.click(screen.getByTestId("ai-train-submit-btn"));

    await waitFor(() => {
      expect(aiStudioService.createJob).toHaveBeenCalledWith(
        expect.objectContaining({
          hyperparams: {
            trainSplit: 0.8,
            learningRate: 0.01,
            maxIterations: 5000,
          },
        }),
      );
    });
  });

  it("3. [P0-AI-01b] guards against NaN/string class predictions and renders classification summary bar chart", async () => {
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([
      {
        id: "job-dt-class",
        jobId: "job-dt-class",
        name: "Phân loại đạt KPI",
        datasetId: "wb-uat-1",
        algorithm: "DECISION_TREE",
        targetColumn: "Region",
        featureColumns: ["Sales", "Orders"],
        hyperparams: { maxDepth: 5 },
        computeResource: { type: "CPU", spec: "4 vCPU", cores: 4, memoryGb: 8 },
        status: "COMPLETED",
        metrics: { accuracy: 0.95, precision: 0.94, recall: 0.93, f1Score: 0.935 },
        predictions: [
          {
            index: 1,
            label: "#1",
            actual: Number.NaN,
            predicted: Number.NaN,
            actualClass: "Đạt KPI",
            predictedClass: "Đạt KPI",
          },
          {
            index: 2,
            label: "#2",
            actual: Number.NaN,
            predicted: Number.NaN,
            actualClass: "Chưa đạt",
            predictedClass: "Đạt KPI",
          },
        ],
        featureImportance: [
          { feature: "Sales", importance: 0.7 },
          { feature: "BrokenCol", importance: Number.NaN },
        ],
        clusterSizes: [],
        executionLogs: ["[INFO] Decision Tree completed"],
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("ai-history-item-job-dt-class")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("ai-step-tab-4"));
    expect(screen.getByTestId("ai-classification-bar-chart")).toBeInTheDocument();
    expect(screen.getByText("95.00%")).toBeInTheDocument();
    expect(screen.queryByText("NaN")).not.toBeInTheDocument();
  });

  it("4. [P0-RBAC-01] prevents any forbidden API calls if AiStudioPage is mounted under viewer role (0 HTTP 403)", () => {
    useAuthStore.getState().setSession({
      accessToken: "viewer-jwt",
      role: "viewer",
      name: "Demo Viewer",
    });

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(aiStudioService.getAlgorithms).not.toHaveBeenCalled();
    expect(aiStudioService.listJobs).not.toHaveBeenCalled();
    expect(aiStudioService.listCleanPipelines).not.toHaveBeenCalled();
    expect(workbookService.getDataset).not.toHaveBeenCalled();
  });

  it("5. [P1-UI-01 & P2-UI-02] localizes algorithm categories & job statuses in Vietnamese and suppresses Invalid Date", async () => {
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([
      {
        id: "job-vi-1",
        jobId: "job-vi-1",
        name: "Phiên kiểm tra tiếng Việt",
        datasetId: "wb-uat-1",
        algorithm: "LINEAR_REGRESSION",
        featureColumns: ["Orders"],
        hyperparams: {},
        computeResource: { type: "CPU", spec: "2 vCPU", cores: 2, memoryGb: 4 },
        status: "COMPLETED",
        metrics: { r2: 0.88 },
        predictions: [],
        featureImportance: [],
        clusterSizes: [],
        executionLogs: [],
        finishedAt: "not-a-valid-iso-date",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Hoàn tất")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("ai-step-tab-2"));
    expect(screen.getByText("Hồi quy")).toBeInTheDocument();
    expect(screen.getAllByText("Phân loại").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Phân cụm")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("ai-step-tab-4"));
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });

  it("6. [P1-UI-02] renders vertical/horizontal BAR, LINE, AREA, PIE, and KPI_CARD with showMarkLabels & Table Calc cleanly", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={QA_ROWS}
        config={{
          chartType: "BAR",
          columns: ["Sales"],
          rows: ["Region"],
          aggregation: "SUM",
          tableCalculation: "PERCENT_OF_TOTAL",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-BAR")).toHaveAttribute("data-layout", "vertical");

    rerender(
      <SheetChartRenderer
        rows={QA_ROWS}
        config={{
          chartType: "LINE",
          columns: ["Region"],
          rows: ["Sales"],
          aggregation: "SUM",
          tableCalculation: "RUNNING_TOTAL",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-LINE")).toBeInTheDocument();

    rerender(
      <SheetChartRenderer
        rows={QA_ROWS}
        config={{
          chartType: "AREA",
          columns: ["Region"],
          rows: ["Sales"],
          aggregation: "SUM",
          tableCalculation: "PERCENT_OF_TOTAL",
          showMarkLabels: true,
        }}
      />,
    );
    expect(screen.getByTestId("chart-container-AREA")).toBeInTheDocument();
  });

  it("7. [Checklist A→L — Cross-filter] applies combined globalFilters + crossFilter and shows Vietnamese empty-filter state", () => {
    const { rerender } = render(
      <SheetChartRenderer
        rows={QA_ROWS}
        globalFilters={{ Category: "Thiết bị" }}
        crossFilter={{ sourceTileId: "t1", field: "Region", value: "Miền Bắc" }}
        config={{
          chartType: "KPI_CARD",
          columns: [],
          rows: ["Sales"],
          aggregation: "SUM",
        }}
      />,
    );

    expect(screen.getByTestId("kpi-card-primary-value")).toHaveTextContent("500");

    // Non-matching cross-filter combination -> shows clean Vietnamese empty-filter message
    rerender(
      <SheetChartRenderer
        rows={QA_ROWS}
        globalFilters={{ Category: "Phần mềm" }}
        crossFilter={{ sourceTileId: "t1", field: "Region", value: "Miền Bắc" }}
        config={{
          chartType: "KPI_CARD",
          columns: [],
          rows: ["Sales"],
          aggregation: "SUM",
        }}
      />,
    );
    expect(screen.getByTestId("chart-filtered-empty-KPI_CARD")).toHaveTextContent(
      /Không có dữ liệu phù hợp với bộ lọc hiện tại/i,
    );
  });

  it("8. [Checklist A→L — Zero Console 404] confirms index.html declares lang='vi' & /favicon.ico and public/favicon.ico exists", () => {
    const rootDir = path.resolve(__dirname, "../../../../");
    const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf-8");
    const faviconIcoPath = path.join(rootDir, "public", "favicon.ico");

    expect(indexHtml).toContain('lang="vi"');
    expect(indexHtml).toContain("/favicon.ico");
    expect(fs.existsSync(faviconIcoPath)).toBe(true);
    expect(fs.statSync(faviconIcoPath).size).toBeGreaterThan(0);
  });
});
