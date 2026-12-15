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

vi.mock("../../../services/ai-studio.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../services/ai-studio.service")>();
  return {
    ...actual,
    aiStudioService: {
      ...actual.aiStudioService,
      getAlgorithms: vi.fn(),
      listJobs: vi.fn(),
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

describe("Stage 4 Monday Skeleton — AiStudioPage & StoriesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiStudioService.getAlgorithms).mockResolvedValue([
      ...DEFAULT_AI_ALGORITHMS,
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
    fireEvent.click(screen.getByTestId("compute-preset-NVIDIA-T4-1x"));
    expect(screen.getByText(/NVIDIA-T4-1x \(16 GB\)/i)).toBeInTheDocument();

    // Step 4: Evaluation skeleton
    fireEvent.click(screen.getByTestId("ai-step-tab-4"));
    expect(screen.getByTestId("ai-step-panel-4")).toBeInTheDocument();
    expect(screen.getByText("R² Score")).toBeInTheDocument();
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

  it("blocks Viewer role from accessing /ai-studio via RBAC routeAccess", () => {
    const rule = routeAccess.find(([re]) => re.test("/ai-studio"));
    expect(rule).toBeDefined();
    expect(roleCan("viewer", rule![1])).toBe(false);
    expect(roleCan("creator", rule![1])).toBe(true);
    expect(roleCan("admin", rule![1])).toBe(true);
  });
});
