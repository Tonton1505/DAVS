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
  index: number;
  label: string;
  actual?: number | null;
  predicted?: number | null;
  actualClass?: string | number | null;
  predictedClass?: string | number | null;
  cluster?: number | string | null;
  x?: number | null;
  y?: number | null;
}

export interface AiFeatureImportanceItem {
  feature: string;
  importance: number;
}

export interface AiClusterSummaryItem {
  cluster: string;
  count: number;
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
  clusterSizes: AiClusterSummaryItem[];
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

export interface CleanPipelineDatasetOption {
  pipelineId: string;
  pipelineName: string;
  cleanWorkbookId: string;
  sourceType?: string;
  updatedAt?: string;
}

export const DEFAULT_MEMORY_OPTIONS_GB: readonly number[] = [4, 8, 16, 32] as const;

export const DEFAULT_COMPUTE_PRESETS: readonly AiComputePreset[] = [
  {
    type: "CPU",
    spec: "2 vCPU",
    label: "CPU · 2 vCPU",
    cores: 2,
    defaultMemoryGb: 4,
  },
  {
    type: "CPU",
    spec: "4 vCPU",
    label: "CPU · 4 vCPU",
    cores: 4,
    defaultMemoryGb: 8,
  },
  {
    type: "CPU",
    spec: "8 vCPU",
    label: "CPU · 8 vCPU",
    cores: 8,
    defaultMemoryGb: 16,
  },
  {
    type: "GPU",
    spec: "T4 1x",
    label: "GPU · NVIDIA T4 1x",
    cores: 4,
    defaultMemoryGb: 16,
  },
  {
    type: "GPU",
    spec: "A100 1x",
    label: "GPU · NVIDIA A100 1x",
    cores: 8,
    defaultMemoryGb: 32,
  },
  {
    type: "GPU",
    spec: "A100 2x",
    label: "GPU · NVIDIA A100 2x",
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
      "Dự báo biến mục tiêu số liên tục (doanh thu, sản lượng, chi phí) từ nhiều biến đầu vào; đánh giá bằng R², RMSE và MAE.",
    defaultHyperparams: {
      trainSplit: 0.8,
      learningRate: 0.01,
      maxIterations: 500,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ Train/Test",
        type: "select",
        defaultValue: 0.8,
        options: [0.7, 0.75, 0.8, 0.85, 0.9],
      },
      {
        key: "learningRate",
        label: "Learning Rate",
        type: "number",
        defaultValue: 0.01,
        min: 0.0001,
        max: 1,
        step: 0.005,
      },
      {
        key: "maxIterations",
        label: "Max Iterations",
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
      "Phân loại nhị phân (khách hàng rời bỏ, đơn hàng rủi ro, đạt/không đạt KPI); đánh giá bằng Accuracy, Precision, Recall và F1-Score.",
    defaultHyperparams: {
      trainSplit: 0.8,
      learningRate: 0.05,
      maxIterations: 400,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ Train/Test",
        type: "select",
        defaultValue: 0.8,
        options: [0.7, 0.75, 0.8, 0.85, 0.9],
      },
      {
        key: "learningRate",
        label: "Learning Rate",
        type: "number",
        defaultValue: 0.05,
        min: 0.0001,
        max: 1,
        step: 0.01,
      },
      {
        key: "maxIterations",
        label: "Max Iterations",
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
      "Mô hình cây quyết định phi tuyến theo độ sâu Max Depth, tự động xếp hạng mức độ quan trọng của từng biến đặc trưng.",
    defaultHyperparams: {
      trainSplit: 0.8,
      maxDepth: 5,
      minSamplesSplit: 4,
    },
    hyperparamSchema: [
      {
        key: "trainSplit",
        label: "Tỉ lệ Train/Test",
        type: "select",
        defaultValue: 0.8,
        options: [0.7, 0.75, 0.8, 0.85, 0.9],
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
        label: "Số mẫu tách nhánh tối thiểu",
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
    name: "K-Means (Phân cụm không giám sát)",
    category: "CLUSTERING",
    requiresTarget: false,
    description:
      "Gom nhóm khách hàng / sản phẩm thành K cụm tương đồng không cần biến Target; đánh giá bằng Inertia và quy mô từng cụm.",
    defaultHyperparams: {
      k: 3,
      maxIterations: 300,
    },
    hyperparamSchema: [
      {
        key: "k",
        label: "Số cụm K",
        type: "number",
        defaultValue: 3,
        min: 2,
        max: 12,
        step: 1,
      },
      {
        key: "maxIterations",
        label: "Max Iterations",
        type: "number",
        defaultValue: 300,
        min: 50,
        max: 3000,
        step: 50,
      },
    ],
  },
] as const;

function tryParseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return JSON.parse(trimmed) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
  return raw as T;
}

function toFinite(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeMetricsAndClusters(rawMetricsInput: unknown): {
  metrics: Record<string, number>;
  clusterSizes: AiClusterSummaryItem[];
} {
  const rawObj = tryParseJson<Record<string, unknown>>(rawMetricsInput, {});
  const metrics: Record<string, number> = {};
  const clusterSizes: AiClusterSummaryItem[] = [];

  if (!rawObj || typeof rawObj !== "object") {
    return { metrics, clusterSizes };
  }

  for (const [key, value] of Object.entries(rawObj)) {
    const num = toFinite(value);
    if (num !== null) {
      metrics[key] = num;
      const lower = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (lower === "r2" || lower === "r2score") metrics.r2 = num;
      else if (lower === "rmse") metrics.rmse = num;
      else if (lower === "mae") metrics.mae = num;
      else if (lower === "accuracy") metrics.accuracy = num;
      else if (lower === "precision") metrics.precision = num;
      else if (lower === "recall") metrics.recall = num;
      else if (lower === "f1" || lower === "f1score") metrics.f1Score = num;
      else if (lower === "inertia" || lower === "wcss") metrics.inertia = num;
      else if (lower === "k" || lower === "clusters" || lower === "numclusters") metrics.k = num;
      continue;
    }

    if (
      (key === "clusterSizes" || key === "clusterCounts" || key === "clusters") &&
      value &&
      typeof value === "object"
    ) {
      if (Array.isArray(value)) {
        value.forEach((item, idx) => {
          if (typeof item === "number") {
            clusterSizes.push({ cluster: `Cluster ${idx}`, count: item });
          } else if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            const cLabel = String(rec.cluster ?? rec.label ?? rec.name ?? `Cluster ${idx}`);
            const cCount = toFinite(rec.count ?? rec.size ?? rec.value) ?? 0;
            clusterSizes.push({ cluster: cLabel, count: cCount });
          }
        });
      } else {
        for (const [cKey, cVal] of Object.entries(value as Record<string, unknown>)) {
          const cCount = toFinite(cVal);
          if (cCount !== null) {
            const label = /^\d+$/.test(cKey) ? `Cluster ${cKey}` : cKey;
            clusterSizes.push({ cluster: label, count: cCount });
          }
        }
      }
    }
  }

  return { metrics, clusterSizes };
}

function normalizePredictions(rawInput: unknown): AiPredictionPoint[] {
  const arr = tryParseJson<unknown[]>(rawInput, []);
  if (!Array.isArray(arr)) return [];

  return arr.slice(0, 200).map((item, idx) => {
    const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const actualNum = toFinite(rec.actual ?? rec.yTrue ?? rec.target);
    const predNum = toFinite(rec.predicted ?? rec.yPred ?? rec.prediction);
    const clusterRaw = rec.cluster ?? rec.clusterId ?? rec.clusterLabel ?? null;
    const clusterText =
      clusterRaw !== null && clusterRaw !== undefined
        ? /^\d+$/.test(String(clusterRaw))
          ? `Cluster ${clusterRaw}`
          : String(clusterRaw)
        : null;

    return {
      index: toFinite(rec.index ?? rec.rowIndex) ?? idx + 1,
      label: String(rec.label ?? rec.name ?? `#${idx + 1}`),
      actual: actualNum,
      predicted: predNum,
      actualClass:
        rec.actualClass !== undefined && rec.actualClass !== null
          ? (rec.actualClass as string | number)
          : rec.actual !== undefined && rec.actual !== null
            ? (rec.actual as string | number)
            : null,
      predictedClass:
        rec.predictedClass !== undefined && rec.predictedClass !== null
          ? (rec.predictedClass as string | number)
          : rec.predicted !== undefined && rec.predicted !== null
            ? (rec.predicted as string | number)
            : null,
      cluster: clusterText,
      x: toFinite(rec.x ?? rec.pc1 ?? rec.feature1),
      y: toFinite(rec.y ?? rec.pc2 ?? rec.feature2),
    };
  });
}

function normalizeFeatureImportance(
  directInput: unknown,
  metricsFallbackInput?: unknown,
): AiFeatureImportanceItem[] {
  const candidate =
    directInput ??
    (metricsFallbackInput && typeof metricsFallbackInput === "object"
      ? (metricsFallbackInput as Record<string, unknown>).featureImportance
      : undefined);

  const parsed = tryParseJson<unknown>(candidate, []);
  const items: AiFeatureImportanceItem[] = [];

  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (entry && typeof entry === "object") {
        const rec = entry as Record<string, unknown>;
        const feature = String(rec.feature ?? rec.name ?? rec.column ?? "").trim();
        const importance = toFinite(rec.importance ?? rec.weight ?? rec.score ?? rec.value);
        if (feature && importance !== null) {
          items.push({ feature, importance: Math.abs(importance) });
        }
      }
    }
  } else if (parsed && typeof parsed === "object") {
    for (const [feat, val] of Object.entries(parsed as Record<string, unknown>)) {
      const importance = toFinite(val);
      if (feat.trim() && importance !== null) {
        items.push({ feature: feat.trim(), importance: Math.abs(importance) });
      }
    }
  }

  return items.sort((a, b) => b.importance - a.importance);
}

function normalizeLogs(rawLogs: unknown): string[] {
  const parsed = tryParseJson<unknown>(rawLogs, []);
  if (Array.isArray(parsed)) {
    return parsed.map((line) => String(line));
  }
  if (typeof rawLogs === "string" && rawLogs.trim()) {
    return rawLogs.split(/\r?\n/).filter(Boolean);
  }
  return [];
}

type RawJobPayload = Record<string, unknown>;

export function normalizeAiTrainingJob(raw: RawJobPayload): AiTrainingJobDto {
  const resolvedId = String(raw.jobId ?? raw.id ?? "");
  const rawMetricsSource = raw.metrics ?? raw.metricsJson;
  const { metrics, clusterSizes: metricClusters } =
    normalizeMetricsAndClusters(rawMetricsSource);
  const predictions = normalizePredictions(raw.predictions ?? raw.predictionsJson);

  let clusterSizes = metricClusters;
  if (clusterSizes.length === 0 && predictions.some((p) => p.cluster)) {
    const counts = new Map<string, number>();
    for (const p of predictions) {
      if (p.cluster) {
        const key = String(p.cluster);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    clusterSizes = Array.from(counts.entries()).map(([cluster, count]) => ({
      cluster,
      count,
    }));
  }

  const featureImportance = normalizeFeatureImportance(
    raw.featureImportance ?? raw.featureImportanceJson,
    rawMetricsSource,
  );

  const featureCols = tryParseJson<string[]>(
    raw.featureColumns ?? raw.featureColumnsJson,
    [],
  );
  const hyperparams = tryParseJson<Record<string, number | string>>(
    raw.hyperparams ?? raw.hyperparamsJson,
    {},
  );
  const computeObj = tryParseJson<Partial<AiComputeResource>>(
    raw.computeResource ?? raw.computeResourceJson,
    {},
  );

  return {
    id: resolvedId,
    jobId: resolvedId,
    name: String(raw.name ?? "Phiên huấn luyện AI"),
    pipelineId: raw.pipelineId ? String(raw.pipelineId) : null,
    datasetId: String(raw.datasetId ?? ""),
    algorithm: (raw.algorithm as AiAlgorithmId) ?? "LINEAR_REGRESSION",
    targetColumn: raw.targetColumn ? String(raw.targetColumn) : null,
    featureColumns: Array.isArray(featureCols) ? featureCols.map(String) : [],
    hyperparams: hyperparams && typeof hyperparams === "object" ? hyperparams : {},
    computeResource: {
      type: computeObj?.type === "GPU" ? "GPU" : "CPU",
      spec: String(computeObj?.spec ?? "4 vCPU"),
      cores: toFinite(computeObj?.cores) ?? 4,
      memoryGb: toFinite(computeObj?.memoryGb) ?? 8,
    },
    status: String(raw.status ?? "COMPLETED"),
    metrics,
    clusterSizes,
    predictions,
    featureImportance,
    executionLogs: normalizeLogs(raw.executionLogs ?? raw.logs ?? raw.logsJson),
    outputWorkbookId: raw.outputWorkbookId ? String(raw.outputWorkbookId) : null,
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
    finishedAt: raw.finishedAt ? String(raw.finishedAt) : null,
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
          requiresTarget:
            typeof item.requiresTarget === "boolean"
              ? item.requiresTarget
              : item.id !== "K_MEANS",
          defaultHyperparams:
            item.defaultHyperparams && Object.keys(item.defaultHyperparams).length > 0
              ? item.defaultHyperparams
              : (fallback?.defaultHyperparams ?? {}),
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

  async listCleanPipelines(): Promise<CleanPipelineDatasetOption[]> {
    try {
      const response = await client.get<Array<Record<string, unknown>>>("/v1/pipelines");
      if (!Array.isArray(response.data)) return [];
      return response.data
        .filter((p) => Boolean(p?.cleanWorkbookId))
        .map((p) => ({
          pipelineId: String(p.id ?? ""),
          pipelineName: String(p.name ?? "Pipeline làm sạch"),
          cleanWorkbookId: String(p.cleanWorkbookId),
          sourceType: p.sourceType ? String(p.sourceType) : undefined,
          updatedAt: p.updatedAt ? String(p.updatedAt) : undefined,
        }));
    } catch {
      return [];
    }
  },

  async listJobs(): Promise<AiTrainingJobDto[]> {
    const response = await client.get<RawJobPayload[]>("/v1/ai-studio/jobs");
    return (Array.isArray(response.data) ? response.data : []).map(normalizeAiTrainingJob);
  },

  async getJob(id: string): Promise<AiTrainingJobDto> {
    const response = await client.get<RawJobPayload>(
      `/v1/ai-studio/jobs/${encodeURIComponent(id)}`,
    );
    return normalizeAiTrainingJob(response.data ?? {});
  },

  async createJob(payload: CreateAiJobRequest): Promise<AiTrainingJobDto> {
    const response = await client.post<RawJobPayload>("/v1/ai-studio/jobs", payload);
    return normalizeAiTrainingJob(response.data ?? {});
  },

  async exportWorkbook(jobId: string, name?: string): Promise<ExportAiWorkbookResponse> {
    const response = await client.post<Record<string, unknown>>(
      `/v1/ai-studio/jobs/${encodeURIComponent(jobId)}/export-workbook`,
      name ? { name } : {},
    );
    const data = response.data ?? {};
    return {
      workbookId: String(data.workbookId ?? data.outputWorkbookId ?? data.id ?? ""),
      name: data.name ? String(data.name) : undefined,
      message: data.message ? String(data.message) : undefined,
    };
  },

  async deleteJob(jobId: string): Promise<void> {
    await client.delete(`/v1/ai-studio/jobs/${encodeURIComponent(jobId)}`);
  },
};
