import client from "../lib/axios/client";

export type AiAlgorithmId =
  | "LINEAR_REGRESSION"
  | "LOGISTIC_REGRESSION"
  | "DECISION_TREE"
  | "K_MEANS";

export type AiAlgorithmCategory = "REGRESSION" | "CLASSIFICATION" | "CLUSTERING";

export type AiComputeType = "CPU" | "GPU";

export interface AiComputeResource {
  type: AiComputeType;
  spec: string;
  cores: number;
  memoryGb: number;
}

export interface AiComputePreset {
  type: AiComputeType;
  spec: string;
  label: string;
  cores: number;
  defaultMemoryGb: number;
}

export interface AiHyperparamFieldSchema {
  key: string;
  label: string;
  type: "number" | "select";
  defaultValue: number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<number | string>;
}

export interface AiAlgorithmMetaDto {
  id: AiAlgorithmId;
  name: string;
  category: AiAlgorithmCategory;
  requiresTarget: boolean;
  description: string;
  defaultHyperparams: Record<string, number | string>;
  hyperparamSchema: AiHyperparamFieldSchema[];
  computePresets?: AiComputePreset[];
  memoryOptionsGb?: number[];
}

export interface CreateAiJobRequest {
  name: string;
  pipelineId?: string | null;
  datasetId: string;
  algorithm: AiAlgorithmId;
  targetColumn?: string | null;
  featureColumns: string[];
  hyperparams: Record<string, number | string>;
  computeResource: AiComputeResource;
}

export interface AiPredictionPoint {
  index?: number;
  label?: string;
  actual?: number | string | null;
  predicted?: number | string | null;
  cluster?: number | string | null;
  x?: number;
  y?: number;
}

export interface AiFeatureImportanceItem {
  feature: string;
  importance: number;
}

export interface AiTrainingJobDto {
  id: string;
  jobId: string;
  name: string;
  pipelineId?: string | null;
  datasetId: string;
  algorithm: AiAlgorithmId;
  targetColumn?: string | null;
  featureColumns: string[];
  hyperparams: Record<string, number | string>;
  computeResource: AiComputeResource;
  status: "PENDING" | "RUNNING" | "SUCCEEDED" | "COMPLETED" | "FAILED" | string;
  metrics: Record<string, number>;
  predictions: AiPredictionPoint[];
  featureImportance: AiFeatureImportanceItem[];
  executionLogs: string[];
  outputWorkbookId?: string | null;
  createdAt?: string;
  finishedAt?: string | null;
}

export interface ExportAiWorkbookResponse {
  workbookId: string;
  name?: string;
  message?: string;
}

export const DEFAULT_MEMORY_OPTIONS_GB: readonly number[] = [4, 8, 16, 32] as const;

export const DEFAULT_COMPUTE_PRESETS: readonly AiComputePreset[] = [
  {
    type: "CPU",
    spec: "CPU-2vCPU",
    label: "Standard 2 vCPU",
    cores: 2,
    defaultMemoryGb: 4,
  },
  {
    type: "CPU",
    spec: "CPU-4vCPU",
    label: "Standard 4 vCPU",
    cores: 4,
    defaultMemoryGb: 8,
  },
  {
    type: "CPU",
    spec: "CPU-8vCPU",
    label: "High-Compute 8 vCPU",
    cores: 8,
    defaultMemoryGb: 16,
  },
  {
    type: "GPU",
    spec: "NVIDIA-T4-1x",
    label: "NVIDIA Tesla T4 (1x)",
    cores: 4,
    defaultMemoryGb: 16,
  },
  {
    type: "GPU",
    spec: "NVIDIA-A100-1x",
    label: "NVIDIA A100 Tensor Core (1x)",
    cores: 8,
    defaultMemoryGb: 32,
  },
  {
    type: "GPU",
    spec: "NVIDIA-A100-2x",
    label: "NVIDIA A100 Tensor Core (2x)",
    cores: 16,
    defaultMemoryGb: 32,
  },
] as const;

