import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  Sliders,
  Sparkles,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import type { DashboardItem } from "../../common/constants/types";
import { Badge, Button, Card, Input, Label, PageHeader, Select } from "../../components/ui";
import {
  aiStudioService,
  DEFAULT_AI_ALGORITHMS,
  DEFAULT_COMPUTE_PRESETS,
  DEFAULT_MEMORY_OPTIONS_GB,
  type AiAlgorithmId,
  type AiAlgorithmMetaDto,
  type AiComputeResource,
  type AiTrainingJobDto,
} from "../../services/ai-studio.service";
import {
  workbookService,
  type WorkbookColumnSchema,
} from "../../services/workbook.service";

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
    subtitle: "Metrics, Log & Xuất báo cáo",
    icon: BarChart3,
  },
] as const;

export default function AiStudioPage() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const initialDatasetId =
    searchParams.get("datasetId") || searchParams.get("workbookId") || "";
  const initialPipelineId = searchParams.get("pipelineId") || "";

  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [jobName, setJobName] = useState("Dự báo doanh thu bán hàng");
  const [datasets, setDatasets] = useState<DashboardItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(initialDatasetId);
  const [columnSchemas, setColumnSchemas] = useState<WorkbookColumnSchema[]>([]);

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

  const [computeResource, setComputeResource] = useState<AiComputeResource>({
    type: "CPU",
    spec: "CPU-4vCPU",
    cores: 4,
    memoryGb: 8,
  });

  const [recentJobs, setRecentJobs] = useState<AiTrainingJobDto[]>([]);

  useEffect(() => {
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

    Promise.resolve(workbookService.list?.())
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        setDatasets(list);
        if (!initialDatasetId && list.length > 0) {
          setSelectedDatasetId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setDatasets([]);
      });

    Promise.resolve(aiStudioService.listJobs?.())
      .then((jobs) => {
        if (!cancelled && Array.isArray(jobs)) {
          setRecentJobs(jobs);
        }
      })
      .catch(() => {
        // Endpoint may not be deployed yet during parallel development
        if (!cancelled) setRecentJobs([]);
      });

    return () => {
      cancelled = true;
    };
  }, [initialDatasetId]);

  useEffect(() => {
    if (!selectedDatasetId || typeof workbookService.getDataset !== "function") {
      return;
    }
    let cancelled = false;
    workbookService
      .getDataset(selectedDatasetId, { preview: true })
      .then((ds) => {
        if (cancelled || !ds) return;
        const schemas = Array.isArray(ds.columnSchemas) ? ds.columnSchemas : [];
        setColumnSchemas(schemas);
        const numericCols = schemas
          .filter((c) => c.role === "MEASURE" || c.dataType === "NUMBER")
          .map((c) => c.name);
        if (numericCols.length > 0) {
          setTargetColumn((prev) =>
            prev && schemas.some((s) => s.name === prev) ? prev : numericCols[0],
          );
          setFeatureColumns(
            schemas
              .map((s) => s.name)
              .filter((n) => n !== numericCols[0])
              .slice(0, 4),
          );
        } else {
          setTargetColumn(schemas[0]?.name ?? "");
          setFeatureColumns(schemas.slice(1, 5).map((s) => s.name));
        }
      })
      .catch(() => {
        if (!cancelled) setColumnSchemas([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDatasetId]);

  const currentAlgorithm = useMemo(
    () =>
      algorithms.find((a) => a.id === selectedAlgorithmId) ??
      DEFAULT_AI_ALGORITHMS[0],
    [algorithms, selectedAlgorithmId],
  );

  const numericColumns = useMemo(
    () =>
      columnSchemas.filter(
        (c) => c.role === "MEASURE" || String(c.dataType).toUpperCase() === "NUMBER",
      ),
    [columnSchemas],
  );

  const categoricalColumns = useMemo(
    () =>
      columnSchemas.filter(
        (c) => c.role !== "MEASURE" && String(c.dataType).toUpperCase() !== "NUMBER",
      ),
    [columnSchemas],
  );

  const handleSelectAlgorithm = (algo: AiAlgorithmMetaDto) => {
    setSelectedAlgorithmId(algo.id);
    setHyperparams({ ...algo.defaultHyperparams });
  };

  const toggleFeatureColumn = (colName: string) => {
    setFeatureColumns((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName],
    );
  };

  return (
    <div className="space-y-5" data-testid="ai-studio-page">
      <PageHeader
        title="AI Studio · Học máy Low-code"
        eyebrow="Data & AI › Low-code AI Studio"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => nav("/projects")}>
              <Database className="size-4" />
              Kho dữ liệu
            </Button>
            <Button
              variant="primary"
              onClick={() => setActiveStep(4)}
              data-testid="ai-studio-jump-results"
            >
              <Play className="size-4" />
              Xem khung Kết quả
            </Button>
          </div>
        }
      />

      {/* 4-Step Horizontal Stepper optimized for 1280x800 */}
      <div
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        role="tablist"
        aria-label="Các bước huấn luyện AI Studio"
      >
        {STUDIO_STEPS.map(({ step, title, subtitle, icon: Icon }) => {
          const isActive = activeStep === step;
          const isCompleted = activeStep > step;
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

      {/* Main 2-Column Workspace (Left: Active Step Content, Right: Job Summary Card) */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        <Card className="min-w-0 space-y-5">
          {/* STEP 1: Clean Input Dataset */}
          {activeStep === 1 && (
            <div className="space-y-4" data-testid="ai-step-panel-1">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Bước 1 · Chọn tập dữ liệu sạch đầu vào
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Kết nối trực tiếp dữ liệu sạch từ Data Pipeline hoặc Workbook hiện có.
                  </p>
                </div>
                {initialPipelineId && (
                  <Badge variant="info">Pipeline: {initialPipelineId.slice(0, 8)}</Badge>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label required>Tên phiên huấn luyện (Job Name)</Label>
                  <Input
                    value={jobName}
                    onChange={(e) => setJobName(e.target.value)}
                    placeholder="Nhập tên mô hình dự báo..."
                  />
                </div>
                <div>
                  <Label required>Tập dữ liệu sạch (Clean Dataset)</Label>
                  <Select
                    aria-label="Tập dữ liệu sạch"
                    className="w-full"
                    value={selectedDatasetId}
                    onChange={(e) => setSelectedDatasetId(e.target.value)}
                  >
                    {datasets.length === 0 ? (
                      <option value="">-- Chưa có tập dữ liệu --</option>
                    ) : (
                      datasets.map((ds) => (
                        <option key={ds.id} value={ds.id}>
                          {ds.name}
                        </option>
                      ))
                    )}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border bg-muted/30 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Cột số (Numeric / Measure)</span>
                    <Badge variant="success">{numericColumns.length} cột</Badge>
                  </div>
                  {numericColumns.length === 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Chọn tập dữ liệu để tự động nhận diện các cột số.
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

                <div className="rounded-xl border bg-muted/30 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Cột chữ / phân loại (Categorical)</span>
                    <Badge variant="info">{categoricalColumns.length} cột</Badge>
                  </div>
                  {categoricalColumns.length === 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Chọn tập dữ liệu để tự động nhận diện các cột phân loại.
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
            </div>
          )}

          {/* STEP 2: Algorithm, Target/Features & Hyperparameters */}
          {activeStep === 2 && (
            <div className="space-y-4" data-testid="ai-step-panel-2">
              <div className="border-b pb-3">
                <h2 className="text-base font-semibold text-ink">
                  Bước 2 · Chọn thuật toán & Cấu hình tham số Low-code
                </h2>
                <p className="text-xs text-muted-foreground">
                  Thiết lập mô hình trực quan không cần viết mã nguồn (chuẩn Vertex AI / Azure ML).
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
                          {algo.category}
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
                {currentAlgorithm.requiresTarget && (
                  <div>
                    <Label required>Cột mục tiêu cần dự đoán (Target Column)</Label>
                    <Select
                      aria-label="Cột mục tiêu"
                      className="w-full"
                      value={targetColumn}
                      onChange={(e) => setTargetColumn(e.target.value)}
                    >
                      {columnSchemas.length === 0 ? (
                        <option value="">-- Chọn từ tập dữ liệu ở Bước 1 --</option>
                      ) : (
                        columnSchemas.map((col) => (
                          <option key={col.name} value={col.name}>
                            {col.name} ({col.dataType})
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                )}

                <div>
                  <Label required>Biến đặc trưng đầu vào (Features)</Label>
                  <div className="mt-1 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border bg-muted/20 p-2.5">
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
                          return (
                            <label
                              key={col.name}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                                checked
                                  ? "border-primary bg-primary-tint text-primary font-medium"
                                  : "bg-white text-muted-foreground"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFeatureColumn(col.name)}
                                className="accent-primary"
                              />
                              <span>{col.name}</span>
                            </label>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border bg-muted/20 p-3.5">
                <div className="mb-2.5 text-xs font-semibold text-ink">
                  Siêu tham số huấn luyện (Hyperparameters)
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {currentAlgorithm.hyperparamSchema.map((param) => (
                    <div key={param.key}>
                      <Label>{param.label}</Label>
                      <Input
                        type="number"
                        step={param.step ?? 1}
                        min={param.min}
                        max={param.max}
                        value={String(hyperparams[param.key] ?? param.defaultValue)}
                        onChange={(e) =>
                          setHyperparams((prev) => ({
                            ...prev,
                            [param.key]: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Compute Resource (CPU / GPU & RAM) */}
          {activeStep === 3 && (
            <div className="space-y-4" data-testid="ai-step-panel-3">
              <div className="border-b pb-3">
                <h2 className="text-base font-semibold text-ink">
                  Bước 3 · Chọn tài nguyên tính toán (Compute Resource)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Cấu hình nhân xử lý CPU / GPU chuyên dụng và dung lượng bộ nhớ RAM cho phiên train.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {DEFAULT_COMPUTE_PRESETS.map((preset) => {
                  const selected = computeResource.spec === preset.spec;
                  return (
                    <button
                      key={preset.spec}
                      type="button"
                      data-testid={`compute-preset-${preset.spec}`}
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
                          {preset.cores} cores
                        </span>
                      </div>
                      <div className="mt-2 text-xs font-semibold text-ink">{preset.label}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        Khuyến nghị RAM: {preset.defaultMemoryGb} GB
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                <Label>Dung lượng bộ nhớ RAM</Label>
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
            </div>
          )}

          {/* STEP 4: Evaluation Metrics, Logs & Export Skeleton */}
          {activeStep === 4 && (
            <div className="space-y-4" data-testid="ai-step-panel-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Bước 4 · Kết quả huấn luyện & Đánh giá mô hình
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Theo dõi các chỉ số R² / RMSE / Accuracy, log tài nguyên CPU/GPU và xuất Workbook dự báo.
                  </p>
                </div>
                <Badge variant="muted">Khung sẵn sàng kết nối Engine AI</Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(currentAlgorithm.category === "REGRESSION"
                  ? ["R² Score", "RMSE", "MAE", "Thời gian chạy"]
                  : currentAlgorithm.category === "CLUSTERING"
                    ? ["Số cụm (K)", "Inertia", "Số mẫu", "Thời gian chạy"]
                    : ["Accuracy", "Precision", "Recall", "F1-Score"]
                ).map((metricLabel) => (
                  <div
                    key={metricLabel}
                    className="rounded-xl border bg-muted/30 p-3.5"
                  >
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {metricLabel}
                    </div>
                    <div className="mt-1 text-lg font-bold text-ink">—</div>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-4 text-center">
                  <Sparkles className="mb-2 size-7 text-primary/70" />
                  <div className="text-xs font-semibold text-ink">
                    Khung Biểu đồ Thực tế vs Dự đoán / Phân cụm
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Biểu đồ đối chiếu kết quả mô hình sẽ hiển thị tại đây sau khi chạy huấn luyện.
                  </div>
                </div>

                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-4 text-center">
                  <BarChart3 className="mb-2 size-7 text-primary/70" />
                  <div className="text-xs font-semibold text-ink">
                    Khung Mức độ quan trọng đặc trưng (Feature Importance)
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Xếp hạng đóng góp của từng cột đầu vào ({featureColumns.length} biến đã chọn).
                  </div>
                </div>
              </div>

              <div className="rounded-xl border bg-slate-950 p-3.5 font-mono text-xs text-slate-200">
                <div className="mb-1 text-[11px] font-semibold text-emerald-400">
                  [Execution Console · {computeResource.type} {computeResource.spec} ·{" "}
                  {computeResource.memoryGb}GB RAM]
                </div>
                <div className="text-slate-400">
                  Sẵn sàng khởi chạy phiên huấn luyện "{jobName}" với thuật toán{" "}
                  {currentAlgorithm.id}...
                </div>
              </div>

              {recentJobs.length > 0 && (
                <div className="rounded-xl border p-3.5">
                  <div className="mb-2 text-xs font-semibold text-ink">
                    Lịch sử phiên huấn luyện gần đây ({recentJobs.length})
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {recentJobs.slice(0, 5).map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2"
                      >
                        <span className="font-medium text-ink">{job.name}</span>
                        <Badge variant="info">{job.algorithm}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step Navigation Footer */}
          <div className="flex items-center justify-between border-t pt-4">
            <Button
              variant="secondary"
              disabled={activeStep === 1}
              onClick={() =>
                setActiveStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1))
              }
            >
              <ArrowLeft className="size-4" />
              Bước trước
            </Button>
            <div className="text-xs text-muted-foreground">
              Bước <b>{activeStep}</b> / 4
            </div>
            {activeStep < 4 ? (
              <Button
                variant="primary"
                onClick={() =>
                  setActiveStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4))
                }
              >
                Tiếp theo
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => setActiveStep(1)}>
                <BrainCircuit className="size-4" />
                Cấu hình lại từ Bước 1
              </Button>
            )}
          </div>
        </Card>

        {/* Right Summary Rail */}
        <Card className="h-fit space-y-3.5">
          <div className="flex items-center gap-2 border-b pb-2.5">
            <BrainCircuit className="size-4 text-primary" />
            <span className="text-sm font-semibold text-ink">Tóm tắt cấu hình AI</span>
          </div>
          <div className="space-y-2.5 text-xs">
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
                {computeResource.spec} ({computeResource.memoryGb} GB)
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
