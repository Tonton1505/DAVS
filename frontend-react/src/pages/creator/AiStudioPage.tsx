import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  History,
  LayoutDashboard,
  Play,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardItem } from "../../common/constants/types";
import { Badge, Button, Card, Dialog, Input, Label, PageHeader, Select } from "../../components/ui";
import { extractApiError } from "../../lib/api/error";
import {
  aiStudioService,
  DEFAULT_AI_ALGORITHMS,
  DEFAULT_COMPUTE_PRESETS,
  DEFAULT_MEMORY_OPTIONS_GB,
  type AiAlgorithmId,
  type AiAlgorithmMetaDto,
  type AiComputeResource,
  type AiComputeType,
  type AiTrainingJobDto,
  type CleanPipelineDatasetOption,
} from "../../services/ai-studio.service";
import {
  workbookService,
  type WorkbookColumnSchema,
} from "../../services/workbook.service";
import { useAuthStore } from "../../stores/auth.store";
import { useNotificationStore } from "../../stores/notification.store";
import { useUIStore } from "../../stores/ui.store";

interface StudioStepDef {
  step: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  icon: typeof Database;
}

const STUDIO_STEPS: readonly StudioStepDef[] = [
  {
    step: 1,
    title: "Dữ liệu sạch đầu vào",
    subtitle: "Chọn Dataset / Pipeline",
    icon: Database,
  },
  {
    step: 2,
    title: "Thuật toán & Cấu hình",
    subtitle: "Target, Features & Tham số",
    icon: Sliders,
  },
  {
    step: 3,
    title: "Tài nguyên tính toán",
    subtitle: "Chọn vCPU / GPU & RAM",
    icon: Cpu,
  },
  {
    step: 4,
    title: "Kết quả & Đánh giá",
    subtitle: "Metrics, Biểu đồ & Xuất báo cáo",
    icon: BarChart3,
  },
] as const;

const CHART_PALETTE = [
  "#C62828",
  "#1D4ED8",
  "#0F766E",
  "#D97706",
  "#7C3AED",
  "#374151",
];

function isNumericSchema(col: WorkbookColumnSchema): boolean {
  const role = String(col.role ?? "").toUpperCase();
  const dt = String(col.dataType ?? "").toUpperCase();
  if (dt === "NUMBER" || dt === "INTEGER" || dt === "FLOAT" || dt === "DECIMAL" || dt === "NUMERIC") {
    return true;
  }
  if (dt === "STRING" || dt === "DATE" || dt === "DATETIME" || dt === "BOOLEAN") {
    return false;
  }
  return role === "MEASURE";
}

function formatMetricNumber(val: number | undefined, isPercent = false): string {
  if (val === undefined || !Number.isFinite(val)) return "—";
  if (isPercent) {
    const pct = val <= 1 && val >= 0 ? val * 100 : val;
    return `${pct.toFixed(2)}%`;
  }
  if (Math.abs(val) >= 1000) {
    return val.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  }
  return val.toFixed(4).replace(/\.?0+$/, (m) => (m === "." ? "" : ""));
}

function formatAlgorithmCategoryVi(category: string): string {
  switch (String(category ?? "").trim().toUpperCase()) {
    case "REGRESSION":
      return "Hồi quy";
    case "CLASSIFICATION":
      return "Phân loại";
    case "CLUSTERING":
      return "Phân cụm";
    default:
      return category || "Học máy";
  }
}

function formatJobStatusVi(status: string): string {
  switch (String(status ?? "").trim().toUpperCase()) {
    case "COMPLETED":
    case "SUCCEEDED":
      return "Hoàn tất";
    case "RUNNING":
      return "Đang chạy";
    case "PENDING":
      return "Chờ xử lý";
    case "FAILED":
      return "Thất bại";
    default:
      return status || "Hoàn tất";
  }
}

function formatSafeDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString("vi-VN");
}

function sanitizeHyperparams(
  algo: AiAlgorithmMetaDto,
  draft: Record<string, number | string>,
): Record<string, number | string> {
  const clean: Record<string, number | string> = {};
  for (const param of algo.hyperparamSchema) {
    const rawVal = draft[param.key];
    const isBlank =
      rawVal === undefined ||
      rawVal === null ||
      (typeof rawVal === "string" && rawVal.trim() === "");
    const parsed = isBlank
      ? Number.NaN
      : typeof rawVal === "number"
        ? rawVal
        : Number(rawVal);
    let safeNum = Number.isFinite(parsed) ? parsed : Number(param.defaultValue);
    if (!Number.isFinite(safeNum)) {
      safeNum = 0;
    }
    if (typeof param.min === "number" && safeNum < param.min) {
      safeNum = param.min;
    }
    if (typeof param.max === "number" && safeNum > param.max) {
      safeNum = param.max;
    }
    clean[param.key] = safeNum;
  }
  return clean;
}