export const DEFAULT_AI_ALGORITHMS: readonly AiAlgorithmMetaDto[] = [
  {
    id: "LINEAR_REGRESSION",
    name: "Linear Regression (Hồi quy tuyến tính)",
    category: "REGRESSION",
    requiresTarget: true,
    description:
      "Dự báo biến mục tiêu liên tục (doanh thu, sản lượng, chi phí) từ nhiều biến đầu vào; đánh giá bằng R², RMSE và MAE.",
    defaultHyperparams: {
      trainSplit: 0.8,
      learningRate: 0.01,
      maxIterations: 500,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ tập Train",
        type: "number",
        defaultValue: 0.8,
        min: 0.5,
        max: 0.95,
        step: 0.05,
      },
      {
        key: "learningRate",
        label: "Tốc độ học (Learning Rate)",
        type: "number",
        defaultValue: 0.01,
        min: 0.0001,
        max: 1,
        step: 0.005,
      },
      {
        key: "maxIterations",
        label: "Số vòng lặp tối đa",
        type: "number",
        defaultValue: 500,
        min: 50,
        max: 5000,
        step: 50,
      },
    ],
  },
  {
    id: "LOGISTIC_REGRESSION",
    name: "Logistic Regression (Phân loại nhị phân)",
    category: "CLASSIFICATION",
    requiresTarget: true,
    description:
      "Phân loại xác suất nhị phân (khách hàng rời bỏ, đơn hàng rủi ro, đạt/không đạt KPI); đánh giá bằng Accuracy, Precision, Recall, F1.",
    defaultHyperparams: {
      trainSplit: 0.8,
      learningRate: 0.05,
      maxIterations: 400,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ tập Train",
        type: "number",
        defaultValue: 0.8,
        min: 0.5,
        max: 0.95,
        step: 0.05,
      },
      {
        key: "learningRate",
        label: "Tốc độ học (Learning Rate)",
        type: "number",
        defaultValue: 0.05,
        min: 0.0001,
        max: 1,
        step: 0.01,
      },
      {
        key: "maxIterations",
        label: "Số vòng lặp tối đa",
        type: "number",
        defaultValue: 400,
        min: 50,
        max: 5000,
        step: 50,
      },
    ],
  },
  {
    id: "DECISION_TREE",
    name: "Decision Tree (Cây quyết định)",
    category: "CLASSIFICATION",
    requiresTarget: true,
    description:
      "Mô hình cây phân nhánh phi tuyến dễ diễn giải mức độ quan trọng đặc trưng (Feature Importance) theo độ sâu maxDepth.",
    defaultHyperparams: {
      trainSplit: 0.8,
      maxDepth: 5,
      minSamplesSplit: 4,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ tập Train",
        type: "number",
        defaultValue: 0.8,
        min: 0.5,
        max: 0.95,
        step: 0.05,
      },
      {
        key: "maxDepth",
        label: "Độ sâu tối đa (Max Depth)",
        type: "number",
        defaultValue: 5,
        min: 1,
        max: 20,
        step: 1,
      },
      {
        key: "minSamplesSplit",
        label: "Số mẫu tối thiểu để tách nhánh",
        type: "number",
        defaultValue: 4,
        min: 2,
        max: 50,
        step: 1,
      },
    ],
  },
  {
    id: "K_MEANS",
    name: "K-Means Clustering (Phân cụm không giám sát)",
    category: "CLUSTERING",
    requiresTarget: false,
    description:
      "Tự động gom nhóm dữ liệu khách hàng / sản phẩm thành K cụm tương đồng mà không cần nhãn mục tiêu; đánh giá bằng Inertia.",
    defaultHyperparams: {
      k: 3,
      maxIterations: 300,
    },
    hyperparamSchema: [
      {
        key: "k",
        label: "Số cụm (K)",
        type: "number",
        defaultValue: 3,
        min: 2,
        max: 12,
        step: 1,
      },
      {
        key: "maxIterations",
        label: "Số vòng lặp tối đa",
        type: "number",
        defaultValue: 300,
        min: 50,
        max: 3000,
        step: 50,
      },
    ],
  },
] as const;

