import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { useBuilderStore } from "../../../stores/builder.store";
import {
  buildCategorySeries,
  buildHighlightTable,
  formatTableCalcValue,
} from "../../../utils/chart-aggregator";
import AiStudioPage from "../AiStudioPage";
import SheetBuilderPage from "../SheetBuilderPage";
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
      getSheets: vi.fn(),
      getDashboards: vi.fn(),
      getCalculatedFields: vi.fn(),
      getParameters: vi.fn(),
      saveSheet: vi.fn(),
      updateSheet: vi.fn(),
      updateTooltip: vi.fn(),
    },
  };
});

const SAMPLE_ROWS = [
  { Region: "Miền Bắc", Channel: "Online", Revenue: 4000 },
  { Region: "Miền Trung", Channel: "Retail", Revenue: 2000 },
  { Region: "Miền Nam", Channel: "Online", Revenue: 4000 },
];

describe("Stage 4 Wednesday (Đình Hiếu) — Table Calculations, KPI Card, AI Studio & Story Mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBuilderStore.getState().reset();
    useAuthStore.getState().setSession({
      accessToken: "test-token",
      role: "creator",
      name: "Đình Hiếu",
    });

    vi.mocked(workbookService.list).mockResolvedValue([
      {
        id: "wb-sales-1",
        name: "Workbook Doanh Thu 2026",
        project: "Default",
        owner: "Đình Hiếu",
        updated: "16/12/2026",
      },
    ]);
    vi.mocked(workbookService.getDataset).mockResolvedValue({
      workbookId: "wb-sales-1",
      name: "Workbook Doanh Thu 2026",
      fileName: "doanh_thu_2026.csv",
      totalRows: 3,
      returnedRows: 3,
      columnSchemas: [
        { name: "Region", dataType: "STRING", role: "DIMENSION" },
        { name: "Channel", dataType: "STRING", role: "DIMENSION" },
        { name: "Revenue", dataType: "NUMBER", role: "MEASURE" },
      ],
      rows: SAMPLE_ROWS,
    });
    vi.mocked(vizService.getSheets).mockResolvedValue([]);
    vi.mocked(vizService.getDashboards).mockResolvedValue([
      {
        id: "dash-exec-100",
        workbookId: "wb-sales-1",
        name: "Dashboard Điều Hành Q4",
        sizeMode: "RESPONSIVE",
        tiles: [],
        actions: [],
        createdAt: "2026-12-16T00:00:00Z",
        updatedAt: "2026-12-16T00:00:00Z",
      },
    ]);
    vi.mocked(vizService.getCalculatedFields).mockResolvedValue([]);
    vi.mocked(vizService.getParameters).mockResolvedValue([]);
    vi.mocked(vizService.saveSheet).mockImplementation(async (wbId, payload) => ({
      id: "sh-wed-1",
      workbookId: wbId,
      name: payload.name,
      chartType: payload.chartType,
      config: payload.config ?? {},
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
    }));

    vi.mocked(storyService.list).mockResolvedValue([]);
    vi.mocked(dashboardService.getView).mockRejectedValue(new Error("offline preview"));
    vi.mocked(aiStudioService.getAlgorithms).mockResolvedValue([...DEFAULT_AI_ALGORITHMS]);
    vi.mocked(aiStudioService.listCleanPipelines).mockResolvedValue([]);
    vi.mocked(aiStudioService.listJobs).mockResolvedValue([]);
  });

  it("1. computes PERCENT_OF_TOTAL (% of Total) summing to 100% and formats % values on TABLE & BAR", () => {
    const series = buildCategorySeries(SAMPLE_ROWS, {
      chartType: "BAR",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "PERCENT_OF_TOTAL",
    });

    expect(series.data.map((d) => d.value)).toEqual([40, 20, 40]);
    expect(formatTableCalcValue(40, "PERCENT_OF_TOTAL", true)).toBe("40%");

    render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "TABLE",
          columns: ["Region"],
          rows: ["Revenue"],
          aggregation: "SUM",
          tableCalculation: "PERCENT_OF_TOTAL",
          analytics: { showTotals: true },
        }}
      />,
    );

    expect(screen.getAllByText("40%").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("2. computes RUNNING_TOTAL (Cumulative) monotonically across categories and highlight table", () => {
    const series = buildCategorySeries(SAMPLE_ROWS, {
      chartType: "LINE",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
    });

    expect(series.data.map((d) => d.value)).toEqual([4000, 6000, 10000]);

    const table = buildHighlightTable(SAMPLE_ROWS, {
      chartType: "TABLE",
      columns: ["Region"],
      rows: ["Revenue"],
      aggregation: "SUM",
      tableCalculation: "RUNNING_TOTAL",
      analytics: { showTotals: true },
    });

    expect(table.rows.map((r) => r.Revenue)).toEqual([4000, 6000, 10000]);
    expect(table.totals.Revenue).toBe(10000);
  });

  it("3. switches Table Calc in SheetBuilderPage with Undo/Redo support and persists tableCalculation", async () => {
    render(
      <MemoryRouter>
        <SheetBuilderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });

    const select = screen.getByTestId("table-calculation-select") as HTMLSelectElement;
    expect(select.value).toBe("NONE");

    // Switch to % of Total
    fireEvent.change(select, { target: { value: "PERCENT_OF_TOTAL" } });
    expect(select.value).toBe("PERCENT_OF_TOTAL");
    expect(screen.getByText(/· Tỉ trọng \(% of Total\)/i)).toBeInTheDocument();

    // Switch to Running Total
    fireEvent.change(select, { target: { value: "RUNNING_TOTAL" } });
    expect(select.value).toBe("RUNNING_TOTAL");
    expect(screen.getByText(/· Lũy kế \(Running Total\)/i)).toBeInTheDocument();

    // Undo -> returns to PERCENT_OF_TOTAL; Redo -> returns to RUNNING_TOTAL
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect(select.value).toBe("PERCENT_OF_TOTAL");

    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));
    expect(select.value).toBe("RUNNING_TOTAL");

    fireEvent.click(screen.getByText("Lưu cấu hình sheet"));
    await waitFor(() => {
      expect(vizService.saveSheet).toHaveBeenCalledWith(
        "wb-sales-1",
        expect.objectContaining({
          config: expect.objectContaining({
            tableCalculation: "RUNNING_TOTAL",
          }),
        }),
      );
    });
  });

  it("4. renders KPI_CARD compact badge (>= 10,000) and % breakdown bars under PERCENT_OF_TOTAL", () => {
    render(
      <SheetChartRenderer
        rows={SAMPLE_ROWS}
        config={{
          chartType: "KPI_CARD",
          columns: ["Region"],
          rows: ["Revenue"],
          aggregation: "SUM",
          tableCalculation: "PERCENT_OF_TOTAL",
        }}
      />,
    );

    expect(screen.getByTestId("kpi-card-primary-value")).toHaveTextContent("10.000");
    expect(screen.getByTestId("kpi-card-compact-badge")).toHaveTextContent("≈ 10K");
    expect(screen.getAllByText("40%").length).toBeGreaterThanOrEqual(2);
  });

  it("5. loads real saved Dashboards into Story Editor slide options and creates Story via POST /v1/stories", async () => {
    vi.mocked(storyService.create).mockResolvedValueOnce({
      id: "story-exec-1",
      name: "Story Báo Cáo Ban Giám Đốc",
      description: "Tổng hợp Q4",
      slides: [
        {
          id: "sl-1",
          title: "Slide Điều Hành",
          dashboardId: "dash-exec-100",
          dashboardName: "Dashboard Điều Hành Q4 (Workbook Doanh Thu 2026)",
          notes: "Nhấn mạnh tăng trưởng miền Bắc",
        },
      ],
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("btn-create-story")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("btn-create-story"));

    await waitFor(() => {
      expect(
        screen.getAllByRole("option", {
          name: /Dashboard Điều Hành Q4 \(Workbook Doanh Thu 2026\)/i,
        }).length,
      ).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByTestId("story-name-input"), {
      target: { value: "Story Báo Cáo Ban Giám Đốc" },
    });
    fireEvent.click(screen.getByTestId("btn-save-story"));

    await waitFor(() => {
      expect(storyService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Story Báo Cáo Ban Giám Đốc",
        }),
      );
      expect(screen.getByText("Story Báo Cáo Ban Giám Đốc")).toBeInTheDocument();
    });
  });

  it("6. supports duplicating, reordering, and updating an existing Story via PUT /v1/stories/{id}", async () => {
    const existingStory = {
      id: "story-edit-9",
      name: "Story Ban Đầu",
      description: "Mô tả cũ",
      slides: [
        {
          id: "s-1",
          title: "Mở đầu Q4",
          caption: "Caption 1",
          notes: "Note 1",
          dashboardId: "dash-exec-100",
        },
      ],
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
    };
    vi.mocked(storyService.list).mockResolvedValue([existingStory]);
    vi.mocked(storyService.update).mockImplementation(async (id, payload) => ({
      id,
      name: payload.name,
      description: payload.description ?? null,
      slides: payload.slides,
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T01:00:00Z",
    }));

    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Story Ban Đầu")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Chỉnh sửa Story Ban Đầu"));

    // Duplicate Slide 1 -> becomes 2 slides, then move Slide 2 up to position 1
    fireEvent.click(screen.getByLabelText("Nhân bản Slide 1"));
    expect(screen.getByText("Danh sách Slide (2)")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Đẩy Slide 2 lên"));
    fireEvent.click(screen.getByTestId("btn-save-story"));

    await waitFor(() => {
      expect(storyService.update).toHaveBeenCalledWith(
        "story-edit-9",
        expect.objectContaining({
          slides: expect.arrayContaining([
            expect.objectContaining({ title: "Mở đầu Q4 (Bản sao)", order: 0 }),
            expect.objectContaining({ title: "Mở đầu Q4", order: 1 }),
          ]),
        }),
      );
    });
  });

  it("7. embeds live interactive Dashboard charts inside Story Presentation View when dashboardService.getView resolves", async () => {
    vi.mocked(storyService.getById).mockResolvedValue({
      id: "story-live-7",
      name: "Story Live Chart",
      description: null,
      slides: [
        {
          id: "s-live-1",
          title: "Slide Biểu Đồ Thật",
          dashboardId: "dash-exec-100",
          notes: "Thuyết trình trực tiếp trên biểu đồ",
        },
      ],
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
    });
    vi.mocked(dashboardService.getView).mockResolvedValue({
      id: "dash-exec-100",
      workbookId: "wb-sales-1",
      workbookName: "Workbook Doanh Thu 2026",
      name: "Dashboard Điều Hành Q4",
      description: null,
      definition: null,
      dataAsOf: "2026-12-16T00:00:00Z",
      canView: true,
      canInteract: true,
      canFilter: true,
      canDownload: true,
      canComment: true,
      canWebEdit: true,
      sheets: [
        {
          id: "sh-1",
          name: "Doanh Thu Theo Vùng",
          chartType: "BAR",
          config: {
            chartType: "BAR",
            columns: ["Region"],
            rows: ["Revenue"],
            aggregation: "SUM",
          },
        },
      ],
      tiles: [
        {
          id: "tile-1",
          tileType: "SHEET",
          sheetId: "sh-1",
          title: "Biểu Đồ Doanh Thu Vùng",
          x: 0,
          y: 0,
          width: 12,
          height: 4,
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/stories/story-live-7"]}>
        <Routes>
          <Route path="/stories/:id" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("story-live-dashboard-canvas")).toBeInTheDocument();
      expect(screen.getByText("Biểu Đồ Doanh Thu Vùng")).toBeInTheDocument();
      expect(screen.getByTestId("chart-container-BAR")).toBeInTheDocument();
    });
  });

  it("8. navigates Story slides via keyboard ArrowRight / ArrowLeft and toggles Focus Mode", async () => {
    render(
      <MemoryRouter initialEntries={["/stories/preview"]}>
        <Routes>
          <Route path="/stories/:id" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Slide 1 / 3")).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("Slide 2 / 3")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("Slide 1 / 3")).toBeInTheDocument();

    expect(screen.getByText("Ghi chú thuyết trình")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("btn-story-focus-mode"));
    expect(screen.queryByText("Ghi chú thuyết trình")).not.toBeInTheDocument();
  });

  it("9. deletes Story via DELETE /v1/stories/{id} for Creator and enforces read-only Story UI for Viewer", async () => {
    vi.mocked(storyService.list).mockResolvedValue([
      {
        id: "story-del-1",
        name: "Story Cần Xóa",
        description: null,
        slides: [{ id: "s1", title: "Slide 1" }],
        createdAt: "2026-12-16T00:00:00Z",
        updatedAt: "2026-12-16T00:00:00Z",
      },
    ]);
    vi.mocked(storyService.remove).mockResolvedValue();

    const { unmount } = render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Story Cần Xóa")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Xóa Story Cần Xóa"));
    await waitFor(() => {
      expect(storyService.remove).toHaveBeenCalledWith("story-del-1");
      expect(screen.queryByText("Story Cần Xóa")).not.toBeInTheDocument();
    });

    unmount();

    // Switch to Viewer role -> Create / Edit / Delete buttons hidden
    useAuthStore.getState().setSession({
      accessToken: "viewer-token",
      role: "viewer",
      name: "Viewer User",
    });
    vi.mocked(storyService.list).mockResolvedValue([
      {
        id: "story-view-only",
        name: "Story Chỉ Xem",
        description: null,
        slides: [{ id: "s1", title: "Slide 1" }],
        createdAt: "2026-12-16T00:00:00Z",
        updatedAt: "2026-12-16T00:00:00Z",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/stories"]}>
        <Routes>
          <Route path="/stories" element={<StoriesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Story Chỉ Xem")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("btn-create-story")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Xóa Story Chỉ Xem")).not.toBeInTheDocument();
  });

  it("10. trains LOGISTIC_REGRESSION on A100 1x GPU (32 GB RAM) and formats classification % metrics cleanly", async () => {
    vi.mocked(aiStudioService.createJob).mockResolvedValue({
      id: "job-log-202",
      jobId: "job-log-202",
      name: "Phân loại rời bỏ khách hàng",
      datasetId: "wb-sales-1",
      algorithm: "LOGISTIC_REGRESSION",
      targetColumn: "Channel",
      featureColumns: ["Revenue", "Region"],
      status: "COMPLETED",
      computeResource: {
        type: "GPU",
        spec: "A100 1x",
        cores: 16,
        memoryGb: 32,
      },
      hyperparams: { trainSplit: 0.8, learningRate: 0.05, maxIter: 300 },
      metrics: {
        accuracy: 0.925,
        precision: 0.91,
        recall: 0.895,
        f1Score: 0.9024,
      },
      predictions: [{ index: 1, label: "#1", actual: 1, predicted: 1 }],
      featureImportance: [{ feature: "Revenue", importance: 0.85 }],
      clusterSizes: [],
      executionLogs: ["[INFO] Logistic Regression trained on GPU A100 1x (32 GB RAM)"],
    });

    render(
      <MemoryRouter initialEntries={["/ai-studio"]}>
        <Routes>
          <Route path="/ai-studio" element={<AiStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/# Revenue/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("ai-step-tab-2"));
    fireEvent.click(screen.getByTestId("algo-card-LOGISTIC_REGRESSION"));

    fireEvent.click(screen.getByTestId("ai-step-tab-3"));
    fireEvent.click(screen.getByTestId("compute-preset-A100-1x"));
    fireEvent.click(screen.getByRole("button", { name: "32 GB RAM" }));
    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu Huấn luyện ngay/i }));

    await waitFor(() => {
      expect(screen.getByTestId("ai-step-panel-4")).toBeInTheDocument();
      expect(screen.getByText("92.50%")).toBeInTheDocument();
      expect(screen.getByText("90.24%")).toBeInTheDocument();
    });
  });
});
