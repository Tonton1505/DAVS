import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import AiStudioPage from "../AiStudioPage";
import StoriesPage from "../StoriesPage";
import {
  aiStudioService,
  DEFAULT_AI_ALGORITHMS,
} from "../../../services/ai-studio.service";
import { storyService } from "../../../services/story.service";
import { workbookService } from "../../../services/workbook.service";
import { roleCan, routeAccess } from "../../../common/permission-config/role-permissions";
import { useAuthStore } from "../../../stores/auth.store";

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

vi.mock("../../../services/story.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/story.service")>();
  return {
    ...actual,
    storyService: {
      ...actual.storyService,
      list: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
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

describe("Stage 4 Monday & Tuesday — AiStudioPage Low-code & StoriesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiStudioService.getAlgorithms).mockResolvedValue([
      ...DEFAULT_AI_ALGORITHMS,
    ]);
    vi.mocked(aiStudioService.listCleanPipelines).mockResolvedValue([
      {
        pipelineId: "pipe-clean-99",
        pipelineName: "Pipeline Bán Hàng Đã Làm Sạch",
        cleanWorkbookId: "wb-clean-1",
      },
    ]);
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([]);
    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-clean-1",
        name: "Du_Lieu_Ban_Hang_Clean",
        project: "Default",
        owner: "Creator",
        updated: "14/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-clean-1",
      name: "Du_Lieu_Ban_Hang_Clean",
      fileName: "clean.csv",
      totalRows: 100,
      returnedRows: 100,
      columnSchemas: [
        { name: "Vung", dataType: "STRING", role: "DIMENSION" },
        { name: "DoanhThu", dataType: "NUMBER", role: "MEASURE" },
        { name: "SoLuong", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: [{ Vung: "Miền Bắc", DoanhThu: 250000, SoLuong: 5 }],
    });
    vi.mocked(storyService.list).mockResolvedValue([]);
  });

  it("renders 4-step Low-code AI Studio layout and navigates across all 4 steps cleanly", async () => {
    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("ai-studio-page")).toBeInTheDocument();
    expect(screen.getByTestId("ai-step-panel-1")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/# DoanhThu/i)).toBeInTheDocument();
      expect(screen.getByText(/Abc Vung/i)).toBeInTheDocument();
    });

    // Step 2: 4 algorithms
    fireEvent.click(screen.getByTestId("ai-step-tab-2"));
    expect(screen.getByTestId("ai-step-panel-2")).toBeInTheDocument();
    expect(screen.getByTestId("algo-card-LINEAR_REGRESSION")).toBeInTheDocument();
    expect(screen.getByTestId("algo-card-LOGISTIC_REGRESSION")).toBeInTheDocument();
    expect(screen.getByTestId("algo-card-DECISION_TREE")).toBeInTheDocument();
    expect(screen.getByTestId("algo-card-K_MEANS")).toBeInTheDocument();

    // Step 3: CPU / GPU & RAM
    fireEvent.click(screen.getByTestId("ai-step-tab-3"));
    expect(screen.getByTestId("ai-step-panel-3")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("compute-preset-T4-1x"));
    expect(screen.getByText(/GPU · T4 1x \(16 GB\)/i)).toBeInTheDocument();

    // Step 4: Evaluation panel
    fireEvent.click(screen.getByTestId("ai-step-tab-4"));
    expect(screen.getByTestId("ai-step-panel-4")).toBeInTheDocument();
    expect(screen.getByText("R² Score")).toBeInTheDocument();
  });

  it("trains a LINEAR_REGRESSION model, renders real metrics/charts/logs, and exports result workbook to Studio (Stage 4 Tuesday)", async () => {
    vi.mocked(aiStudioService.createJob).mockResolvedValue({
      id: "job-lr-101",
      jobId: "job-lr-101",
      name: "Phiên huấn luyện DAVS AI",
      datasetId: "wb-clean-1",
      pipelineId: "pipe-clean-99",
      algorithm: "LINEAR_REGRESSION",
      targetColumn: "DoanhThu",
      featureColumns: ["SoLuong", "Vung"],
      status: "COMPLETED",
      computeResource: {
        type: "GPU",
        spec: "T4 1x",
        cores: 8,
        memoryGb: 16,
      },
      hyperparams: { trainSplit: 0.8, learningRate: 0.01, maxIter: 200 },
      metrics: {
        r2: 0.9412,
        rmse: 12.45,
        mae: 8.3,
        durationMs: 420,
      },
      predictions: [
        { index: 1, label: "#1", actual: 250, predicted: 245 },
        { index: 2, label: "#2", actual: 310, predicted: 305 },
      ],
      featureImportance: [
        { feature: "SoLuong", importance: 0.78 },
        { feature: "Vung", importance: 0.22 },
      ],
      clusterSizes: [],
      executionLogs: [
        "[INFO] Allocated GPU T4 1x (16 GB RAM)",
        "[INFO] Linear Regression converged in 420ms (R2 = 0.9412)",
      ],
    });
    vi.mocked(aiStudioService.exportWorkbook).mockResolvedValue({
      workbookId: "wb-ai-exported-77",
      name: "AI_Result_Workbook",
    });

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
          <Route
            path="/sheets/new/edit"
            element={<div data-testid="studio-export-target">Navigated to Sheet Studio</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/# DoanhThu/i)).toBeInTheDocument();
    });

    // Switch to GPU T4 1x on Step 3 and trigger training
    fireEvent.click(screen.getByTestId("ai-step-tab-3"));
    fireEvent.click(screen.getByTestId("compute-preset-T4-1x"));
    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu Huấn luyện ngay/i }));

    await waitFor(() => {
      expect(aiStudioService.createJob).toHaveBeenCalledWith(
        expect.objectContaining({
          datasetId: "wb-clean-1",
          algorithm: "LINEAR_REGRESSION",
          targetColumn: "DoanhThu",
          computeResource: expect.objectContaining({
            type: "GPU",
            spec: "T4 1x",
            memoryGb: 16,
          }),
        }),
      );
      expect(screen.getByTestId("ai-step-panel-4")).toBeInTheDocument();
    });

    // Metrics, logs & export button rendered on Block 4
    expect(screen.getByText("0.9412")).toBeInTheDocument();
    expect(screen.getByText("12.45")).toBeInTheDocument();
    expect(screen.getByTestId("ai-evaluation-primary-chart")).toBeInTheDocument();
    expect(screen.getByTestId("ai-feature-importance-chart")).toBeInTheDocument();
    expect(screen.getByTestId("ai-execution-logs")).toHaveTextContent(
      /Linear Regression converged in 420ms/i,
    );

    // Click "Đưa kết quả sang Dashboard / Studio"
    fireEvent.click(screen.getByTestId("ai-export-workbook-btn"));
    await waitFor(() => {
      expect(aiStudioService.exportWorkbook).toHaveBeenCalledWith(
        "job-lr-101",
        "Phiên huấn luyện DAVS AI (AI Result)",
      );
      expect(screen.getByTestId("studio-export-target")).toBeInTheDocument();
    });
  });

  it("hides Target selector in K_MEANS mode and loads historical run details on click (Stage 4 Tuesday)", async () => {
    const kmJob = {
      id: "job-km-55",
      jobId: "job-km-55",
      name: "Phân khúc khách hàng K-Means",
      datasetId: "wb-clean-1",
      algorithm: "K_MEANS" as const,
      featureColumns: ["DoanhThu", "SoLuong"],
      status: "COMPLETED",
      computeResource: { type: "CPU" as const, spec: "4 vCPU", cores: 4, memoryGb: 8 },
      hyperparams: { kClusters: 3, maxIter: 300 },
      metrics: { kClusters: 3, inertia: 184.5 },
      predictions: [{ index: 1, label: "#1", cluster: "Cụm 1", x: 10, y: 25 }],
      featureImportance: [],
      clusterSizes: [{ cluster: "Cụm 1", count: 40 }],
      executionLogs: ["[INFO] K-Means K=3 finished"],
    };
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([kmJob]);
    vi.mocked(aiStudioService.getJob).mockResolvedValue(kmJob);

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("ai-history-item-job-km-55")).toBeInTheDocument();
    });

    // Switch to Step 2 and choose K_MEANS -> Target column selector is hidden
    fireEvent.click(screen.getByTestId("ai-step-tab-2"));
    fireEvent.click(screen.getByTestId("algo-card-K_MEANS"));
    expect(screen.queryByLabelText("Biến mục tiêu Target")).not.toBeInTheDocument();

    // Click history item -> jumps to Step 4 with K-Means Inertia metrics
    fireEvent.click(screen.getByTestId("ai-history-item-job-km-55"));
    await waitFor(() => {
      expect(aiStudioService.getJob).toHaveBeenCalledWith("job-km-55");
      expect(screen.getByTestId("ai-step-panel-4")).toBeInTheDocument();
      expect(screen.getByText("184.5")).toBeInTheDocument();
    });
  });

  it("renders Stories list skeleton and Story slide presentation view", async () => {
    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
          <Route path="/stories/:id" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("stories-list-page")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Mở khung trình chiếu 3 Slide mẫu/i }));

    await waitFor(() => {
      expect(screen.getByTestId("story-player-view")).toBeInTheDocument();
      expect(screen.getByText("Slide 1 / 3")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Slide tiếp/i }));
    expect(screen.getByText("Slide 2 / 3")).toBeInTheDocument();
  });

  it("creates a new multi-slide Story via modal and persists to /v1/stories (Stage 4)", async () => {
    useAuthStore.getState().setSession({
      accessToken: "test-jwt",
      role: "creator",
      name: "Creator",
    });
    vi.mocked(storyService.create).mockResolvedValueOnce({
      id: "story-created-1",
      name: "Báo cáo tổng kết Q4",
      description: "Chuỗi 3 slide",
      slides: [
        { id: "s1", title: "Slide A", dashboardId: "00000000-0000-0000-0000-000000000501" },
        { id: "s2", title: "Slide B", dashboardId: "00000000-0000-0000-0000-000000000501" },
        { id: "s3", title: "Slide C", dashboardId: "00000000-0000-0000-0000-000000000501" },
      ],
      createdAt: "2026-12-18T00:00:00Z",
      updatedAt: "2026-12-18T00:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
          <Route path="/stories/:id" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("btn-create-story")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("btn-create-story"));
    fireEvent.change(screen.getByTestId("story-name-input"), {
      target: { value: "Báo cáo tổng kết Q4" },
    });
    fireEvent.click(screen.getByTestId("btn-add-story-slide"));
    fireEvent.click(screen.getByTestId("btn-save-story"));

    await waitFor(() => {
      expect(storyService.create).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Báo cáo tổng kết Q4")).toBeInTheDocument();
      expect(screen.getByText("3 slides")).toBeInTheDocument();
    });
  });

  it("blocks Viewer role from accessing /ai-studio via RBAC routeAccess", () => {
    const rule = routeAccess.find(([re]) => re.test("/ai-studio"));
    expect(rule).toBeDefined();
    expect(roleCan("viewer", rule![1])).toBe(false);
    expect(roleCan("creator", rule![1])).toBe(true);
    expect(roleCan("admin", rule![1])).toBe(true);
  });
});