type RawJobPayload = Partial<AiTrainingJobDto> & {
  logs?: string[];
};

function normalizeJob(raw: RawJobPayload): AiTrainingJobDto {
  const resolvedId = String(raw.jobId ?? raw.id ?? "");
  return {
    id: resolvedId,
    jobId: resolvedId,
    name: raw.name ?? "Phiên huấn luyện AI",
    pipelineId: raw.pipelineId ?? null,
    datasetId: raw.datasetId ?? "",
    algorithm: (raw.algorithm as AiAlgorithmId) ?? "LINEAR_REGRESSION",
    targetColumn: raw.targetColumn ?? null,
    featureColumns: Array.isArray(raw.featureColumns) ? raw.featureColumns : [],
    hyperparams: raw.hyperparams ?? {},
    computeResource: raw.computeResource ?? {
      type: "CPU",
      spec: "CPU-4vCPU",
      cores: 4,
      memoryGb: 8,
    },
    status: raw.status ?? "COMPLETED",
    metrics: raw.metrics ?? {},
    predictions: Array.isArray(raw.predictions) ? raw.predictions : [],
    featureImportance: Array.isArray(raw.featureImportance) ? raw.featureImportance : [],
    executionLogs: Array.isArray(raw.executionLogs)
      ? raw.executionLogs
      : Array.isArray(raw.logs)
        ? raw.logs
        : [],
    outputWorkbookId: raw.outputWorkbookId ?? null,
    createdAt: raw.createdAt,
    finishedAt: raw.finishedAt ?? null,
  };
}

export const aiStudioService = {
  async getAlgorithms(): Promise<AiAlgorithmMetaDto[]> {
    try {
      const response = await client.get<
        AiAlgorithmMetaDto[] | { algorithms?: AiAlgorithmMetaDto[] }
      >("/v1/ai-studio/algorithms");
      const list = Array.isArray(response.data)
        ? response.data
        : Array.isArray(response.data?.algorithms)
          ? response.data.algorithms
          : [];
      if (list.length === 0) {
        return [...DEFAULT_AI_ALGORITHMS];
      }
      return list.map((item) => {
        const fallback = DEFAULT_AI_ALGORITHMS.find((d) => d.id === item.id);
        return {
          ...fallback,
          ...item,
          hyperparamSchema:
            Array.isArray(item.hyperparamSchema) && item.hyperparamSchema.length > 0
              ? item.hyperparamSchema
              : (fallback?.hyperparamSchema ?? []),
        } as AiAlgorithmMetaDto;
      });
    } catch {
      return [...DEFAULT_AI_ALGORITHMS];
    }
  },

  async listJobs(): Promise<AiTrainingJobDto[]> {
    const response = await client.get<RawJobPayload[]>("/v1/ai-studio/jobs");
    return (Array.isArray(response.data) ? response.data : []).map(normalizeJob);
  },

  async getJob(id: string): Promise<AiTrainingJobDto> {
    const response = await client.get<RawJobPayload>(
      `/v1/ai-studio/jobs/${encodeURIComponent(id)}`,
    );
    return normalizeJob(response.data ?? {});
  },

  async createJob(payload: CreateAiJobRequest): Promise<AiTrainingJobDto> {
    const response = await client.post<RawJobPayload>("/v1/ai-studio/jobs", payload);
    return normalizeJob(response.data ?? {});
  },

  async exportWorkbook(jobId: string, name?: string): Promise<ExportAiWorkbookResponse> {
    const response = await client.post<ExportAiWorkbookResponse>(
      `/v1/ai-studio/jobs/${encodeURIComponent(jobId)}/export-workbook`,
      name ? { name } : {},
    );
    return response.data;
  },
};