export default function AiStudioPage() {
  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const toast = useUIStore((s) => s.toast);
  const [searchParams] = useSearchParams();
  const initialDatasetId =
    searchParams.get("datasetId") ||
    searchParams.get("cleanWorkbookId") ||
    searchParams.get("workbookId") ||
    "";
  const initialPipelineId = searchParams.get("pipelineId") || "";

  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [jobName, setJobName] = useState("Dự báo doanh thu bán hàng");

  // Block 1: Clean Input Dataset & Pipeline Catalog
  const [datasets, setDatasets] = useState<DashboardItem[]>([]);
  const [cleanPipelines, setCleanPipelines] = useState<CleanPipelineDatasetOption[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(initialDatasetId);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(initialPipelineId);
  const [columnSchemas, setColumnSchemas] = useState<WorkbookColumnSchema[]>([]);
  const [sampleRows, setSampleRows] = useState<Array<Record<string, unknown>>>([]);
  const [totalDatasetRows, setTotalDatasetRows] = useState<number>(0);
  const [loadingDataset, setLoadingDataset] = useState<boolean>(false);

  // Block 2: Algorithms, Target/Features & Dynamic Hyperparameters
  const [algorithms, setAlgorithms] = useState<AiAlgorithmMetaDto[]>([
    ...DEFAULT_AI_ALGORITHMS,
  ]);
  const [selectedAlgorithmId, setSelectedAlgorithmId] =
    useState<AiAlgorithmId>("LINEAR_REGRESSION");
  const [targetColumn, setTargetColumn] = useState<string>("");
  const [featureColumns, setFeatureColumns] = useState<string[]>([]);
  const [hyperparams, setHyperparams] = useState<Record<string, number | string>>({
    ...DEFAULT_AI_ALGORITHMS[0].defaultHyperparams,
  });

  // Block 3: Compute Resource (CPU / GPU & RAM)
  const [computeTypeFilter, setComputeTypeFilter] = useState<AiComputeType | "ALL">("ALL");
  const [computeResource, setComputeResource] = useState<AiComputeResource>({
    type: "CPU",
    spec: "4 vCPU",
    cores: 4,
    memoryGb: 8,
  });

  // Block 4: Training Execution, Active Job Evaluation, History & Export
  const [training, setTraining] = useState<boolean>(false);
  const [exportingTarget, setExportingTarget] = useState<"studio" | "dashboard" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<AiTrainingJobDto | null>(null);
  const [recentJobs, setRecentJobs] = useState<AiTrainingJobDto[]>([]);
  const [deleteJobTarget, setDeleteJobTarget] = useState<AiTrainingJobDto | null>(null);
  const [deletingJob, setDeletingJob] = useState<boolean>(false);

  useEffect(() => {
    if (role === "viewer") return;
    let cancelled = false;

    Promise.resolve(aiStudioService.getAlgorithms?.())
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setAlgorithms(list);
        }
      })
      .catch(() => {
        // Fallback defaults already initialized
      });

    Promise.allSettled([
      Promise.resolve(workbookService.list?.()),
      Promise.resolve(aiStudioService.listCleanPipelines?.()),
    ]).then(([wbRes, pipeRes]) => {
      if (cancelled) return;
      const wbList =
        wbRes.status === "fulfilled" && Array.isArray(wbRes.value) ? wbRes.value : [];
      const pipeList =
        pipeRes.status === "fulfilled" && Array.isArray(pipeRes.value) ? pipeRes.value : [];
      setDatasets(wbList);
      setCleanPipelines(pipeList);

      if (!initialDatasetId) {
        if (pipeList.length > 0) {
          setSelectedDatasetId((prev) => prev || pipeList[0].cleanWorkbookId);
          setSelectedPipelineId((prev) => prev || pipeList[0].pipelineId);
        } else if (wbList.length > 0) {
          setSelectedDatasetId((prev) => prev || wbList[0].id);
        }
      }
    });

    Promise.resolve(aiStudioService.listJobs?.())
      .then((jobs) => {
        if (!cancelled && Array.isArray(jobs)) {
          setRecentJobs(jobs);
          if (jobs.length > 0) {
            setActiveJob((prev) => prev ?? jobs[0]);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setRecentJobs([]);
      });

    return () => {
      cancelled = true;
    };
  }, [initialDatasetId, role]);

  useEffect(() => {
    if (role === "viewer" || !selectedDatasetId || typeof workbookService.getDataset !== "function") {
      return;
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setLoadingDataset(true);
    });
    workbookService
      .getDataset(selectedDatasetId, { preview: true })
      .then((ds) => {
        if (cancelled || !ds) return;
        const schemas = Array.isArray(ds.columnSchemas) ? ds.columnSchemas : [];
        setColumnSchemas(schemas);
        setSampleRows(Array.isArray(ds.rows) ? ds.rows.slice(0, 5) : []);
        setTotalDatasetRows(ds.totalRows ?? ds.rows?.length ?? 0);

        const numericCols = schemas.filter(isNumericSchema).map((c) => c.name);
        if (numericCols.length > 0) {
          const nextTarget = numericCols[0];
          setTargetColumn((prev) =>
            prev && schemas.some((s) => s.name === prev) ? prev : nextTarget,
          );
          const candidateFeatures = numericCols.filter((n) => n !== nextTarget);
          setFeatureColumns(
            candidateFeatures.length > 0
              ? candidateFeatures
              : schemas
                  .map((s) => s.name)
                  .filter((n) => n !== nextTarget)
                  .slice(0, 4),
          );
        } else {
          const fallbackTarget = schemas[0]?.name ?? "";
          setTargetColumn(fallbackTarget);
          setFeatureColumns(schemas.slice(1, 5).map((s) => s.name));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setColumnSchemas([]);
          setSampleRows([]);
          setTotalDatasetRows(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDataset(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDatasetId, role]);

  const currentAlgorithm = useMemo(
    () =>
      algorithms.find((a) => a.id === selectedAlgorithmId) ??
      DEFAULT_AI_ALGORITHMS[0],
    [algorithms, selectedAlgorithmId],
  );

  const numericColumns = useMemo(
    () => columnSchemas.filter(isNumericSchema),
    [columnSchemas],
  );

  const categoricalColumns = useMemo(
    () => columnSchemas.filter((c) => !isNumericSchema(c)),
    [columnSchemas],
  );

  const visibleComputePresets = useMemo(
    () =>
      computeTypeFilter === "ALL"
        ? DEFAULT_COMPUTE_PRESETS
        : DEFAULT_COMPUTE_PRESETS.filter((p) => p.type === computeTypeFilter),
    [computeTypeFilter],
  );

  const handleSelectDatasetSource = (value: string) => {
    setErrorMessage(null);
    if (value.startsWith("pipeline:")) {
      const [, pipeId, wbId] = value.split(":");
      setSelectedPipelineId(pipeId || "");
      setSelectedDatasetId(wbId || "");
      return;
    }
    const matchedPipe = cleanPipelines.find((p) => p.cleanWorkbookId === value);
    setSelectedPipelineId(matchedPipe?.pipelineId ?? "");
    setSelectedDatasetId(value);
  };

  const handleSelectAlgorithm = (algo: AiAlgorithmMetaDto) => {
    setErrorMessage(null);
    setSelectedAlgorithmId(algo.id);
    setHyperparams({ ...algo.defaultHyperparams });
    if (!algo.requiresTarget && numericColumns.length > 0) {
      setFeatureColumns(numericColumns.map((c) => c.name));
    } else if (algo.requiresTarget && targetColumn) {
      setFeatureColumns((prev) => prev.filter((c) => c !== targetColumn));
    }
  };

  const handleTargetColumnChange = (nextTarget: string) => {
    setTargetColumn(nextTarget);
    setFeatureColumns((prev) => prev.filter((f) => f !== nextTarget));
  };

  const toggleFeatureColumn = (colName: string) => {
    setFeatureColumns((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName],
    );
  };

  const handleSelectAllNumericFeatures = () => {
    const candidates = numericColumns
      .map((c) => c.name)
      .filter((name) => !currentAlgorithm.requiresTarget || name !== targetColumn);
    setFeatureColumns(candidates);
  };

  const handleTrainModel = async () => {
    setErrorMessage(null);
    const trimmedName = jobName.trim();
    if (!trimmedName) {
      const msg = "Vui lòng nhập tên phiên huấn luyện AI.";
      setErrorMessage(msg);
      toast(msg, "error");
      return;
    }
    if (!selectedDatasetId) {
      const msg = "Vui lòng chọn tập dữ liệu sạch đầu vào ở Bước 1.";
      setErrorMessage(msg);
      toast(msg, "error");
      setActiveStep(1);
      return;
    }
    if (currentAlgorithm.requiresTarget && !targetColumn) {
      const msg = "Vui lòng chọn cột mục tiêu (Target Column) cần dự đoán ở Bước 2.";
      setErrorMessage(msg);
      toast(msg, "error");
      setActiveStep(2);
      return;
    }
    const effectiveFeatures = currentAlgorithm.requiresTarget
      ? featureColumns.filter((f) => f !== targetColumn)
      : featureColumns;
    if (effectiveFeatures.length === 0) {
      const msg = "Vui lòng chọn ít nhất 1 biến đặc trưng (Feature) ở Bước 2.";
      setErrorMessage(msg);
      toast(msg, "error");
      setActiveStep(2);
      return;
    }

    setTraining(true);
    try {
      const safeHyperparams = sanitizeHyperparams(currentAlgorithm, hyperparams);
      setHyperparams(safeHyperparams);
      const createdJob = await aiStudioService.createJob({
        name: trimmedName,
        pipelineId: selectedPipelineId || undefined,
        datasetId: selectedDatasetId,
        algorithm: selectedAlgorithmId,
        targetColumn: currentAlgorithm.requiresTarget ? targetColumn : undefined,
        featureColumns: effectiveFeatures,
        hyperparams: safeHyperparams,
        computeResource,
      });

      setActiveJob(createdJob);
      setRecentJobs((prev) => [
        createdJob,
        ...prev.filter((j) => j.jobId !== createdJob.jobId),
      ]);
      setActiveStep(4);
      void useNotificationStore.getState().load();
      toast(`Đã huấn luyện xong mô hình "${createdJob.name}"!`);
    } catch (err) {
      const parsed = extractApiError(err);
      const msg =
        parsed?.message ||
        "Không thể khởi chạy phiên huấn luyện AI. Vui lòng kiểm tra dữ liệu đầu vào hoặc kết nối máy chủ.";
      setErrorMessage(msg);
      toast(msg, "error");
    } finally {
      setTraining(false);
    }
  };

  const handleLoadHistoryJob = useCallback(
    async (job: AiTrainingJobDto) => {
      setErrorMessage(null);
      setActiveJob(job);
      setActiveStep(4);
      if (!job.jobId || typeof aiStudioService.getJob !== "function") return;
      try {
        const detail = await aiStudioService.getJob(job.jobId);
        if (detail && detail.jobId) {
          setActiveJob(detail);
        }
      } catch {
        // Keep summary job already selected
      }
    },
    [],
  );

  const handleConfirmDeleteJob = async () => {
    if (!deleteJobTarget) return;
    setDeletingJob(true);
    try {
      await aiStudioService.deleteJob(deleteJobTarget.jobId);
      setRecentJobs((prev) => {
        const remaining = prev.filter((j) => j.jobId !== deleteJobTarget.jobId);
        if (activeJob?.jobId === deleteJobTarget.jobId) {
          setActiveJob(remaining[0] ?? null);
        }
        return remaining;
      });
      toast(`Đã xóa phiên huấn luyện "${deleteJobTarget.name}".`);
      setDeleteJobTarget(null);
    } catch (err) {
      const parsed = extractApiError(err);
      toast(parsed?.message || "Không thể xóa phiên huấn luyện AI.", "error");
    } finally {
      setDeletingJob(false);
    }
  };

  const handleExportToAnalytics = async (destination: "studio" | "dashboard") => {
    if (!activeJob) return;
    setErrorMessage(null);
    setExportingTarget(destination);
    try {
      let targetWbId = activeJob.outputWorkbookId || "";
      if (!targetWbId) {
        const exported = await aiStudioService.exportWorkbook(
          activeJob.jobId,
          `${activeJob.name} (AI Result)`,
        );
        targetWbId = exported.workbookId;
        if (targetWbId) {
          setActiveJob((prev) =>
            prev ? { ...prev, outputWorkbookId: targetWbId } : prev,
          );
          setRecentJobs((prev) =>
            prev.map((j) =>
              j.jobId === activeJob.jobId ? { ...j, outputWorkbookId: targetWbId } : j,
            ),
          );
        }
      }

      if (!targetWbId) {
        toast("Không nhận được mã Workbook xuất ra từ máy chủ.", "error");
        return;
      }

      toast("Đã xuất bảng kết quả dự đoán sang Workbook!");
      if (destination === "dashboard") {
        nav(`/dashboards/new/design?workbookId=${encodeURIComponent(targetWbId)}`);
      } else {
        nav(`/sheets/new/edit?workbookId=${encodeURIComponent(targetWbId)}`);
      }
    } catch (err) {
      const parsed = extractApiError(err);
      const msg = parsed?.message || "Không thể xuất kết quả dự đoán sang Workbook.";
      setErrorMessage(msg);
      toast(msg, "error");
    } finally {
      setExportingTarget(null);
    }
  };

  // Build evaluation metric cards dynamically for the active job (or preview algorithm)
  const evaluationCards = useMemo(() => {
    const algoId = activeJob?.algorithm ?? selectedAlgorithmId;
    const m = activeJob?.metrics ?? {};

    if (algoId === "K_MEANS") {
      const totalClustered =
        activeJob?.clusterSizes.reduce((sum, c) => sum + c.count, 0) ||
        activeJob?.predictions.length ||
        0;
      const largestCluster =
        activeJob && activeJob.clusterSizes.length > 0
          ? [...activeJob.clusterSizes].sort((a, b) => b.count - a.count)[0]
          : null;
      const kVal = m.k ?? Number(activeJob?.hyperparams?.k ?? hyperparams.k ?? 3);
      return [
        { label: "Số cụm (K)", value: activeJob ? String(kVal) : "—" },
        { label: "Inertia (WCSS)", value: formatMetricNumber(m.inertia) },
        {
          label: "Số mẫu phân cụm",
          value: activeJob && totalClustered > 0 ? totalClustered.toLocaleString("vi-VN") : "—",
        },
        {
          label: "Cụm lớn nhất",
          value: largestCluster
            ? `${largestCluster.cluster} (${largestCluster.count})`
            : "—",
        },
      ];
    }

    const hasClassificationMetrics =
      m.accuracy !== undefined ||
      algoId === "LOGISTIC_REGRESSION" ||
      (algoId === "DECISION_TREE" && m.r2 === undefined);

    if (hasClassificationMetrics) {
      return [
        { label: "Accuracy", value: formatMetricNumber(m.accuracy, true) },
        { label: "Precision", value: formatMetricNumber(m.precision, true) },
        { label: "Recall", value: formatMetricNumber(m.recall, true) },
        { label: "F1-Score", value: formatMetricNumber(m.f1Score, true) },
      ];
    }

    return [
      { label: "R² Score", value: formatMetricNumber(m.r2) },
      { label: "RMSE", value: formatMetricNumber(m.rmse) },
      { label: "MAE", value: formatMetricNumber(m.mae) },
      {
        label: "Số mẫu đối chiếu",
        value:
          activeJob && activeJob.predictions.length > 0
            ? activeJob.predictions.length.toLocaleString("vi-VN")
            : "—",
      },
    ];
  }, [activeJob, selectedAlgorithmId, hyperparams.k]);

  const supervisedChartData = useMemo(() => {
    if (!activeJob || activeJob.algorithm === "K_MEANS") return [];
    if (activeJob.algorithm === "LOGISTIC_REGRESSION") return [];
    return activeJob.predictions
      .filter((p) => p.actual !== null && p.actual !== undefined && p.predicted !== null && p.predicted !== undefined)
      .slice(0, 60)
      .map((p, idx) => ({
        sample: p.label || `#${p.index ?? idx + 1}`,
        actual: Number(p.actual),
        predicted: Number(p.predicted),
      }));
  }, [activeJob]);

  const classificationSummaryData = useMemo(() => {
    if (!activeJob || activeJob.algorithm !== "LOGISTIC_REGRESSION") return [];
    const buckets = new Map<string, { label: string; actualCount: number; predictedCount: number }>();
    for (const p of activeJob.predictions) {
      const actualRaw = p.actualClass ?? p.actual;
      const predRaw = p.predictedClass ?? p.predicted;
      if (actualRaw !== null && actualRaw !== undefined) {
        const key = String(actualRaw);
        const entry = buckets.get(key) ?? { label: `Nhãn ${key}`, actualCount: 0, predictedCount: 0 };
        entry.actualCount += 1;
        buckets.set(key, entry);
      }
      if (predRaw !== null && predRaw !== undefined) {
        const key = String(predRaw);
        const entry = buckets.get(key) ?? { label: `Nhãn ${key}`, actualCount: 0, predictedCount: 0 };
        entry.predictedCount += 1;
        buckets.set(key, entry);
      }
    }
    return Array.from(buckets.values());
  }, [activeJob]);

  const clusterScatterGroups = useMemo(() => {
    if (!activeJob || activeJob.algorithm !== "K_MEANS") return [];
    const withCoords = activeJob.predictions.filter(
      (p) => typeof p.x === "number" && typeof p.y === "number" && Boolean(p.cluster),
    );
    if (withCoords.length === 0) return [];
    const map = new Map<string, Array<{ x: number; y: number; label: string }>>();
    for (const pt of withCoords) {
      const key = String(pt.cluster);
      const list = map.get(key) ?? [];
      list.push({ x: Number(pt.x), y: Number(pt.y), label: pt.label });
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([cluster, points]) => ({ cluster, points }));
  }, [activeJob]);

  const featureImportanceData = useMemo(() => {
    if (!activeJob || activeJob.featureImportance.length === 0) return [];
    const total = activeJob.featureImportance.reduce((s, i) => s + Math.abs(i.importance), 0);
    return activeJob.featureImportance.slice(0, 10).map((item) => ({
      feature: item.feature,
      importance:
        total > 0
          ? Number(((Math.abs(item.importance) / total) * 100).toFixed(2))
          : Number(item.importance.toFixed(4)),
    }));
  }, [activeJob]);

  return (
    <div className="space-y-5" data-testid="ai-studio-page">
      <PageHeader
        title="AI Studio · Học máy Low-code"
        eyebrow="Data & AI › Low-code AI Studio"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => nav("/pipeline")}>
              <Database className="size-4" />
              Data Pipeline
            </Button>
            <Button
              variant="primary"
              loading={training}
              disabled={training}
              onClick={() => void handleTrainModel()}
              data-testid="ai-train-submit-btn"
            >
              <Play className="size-4" />
              Huấn luyện mô hình AI
            </Button>
          </div>
        }
      />

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          <AlertCircle className="size-4 shrink-0 text-red-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 4-Step Horizontal Stepper optimized for 1280x800 */}
      <div
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        role="tablist"
        aria-label="Các bước huấn luyện AI Studio"
      >
        {STUDIO_STEPS.map(({ step, title, subtitle, icon: Icon }) => {
          const isActive = activeStep === step;
          const isCompleted = activeStep > step || (step === 4 && activeJob !== null && !isActive);
          return (
            <button
              key={step}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`ai-step-tab-${step}`}
              onClick={() => setActiveStep(step)}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                isActive
                  ? "border-primary bg-primary-tint/50 shadow-2xs"
                  : isCompleted
                    ? "border-emerald-200 bg-emerald-50/40 hover:border-emerald-300"
                    : "border-border bg-white hover:border-ink/40"
              }`}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                  isActive
                    ? "bg-primary text-white"
                    : isCompleted
                      ? "bg-emerald-600 text-white"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {isCompleted ? <CheckCircle2 className="size-4" /> : step}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Icon className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate">{title}</span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main 2-Column Workspace (Left: Active Block Content, Right: Job Summary & History) */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0 space-y-5">
          {/* BLOCK 1: Clean Input Dataset */}
          {activeStep === 1 && (
            <div className="space-y-4" data-testid="ai-step-panel-1">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Khối 1 · Chọn tập dữ liệu sạch đầu vào
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Nạp tập dữ liệu đã làm sạch từ Data Pipeline hoặc Workbook hiện có, tự động bóc tách cột số và cột chữ.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedPipelineId && (
                    <Badge variant="success">Từ Data Pipeline</Badge>
                  )}
                  {totalDatasetRows > 0 && (
                    <Badge variant="info">
                      {totalDatasetRows.toLocaleString("vi-VN")} dòng sạch
                    </Badge>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label required>Tên phiên huấn luyện (Job Name)</Label>
                  <Input
                    value={jobName}
                    onChange={(e) => setJobName(e.target.value)}
                    placeholder="Ví dụ: Dự báo doanh thu Q1/2027"
                  />
                </div>
                <div>
                  <Label required>Tập dữ liệu sạch (Pipeline / Workbook)</Label>
                  <Select
                    aria-label="Tập dữ liệu sạch"
                    className="w-full"
                    value={selectedDatasetId}
                    onChange={(e) => handleSelectDatasetSource(e.target.value)}
                  >
                    {cleanPipelines.length === 0 && datasets.length === 0 ? (
                      <option value="">-- Chưa có tập dữ liệu --</option>
                    ) : (
                      <>
                        {cleanPipelines.length > 0 && (
                          <optgroup label="Dữ liệu sạch xuất từ Data Pipeline">
                            {cleanPipelines.map((pipe) => (
                              <option
                                key={`pipe-${pipe.pipelineId}`}
                                value={pipe.cleanWorkbookId}
                              >
                                [Pipeline sạch] {pipe.pipelineName}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {datasets.length > 0 && (
                          <optgroup label="Workbook / Dataset trong kho">
                            {datasets.map((ds) => (
                              <option key={ds.id} value={ds.id}>
                                {ds.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    )}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border bg-emerald-50/40 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Cột số (Numeric / Measure)</span>
                    <Badge variant="success">{numericColumns.length} cột</Badge>
                  </div>
                  {loadingDataset ? (
                    <div className="text-xs text-muted-foreground">Đang phân tích lược đồ cột…</div>
                  ) : numericColumns.length === 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Chưa phát hiện cột số trong tập dữ liệu đang chọn.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {numericColumns.map((col) => (
                        <span
                          key={col.name}
                          className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900"
                        >
                          # {col.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border bg-sky-50/40 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Cột chữ (Categorical / Dimension)</span>
                    <Badge variant="info">{categoricalColumns.length} cột</Badge>
                  </div>
                  {loadingDataset ? (
                    <div className="text-xs text-muted-foreground">Đang phân tích lược đồ cột…</div>
                  ) : categoricalColumns.length === 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Không có cột phân loại chữ trong tập dữ liệu này.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {categoricalColumns.map((col) => (
                        <span
                          key={col.name}
                          className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900"
                        >
                          Abc {col.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {sampleRows.length > 0 && columnSchemas.length > 0 && (
                <div className="rounded-xl border bg-white p-3">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">
                      Xem trước dữ liệu sạch ({sampleRows.length} dòng đầu)
                    </span>
                    <span className="text-muted-foreground">
                      {columnSchemas.length} cột đã sẵn sàng đưa vào huấn luyện
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b bg-muted/60">
                        <tr>
                          {columnSchemas.slice(0, 7).map((col) => (
                            <th key={col.name} className="px-2.5 py-1.5 font-semibold text-ink">
                              {col.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sampleRows.map((row, idx) => (
                          <tr key={idx} className="border-b last:border-0">
                            {columnSchemas.slice(0, 7).map((col) => (
                              <td
                                key={col.name}
                                className="max-w-[150px] truncate px-2.5 py-1.5 text-muted-foreground"
                              >
                                {String(row[col.name] ?? "—")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BLOCK 2: Algorithm, Target/Features & Dynamic Hyperparameters */}
          {activeStep === 2 && (
            <div className="space-y-4" data-testid="ai-step-panel-2">
              <div className="border-b pb-3">
                <h2 className="text-base font-semibold text-ink">
                  Khối 2 · Thuật toán & Cấu hình tham số Low-code
                </h2>
                <p className="text-xs text-muted-foreground">
                  Chọn 1 trong 4 thuật toán học máy chuẩn GCP / Azure ML, đánh dấu Target & Features và tinh chỉnh siêu tham số.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {algorithms.map((algo) => {
                  const selected = algo.id === selectedAlgorithmId;
                  return (
                    <button
                      key={algo.id}
                      type="button"
                      onClick={() => handleSelectAlgorithm(algo)}
                      data-testid={`algo-card-${algo.id}`}
                      className={`rounded-xl border p-3.5 text-left transition-all ${
                        selected
                          ? "border-primary bg-primary-tint/40 shadow-2xs"
                          : "border-border bg-white hover:border-ink/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">{algo.name}</span>
                        <Badge variant={selected ? "danger" : "muted"}>
                          {formatAlgorithmCategoryVi(algo.category)}
                        </Badge>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {algo.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {currentAlgorithm.requiresTarget ? (
                  <div>
                    <Label required>Biến mục tiêu cần dự đoán (Target Column)</Label>
                    <Select
                      aria-label="Cột mục tiêu"
                      className="w-full"
                      value={targetColumn}
                      onChange={(e) => handleTargetColumnChange(e.target.value)}
                    >
                      {columnSchemas.length === 0 ? (
                        <option value="">-- Chọn tập dữ liệu ở Khối 1 trước --</option>
                      ) : (
                        columnSchemas.map((col) => (
                          <option key={col.name} value={col.name}>
                            {col.name} ({isNumericSchema(col) ? "Cột số" : "Cột chữ"})
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                ) : (
                  <div className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <div className="font-semibold text-ink">Học không giám sát (Unsupervised)</div>
                    <p className="mt-1">
                      Thuật toán <b>K-Means</b> tự động phân cụm dựa trên khoảng cách giữa các biến Features mà không cần chọn cột Target.
                    </p>
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <Label required>Biến đặc trưng (Features · {featureColumns.length})</Label>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={handleSelectAllNumericFeatures}
                        className="font-medium text-primary hover:underline"
                      >
                        Chọn cột số
                      </button>
                      <span className="text-border">|</span>
                      <button
                        type="button"
                        onClick={() => setFeatureColumns([])}
                        className="text-muted-foreground hover:text-ink hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border bg-muted/20 p-2.5">
                    {columnSchemas.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        Chưa có danh sách cột từ tập dữ liệu.
                      </span>
                    ) : (
                      columnSchemas
                        .filter(
                          (c) => !currentAlgorithm.requiresTarget || c.name !== targetColumn,
                        )
                        .map((col) => {
                          const checked = featureColumns.includes(col.name);
                          const numeric = isNumericSchema(col);
                          return (
                            <label
                              key={col.name}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                checked
                                  ? "border-primary bg-primary-tint font-medium text-primary"
                                  : "bg-white text-muted-foreground hover:border-ink/40"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFeatureColumn(col.name)}
                                className="accent-primary"
                              />
                              <span>
                                {numeric ? "#" : "Abc"} {col.name}
                              </span>
                            </label>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border bg-muted/20 p-3.5">
                <div className="mb-2.5 text-xs font-semibold text-ink">
                  Cấu hình tham số huấn luyện ({currentAlgorithm.name})
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {currentAlgorithm.hyperparamSchema.map((param) => (
                    <div key={param.key}>
                      <Label>{param.label}</Label>
                      {param.type === "select" && Array.isArray(param.options) ? (
                        <Select
                          aria-label={param.label}
                          className="w-full"
                          value={String(hyperparams[param.key] ?? param.defaultValue)}
                          onChange={(e) =>
                            setHyperparams((prev) => ({
                              ...prev,
                              [param.key]: Number(e.target.value),
                            }))
                          }
                        >
                          {param.options.map((opt) => {
                            const numOpt = Number(opt);
                            const trainPct = Math.round(numOpt * 100);
                            const testPct = 100 - trainPct;
                            return (
                              <option key={String(opt)} value={String(opt)}>
                                {param.key === "trainSplit"
                                  ? `${trainPct}% Train / ${testPct}% Test`
                                  : String(opt)}
                              </option>
                            );
                          })}
                        </Select>
                      ) : (
                        <Input
                          aria-label={param.label}
                          type="number"
                          step={param.step ?? 1}
                          min={param.min}
                          max={param.max}
                          value={String(hyperparams[param.key] ?? param.defaultValue)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") {
                              setHyperparams((prev) => ({ ...prev, [param.key]: "" }));
                              return;
                            }
                            const num = Number(raw);
                            if (Number.isFinite(num)) {
                              setHyperparams((prev) => ({ ...prev, [param.key]: num }));
                            }
                          }}
                          onBlur={() => {
                            setHyperparams((prev) =>
                              sanitizeHyperparams(currentAlgorithm, prev),
                            );
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* BLOCK 3: Compute Resource (CPU / GPU & RAM) */}
          {activeStep === 3 && (
            <div className="space-y-4" data-testid="ai-step-panel-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Khối 3 · Tài nguyên tính toán (Compute Resource)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Chọn cấu hình CPU (2 / 4 / 8 vCPU) hoặc GPU tăng tốc (T4 1x / A100 1x / A100 2x) và bộ nhớ RAM.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border bg-muted/50 p-0.5 text-xs">
                  {(["ALL", "CPU", "GPU"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setComputeTypeFilter(tab)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        computeTypeFilter === tab
                          ? "bg-white text-primary shadow-2xs"
                          : "text-muted-foreground hover:text-ink"
                      }`}
                    >
                      {tab === "ALL" ? "Tất cả" : tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {visibleComputePresets.map((preset) => {
                  const selected =
                    computeResource.type === preset.type &&
                    computeResource.spec === preset.spec;
                  return (
                    <button
                      key={`${preset.type}-${preset.spec}`}
                      type="button"
                      data-testid={`compute-preset-${preset.spec.replace(/\s+/g, "-")}`}
                      onClick={() =>
                        setComputeResource({
                          type: preset.type,
                          spec: preset.spec,
                          cores: preset.cores,
                          memoryGb: preset.defaultMemoryGb,
                        })
                      }
                      className={`rounded-xl border p-3.5 text-left transition-all ${
                        selected
                          ? "border-primary bg-primary-tint/40 shadow-2xs"
                          : "border-border bg-white hover:border-ink/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant={preset.type === "GPU" ? "danger" : "info"}>
                          {preset.type}
                        </Badge>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {preset.cores} vCPU cores
                        </span>
                      </div>
                      <div className="mt-2 text-xs font-semibold text-ink">{preset.label}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        RAM mặc định: {preset.defaultMemoryGb} GB
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                <Label>Dung lượng bộ nhớ RAM (4 / 8 / 16 / 32 GB)</Label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {DEFAULT_MEMORY_OPTIONS_GB.map((gb) => {
                    const active = computeResource.memoryGb === gb;
                    return (
                      <button
                        key={gb}
                        type="button"
                        onClick={() =>
                          setComputeResource((prev) => ({ ...prev, memoryGb: gb }))
                        }
                        className={`rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? "border-primary bg-primary text-white"
                            : "bg-white text-ink hover:bg-muted"
                        }`}
                      >
                        {gb} GB RAM
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-tint/30 p-4">
                <div className="text-xs">
                  <div className="font-semibold text-ink">
                    Sẵn sàng khởi chạy phiên huấn luyện "{jobName}"
                  </div>
                  <div className="mt-0.5 text-muted-foreground">
                    Cấu hình: <b>{currentAlgorithm.name}</b> · Phần cứng{" "}
                    <b>
                      {computeResource.type} ({computeResource.spec}) · {computeResource.memoryGb} GB RAM
                    </b>
                  </div>
                </div>
                <Button
                  variant="primary"
                  loading={training}
                  disabled={training}
                  onClick={() => void handleTrainModel()}
                >
                  <Play className="size-4" />
                  Bắt đầu Huấn luyện ngay
                </Button>
              </div>
            </div>
          )}

          {/* BLOCK 4: Real Evaluation Metrics, Charts, Execution Logs & Export to Studio/Dashboard */}
          {activeStep === 4 && (
            <div className="space-y-4" data-testid="ai-step-panel-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Khối 4 · Kết quả & Đánh giá mô hình{" "}
                    {activeJob ? `— ${activeJob.name}` : ""}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Chỉ số đánh giá thực tế, biểu đồ đối chiếu dự đoán / phân cụm, mức độ quan trọng đặc trưng và xuất sang Studio / Dashboard.
                  </p>
                </div>

                {activeJob && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      className="text-xs"
                      loading={exportingTarget === "dashboard"}
                      disabled={exportingTarget !== null}
                      onClick={() => void handleExportToAnalytics("dashboard")}
                    >
                      <LayoutDashboard className="size-3.5" />
                      Đưa sang Dashboard
                    </Button>
                    <Button
                      variant="primary"
                      className="text-xs"
                      loading={exportingTarget === "studio"}
                      disabled={exportingTarget !== null}
                      onClick={() => void handleExportToAnalytics("studio")}
                      data-testid="ai-export-workbook-btn"
                    >
                      <ExternalLink className="size-3.5" />
                      Đưa kết quả sang Dashboard / Studio
                    </Button>
                  </div>
                )}
              </div>

              {/* Metric Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {evaluationCards.map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border bg-muted/30 p-3.5"
                  >
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {card.label}
                    </div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-ink">
                      {card.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Charts Grid: Left = Actual vs Predicted / Clustering, Right = Feature Importance */}
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Chart 1: Actual vs Predicted OR K-Means Cluster Distribution */}
                <div
                  className="rounded-xl border bg-white p-3.5"
                  data-testid="ai-evaluation-primary-chart"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">
                      {(activeJob?.algorithm ?? selectedAlgorithmId) === "K_MEANS"
                        ? "Biểu đồ Phân cụm K-Means"
                        : activeJob?.algorithm === "LOGISTIC_REGRESSION"
                          ? "Phân bố Nhãn Thực tế vs Dự đoán"
                          : "Biểu đồ Thực tế vs Dự đoán"}
                    </span>
                    {activeJob && (
                      <Badge variant="info">{activeJob.algorithm}</Badge>
                    )}
                  </div>

                  {!activeJob ? (
                    <div className="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center">
                      <Sparkles className="mb-2 size-7 text-primary/70" />
                      <div className="text-xs font-medium text-ink">
                        Chưa có phiên huấn luyện nào được chọn
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Bấm <b>Huấn luyện mô hình AI</b> để tính toán và vẽ biểu đồ đánh giá thực tế.
                      </p>
                    </div>
                  ) : activeJob.algorithm === "K_MEANS" ? (
                    clusterScatterGroups.length > 0 ? (
                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height={224} minWidth={0}>
                          <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: 0 }}>
                            <CartesianGrid stroke="#E5E7EB" />
                            <XAxis type="number" dataKey="x" name="Trục X" tick={{ fontSize: 11 }} />
                            <YAxis type="number" dataKey="y" name="Trục Y" tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            {clusterScatterGroups.map((grp, idx) => (
                              <Scatter
                                key={grp.cluster}
                                name={grp.cluster}
                                data={grp.points}
                                fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                                isAnimationActive={false}
                              />
                            ))}
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    ) : activeJob.clusterSizes.length > 0 ? (
                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height={224} minWidth={0}>
                          <BarChart
                            data={activeJob.clusterSizes}
                            margin={{ top: 10, right: 16, bottom: 8, left: 0 }}
                          >
                            <CartesianGrid stroke="#E5E7EB" vertical={false} />
                            <XAxis dataKey="cluster" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="count" name="Số lượng mẫu" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                              {activeJob.clusterSizes.map((entry, idx) => (
                                <Cell
                                  key={entry.cluster}
                                  fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
                        Đã gom cụm thành công ({activeJob.predictions.length} bản ghi).
                      </div>
                    )
                  ) : supervisedChartData.length > 0 ? (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height={224} minWidth={0}>
                        <LineChart
                          data={supervisedChartData}
                          margin={{ top: 10, right: 16, bottom: 8, left: 0 }}
                        >
                          <CartesianGrid stroke="#E5E7EB" vertical={false} />
                          <XAxis dataKey="sample" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line
                            type="monotone"
                            dataKey="actual"
                            name="Thực tế (Actual)"
                            stroke="#1E293B"
                            strokeWidth={2}
                            dot={{ r: 2.5 }}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="predicted"
                            name="Dự đoán (Predicted)"
                            stroke="#C62828"
                            strokeWidth={2}
                            strokeDasharray="4 2"
                            dot={{ r: 2.5 }}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : classificationSummaryData.length > 0 ? (
                    <div className="h-56 w-full" data-testid="ai-classification-bar-chart">
                      <ResponsiveContainer width="100%" height={224} minWidth={0}>
                        <BarChart
                          data={classificationSummaryData}
                          margin={{ top: 10, right: 16, bottom: 8, left: 0 }}
                        >
                          <CartesianGrid stroke="#E5E7EB" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar
                            dataKey="actualCount"
                            name="Thực tế"
                            fill="#1E293B"
                            radius={[4, 4, 0, 0]}
                            isAnimationActive={false}
                          />
                          <Bar
                            dataKey="predictedCount"
                            name="Dự đoán"
                            fill="#C62828"
                            radius={[4, 4, 0, 0]}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
                      Mô hình đã hoàn tất tính toán chỉ số đánh giá.
                    </div>
                  )}
                </div>

                {/* Chart 2: Feature Importance */}
                <div
                  className="rounded-xl border bg-white p-3.5"
                  data-testid="ai-feature-importance-chart"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">
                      Mức độ quan trọng đặc trưng (%)
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {featureImportanceData.length > 0
                        ? `${featureImportanceData.length} biến đóng góp`
                        : `${featureColumns.length} biến đầu vào`}
                    </span>
                  </div>

                  {featureImportanceData.length > 0 ? (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height={224} minWidth={0}>
                        <BarChart
                          layout="vertical"
                          data={featureImportanceData}
                          margin={{ top: 6, right: 20, bottom: 6, left: 12 }}
                        >
                          <CartesianGrid stroke="#E5E7EB" horizontal={false} />
                          <XAxis
                            type="number"
                            tick={{ fontSize: 10 }}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <YAxis
                            type="category"
                            dataKey="feature"
                            width={100}
                            tick={{ fontSize: 11 }}
                          />
                          <Tooltip formatter={(val) => [`${val}%`, "Tỷ trọng ảnh hưởng"]} />
                          <Bar
                            dataKey="importance"
                            name="Tỷ trọng (%)"
                            fill="#C62828"
                            radius={[0, 4, 4, 0]}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center">
                      <BarChart3 className="mb-2 size-7 text-primary/70" />
                      <div className="text-xs font-medium text-ink">
                        {activeJob?.algorithm === "K_MEANS"
                          ? "K-Means sử dụng toàn bộ không gian biến đồng đều"
                          : "Biểu đồ Feature Importance"}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Hiển thị mức đóng góp (%) của từng cột Feature sau khi huấn luyện mô hình có giám sát.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Execution Console Logs with CPU/GPU Spec */}
              <div
                className="rounded-xl border bg-slate-950 p-3.5 font-mono text-xs text-slate-200"
                data-testid="ai-execution-logs"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-400">
                  <span>
                    [Nhật ký thực thi ·{" "}
                    {(activeJob?.computeResource ?? computeResource).type}{" "}
                    {(activeJob?.computeResource ?? computeResource).spec} ·{" "}
                    {(activeJob?.computeResource ?? computeResource).cores} cores ·{" "}
                    {(activeJob?.computeResource ?? computeResource).memoryGb} GB RAM]
                  </span>
                  {formatSafeDateTime(activeJob?.finishedAt) && (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Clock className="size-3" />
                      {formatSafeDateTime(activeJob?.finishedAt)}
                    </span>
                  )}
                </div>
                {activeJob && activeJob.executionLogs.length > 0 ? (
                  <div className="max-h-36 space-y-1 overflow-y-auto text-[11px] leading-relaxed text-slate-300">
                    {activeJob.executionLogs.map((line, idx) => (
                      <div key={idx}>{line}</div>
                    ))}
                  </div>
                ) : (
                  <div className="text-slate-400">
                    {activeJob
                      ? `[INFO] Phiên "${activeJob.name}" (${activeJob.algorithm}) hoàn tất với trạng thái ${activeJob.status}.`
                      : `Sẵn sàng khởi chạy phiên huấn luyện "${jobName}" với thuật toán ${currentAlgorithm.id}...`}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step Navigation Footer */}
          <div className="flex items-center justify-between border-t pt-4">
            <Button
              variant="secondary"
              disabled={activeStep === 1 || training}
              onClick={() =>
                setActiveStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1))
              }
            >
              <ArrowLeft className="size-4" />
              Bước trước
            </Button>
            <div className="text-xs text-muted-foreground">
              Khối <b>{activeStep}</b> / 4
            </div>
            {activeStep < 3 ? (
              <Button
                variant="primary"
                onClick={() =>
                  setActiveStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4))
                }
              >
                Tiếp theo
                <ArrowRight className="size-4" />
              </Button>
            ) : activeStep === 3 ? (
              <Button
                variant="primary"
                loading={training}
                disabled={training}
                onClick={() => void handleTrainModel()}
              >
                <Play className="size-4" />
                Huấn luyện & Xem kết quả
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setActiveStep(1)}>
                <BrainCircuit className="size-4" />
                Cấu hình phiên mới
              </Button>
            )}
          </div>
        </Card>

        {/* Right Rail: Configuration Summary + Training Run History */}
        <div className="space-y-4">
          <Card className="space-y-3.5">
            <div className="flex items-center gap-2 border-b pb-2.5">
              <BrainCircuit className="size-4 text-primary" />
              <span className="text-sm font-semibold text-ink">Tóm tắt cấu hình AI</span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">Tên phiên:</span>
                <span className="text-right font-medium text-ink">{jobName || "—"}</span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">Thuật toán:</span>
                <span className="text-right font-medium text-ink">{currentAlgorithm.id}</span>
              </div>
              {currentAlgorithm.requiresTarget && (
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">Biến Target:</span>
                  <span className="text-right font-medium text-ink">
                    {targetColumn || "Chưa chọn"}
                  </span>
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">Số biến Features:</span>
                <span className="text-right font-medium text-ink">
                  {featureColumns.length} cột
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">Phần cứng:</span>
                <span className="text-right font-medium text-ink">
                  {computeResource.type} · {computeResource.spec} ({computeResource.memoryGb} GB)
                </span>
              </div>
            </div>
          </Card>

          <Card className="space-y-3" data-testid="ai-job-history-card">
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <History className="size-4 text-primary" />
                <span>Lịch sử các lần chạy</span>
              </div>
              <Badge variant="muted">{recentJobs.length}</Badge>
            </div>

            {recentJobs.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted-foreground">
                Chưa có phiên huấn luyện nào được lưu.
              </div>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                {recentJobs.map((job) => {
                  const isSelected = activeJob?.jobId === job.jobId;
                  return (
                    <div
                      key={job.jobId || job.name}
                      className={`group flex items-start gap-1.5 rounded-xl border p-2.5 text-left text-xs transition-all ${
                        isSelected
                          ? "border-primary bg-primary-tint/40"
                          : "border-border bg-white hover:bg-muted/50"
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`ai-history-item-${job.jobId}`}
                        onClick={() => void handleLoadHistoryJob(job)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                            {job.name}
                          </span>
                          <Badge
                            variant={
                              job.status === "FAILED"
                                ? "danger"
                                : job.status === "RUNNING"
                                  ? "info"
                                  : "success"
                            }
                          >
                            {formatJobStatusVi(job.status)}
                          </Badge>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{job.algorithm}</span>
                          <span>
                            {job.computeResource.type} {job.computeResource.spec}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa phiên ${job.name}`}
                        title="Xóa phiên huấn luyện"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteJobTarget(job);
                        }}
                        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-primary-tint hover:text-primary"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Dialog
        open={Boolean(deleteJobTarget)}
        onOpenChange={(open) => !open && !deletingJob && setDeleteJobTarget(null)}
        title={`Xóa phiên huấn luyện · ${deleteJobTarget?.name ?? ""}`}
        className="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Bạn có chắc chắn muốn xóa vĩnh viễn phiên huấn luyện{" "}
            <b className="text-ink">{deleteJobTarget?.name}</b>? Workbook đã xuất (nếu có) sẽ vẫn
            được giữ lại.
          </p>
          <div className="flex justify-end gap-2">
            <Button disabled={deletingJob} onClick={() => setDeleteJobTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              loading={deletingJob}
              onClick={() => void handleConfirmDeleteJob()}
            >
              Xác nhận xóa
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
