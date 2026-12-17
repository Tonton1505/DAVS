import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  GitBranch,
  LayoutDashboard,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Terminal,
  Workflow,
  XCircle,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import type { DashboardItem } from "../../common/constants/types";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  FormField,
  Input,
  Label,
  PageHeader,
  Select,
  cn,
} from "../../components/ui";
import { applyApiError } from "../../lib/api/error";
import {
  DEFAULT_PIPELINE_STEPS,
  executePipelineLocally,
  pipelineService,
  profileDatasetRows,
  type MySqlConnectionDto,
  type MySqlConnectionTestResponse,
  type NullHandlingStrategy,
  type PipelineRunResponseDto,
  type PipelineSourceType,
  type PipelineStepConfig,
  type RawDatasetProfileDto,
} from "../../services/pipeline.service";
import {
  sqlWorkspaceService,
  type SqlColumnSchemaDto,
  type SqlTableSchemaDto,
} from "../../services/sql-workspace.service";
import { aiStudioService, type AiTrainingJobDto } from "../../services/ai-studio.service";
import { vizService, type DashboardDto } from "../../services/viz.service";
import { workbookService } from "../../services/workbook.service";
import { useNotificationStore } from "../../stores/notification.store";
import { useUIStore } from "../../stores/ui.store";

function LayerConnector() {
  return (
    <div className="flex justify-center py-1" aria-hidden="true">
      <div className="flex flex-col items-center">
        <div className="h-4 w-0.5 bg-border" />
        <div className="flex size-6 items-center justify-center rounded-full border bg-white text-muted-foreground shadow-xs">
          <ArrowDown className="size-3.5" />
        </div>
        <div className="h-4 w-0.5 bg-border" />
      </div>
    </div>
  );
}

function LayerHeader({
  layerNumber,
  title,
  subtitle,
  badge,
}: {
  layerNumber: number;
  title: string;
  subtitle: string;
  badge?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">
          {layerNumber}
        </span>
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {badge && <Badge variant="info">{badge}</Badge>}
    </div>
  );
}

export default function DataPipelinePage() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const pushToast = useUIStore((s) => s.toast);

  const initialSourceType =
    searchParams.get("sourceType")?.toUpperCase() === "MYSQL" ? "MYSQL" : "WORKBOOK";
  const initialSourceId =
    searchParams.get("sourceId") || searchParams.get("workbookId") || "";

  // Layer 1: Raw data source state
  const [sourceType, setSourceType] = useState<PipelineSourceType>(initialSourceType);
  const [workbooks, setWorkbooks] = useState<DashboardItem[]>([]);
  const [mysqlConnections, setMysqlConnections] = useState<MySqlConnectionDto[]>([]);
  const [selectedWorkbookId, setSelectedWorkbookId] = useState<string>(
    initialSourceType === "WORKBOOK" ? initialSourceId : "",
  );
  const [selectedMySqlId, setSelectedMySqlId] = useState<string>(
    initialSourceType === "MYSQL" ? initialSourceId : "",
  );
  const [mysqlTables, setMysqlTables] = useState<SqlTableSchemaDto[]>([]);
  const [selectedMySqlTable, setSelectedMySqlTable] = useState<string>(
    searchParams.get("tableName") || "",
  );
  const [loadingSources, setLoadingSources] = useState(true);

  // MySQL Modal state
  const [mysqlModalOpen, setMysqlModalOpen] = useState(false);
  const [mysqlForm, setMysqlForm] = useState({
    name: "",
    host: "127.0.0.1",
    port: "3306",
    databaseName: "",
    username: "root",
    password: "",
  });
  const [testingMySql, setTestingMySql] = useState(false);
  const [savingMySql, setSavingMySql] = useState(false);
  const [mysqlTestResult, setMysqlTestResult] = useState<MySqlConnectionTestResponse | null>(null);
  const [mysqlModalError, setMysqlModalError] = useState<string | null>(null);

  // Layer 2: Raw dataset & profile
  const [rawRows, setRawRows] = useState<Array<Record<string, unknown>>>([]);
  const [rawColumns, setRawColumns] = useState<SqlColumnSchemaDto[]>([]);
  const [rawProfile, setRawProfile] = useState<RawDatasetProfileDto | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Layer 3: Cleaning steps
  const [steps, setSteps] = useState<PipelineStepConfig[]>(() =>
    DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s, params: { ...s.params } })),
  );

  // Layer 5: Pipeline run result
  const [outputDatasetName, setOutputDatasetName] = useState("");
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [runResult, setRunResult] = useState<PipelineRunResponseDto | null>(null);
  const [savedCleanWorkbookId, setSavedCleanWorkbookId] = useState<string | null>(null);
  const [savingCleanOutput, setSavingCleanOutput] = useState(false);

  // Data Lineage mini: downstream AI Jobs & Dashboards
  const [relatedAiJobs, setRelatedAiJobs] = useState<AiTrainingJobDto[]>([]);
  const [relatedDashboards, setRelatedDashboards] = useState<DashboardDto[]>([]);

  const activeSourceId = sourceType === "WORKBOOK" ? selectedWorkbookId : selectedMySqlId;

  const activeSourceLabel = useMemo(() => {
    if (sourceType === "WORKBOOK") {
      return workbooks.find((w) => w.id === selectedWorkbookId)?.name ?? "Workbook";
    }
    const conn = mysqlConnections.find((c) => c.id === selectedMySqlId);
    if (!conn) return "MySQL";
    return selectedMySqlTable ? `${conn.name} · ${selectedMySqlTable}` : conn.name;
  }, [sourceType, workbooks, selectedWorkbookId, mysqlConnections, selectedMySqlId, selectedMySqlTable]);

  // Load Workbooks & MySQL Connections on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [wbList, mysqlList] = await Promise.all([
          workbookService.list().catch(() => [] as DashboardItem[]),
          pipelineService.listMySqlConnections().catch(() => [] as MySqlConnectionDto[]),
        ]);
        if (cancelled) return;
        setWorkbooks(wbList);
        setMysqlConnections(mysqlList);
        setSelectedWorkbookId((prev) => prev || wbList[0]?.id || "");
        setSelectedMySqlId((prev) => prev || mysqlList[0]?.id || "");
      } finally {
        if (!cancelled) setLoadingSources(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load MySQL tables when a MySQL connection is selected
  useEffect(() => {
    if (sourceType !== "MYSQL" || !selectedMySqlId) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const schemas = await sqlWorkspaceService.getSchema("MYSQL", selectedMySqlId);
        if (cancelled) return;
        setMysqlTables(schemas);
        setSelectedMySqlTable((prev) =>
          prev && schemas.some((t) => t.tableName === prev)
            ? prev
            : schemas[0]?.tableName || "",
        );
      } catch (err) {
        if (!cancelled) {
          setMysqlTables([]);
          setProfileError(applyApiError(err, { fallbackMessage: "Không thể tải danh sách bảng MySQL." }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceType, selectedMySqlId]);

  // Profile raw dataset whenever active source / table changes
  const loadRawDatasetProfile = useCallback(async () => {
    setProfileError(null);
    setRunResult(null);
    setSavedCleanWorkbookId(null);

    if (sourceType === "WORKBOOK") {
      if (!selectedWorkbookId) {
        setRawRows([]);
        setRawColumns([]);
        setRawProfile(null);
        return;
      }
      setLoadingProfile(true);
      try {
        const ds = await workbookService.getDataset(selectedWorkbookId);
        const cols: SqlColumnSchemaDto[] = ds.columnSchemas.map((c) => ({
          name: c.name,
          dataType: c.dataType,
          nullable: true,
        }));
        const rows = ds.rows ?? [];
        setRawRows(rows);
        setRawColumns(cols);
        const prof = profileDatasetRows(ds.name || "Workbook", rows, cols);
        setRawProfile(prof);
        setOutputDatasetName(`${ds.name || "Dataset"} (Clean)`);
      } catch (err) {
        setRawRows([]);
        setRawColumns([]);
        setRawProfile(null);
        setProfileError(applyApiError(err, { fallbackMessage: "Không thể đọc dữ liệu từ Workbook này." }));
      } finally {
        setLoadingProfile(false);
      }
      return;
    }

    // MYSQL mode
    if (!selectedMySqlId || !selectedMySqlTable) {
      setRawRows([]);
      setRawColumns([]);
      setRawProfile(null);
      return;
    }
    setLoadingProfile(true);
    try {
      const res = await sqlWorkspaceService.executeSql({
        sourceType: "MYSQL",
        sourceId: selectedMySqlId,
        tableName: selectedMySqlTable,
        sql: `SELECT * FROM ${selectedMySqlTable} LIMIT 500;`,
      });
      const rows = res.rows ?? [];
      const cols = res.columns ?? [];
      setRawRows(rows);
      setRawColumns(cols);
      const prof = profileDatasetRows(selectedMySqlTable, rows, cols);
      setRawProfile(prof);
      setOutputDatasetName(`${selectedMySqlTable} (Clean)`);
    } catch (err) {
      setRawRows([]);
      setRawColumns([]);
      setRawProfile(null);
      setProfileError(applyApiError(err, { fallbackMessage: "Không thể truy vấn bảng MySQL để thống kê." }));
    } finally {
      setLoadingProfile(false);
    }
  }, [sourceType, selectedWorkbookId, selectedMySqlId, selectedMySqlTable]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRawDatasetProfile();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRawDatasetProfile]);

  // Step toggle & param handlers
  const toggleStep = (stepId: string) => {
    setSteps((prev) =>
      prev.map((step) => (step.id === stepId ? { ...step, enabled: !step.enabled } : step)),
    );
  };

  const updateStepParam = <K extends keyof PipelineStepConfig["params"]>(
    stepId: string,
    key: K,
    value: PipelineStepConfig["params"][K],
  ) => {
    setSteps((prev) =>
      prev.map((step) =>
        step.id === stepId ? { ...step, params: { ...step.params, [key]: value } } : step,
      ),
    );
  };

  // MySQL Test & Save handlers
  const handleTestMySql = async () => {
    setMysqlModalError(null);
    setMysqlTestResult(null);
    if (!mysqlForm.host.trim() || !mysqlForm.databaseName.trim() || !mysqlForm.username.trim()) {
      setMysqlModalError("Vui lòng nhập đầy đủ Host, Database và Username để kiểm tra kết nối.");
      return;
    }
    setTestingMySql(true);
    try {
      const res = await pipelineService.testMySqlConnection({
        host: mysqlForm.host.trim(),
        port: Number(mysqlForm.port) || 3306,
        databaseName: mysqlForm.databaseName.trim(),
        username: mysqlForm.username.trim(),
        password: mysqlForm.password,
      });
      setMysqlTestResult(res);
      if (res.connected) {
        pushToast(`Kết nối MySQL thành công (${res.tables.length} bảng).`);
      } else {
        setMysqlModalError(res.message || "Không thể kết nối đến máy chủ MySQL.");
      }
    } catch (err) {
      setMysqlModalError(applyApiError(err, { fallbackMessage: "Kiểm tra kết nối MySQL thất bại." }));
    } finally {
      setTestingMySql(false);
    }
  };

  const handleSaveMySql = async () => {
    setMysqlModalError(null);
    if (
      !mysqlForm.name.trim() ||
      !mysqlForm.host.trim() ||
      !mysqlForm.databaseName.trim() ||
      !mysqlForm.username.trim()
    ) {
      setMysqlModalError("Vui lòng điền đủ Tên kết nối, Host, Database và Username.");
      return;
    }
    setSavingMySql(true);
    try {
      const created = await pipelineService.createMySqlConnection({
        name: mysqlForm.name.trim(),
        host: mysqlForm.host.trim(),
        port: Number(mysqlForm.port) || 3306,
        databaseName: mysqlForm.databaseName.trim(),
        username: mysqlForm.username.trim(),
        password: mysqlForm.password,
        testBeforeSave: false,
      });
      setMysqlConnections((prev) => [created, ...prev]);
      setSourceType("MYSQL");
      setSelectedMySqlId(created.id);
      setMysqlModalOpen(false);
      setMysqlTestResult(null);
      setMysqlForm({
        name: "",
        host: "127.0.0.1",
        port: "3306",
        databaseName: "",
        username: "root",
        password: "",
      });
      pushToast(`Đã lưu kết nối MySQL "${created.name}".`);
    } catch (err) {
      setMysqlModalError(applyApiError(err, { fallbackMessage: "Không thể lưu kết nối MySQL." }));
    } finally {
      setSavingMySql(false);
    }
  };

  // Layer 4: Jump to SQL Query Workspace on current dataset
  const handleOpenSqlWorkspace = () => {
    const params = new URLSearchParams();
    params.set("sourceType", sourceType);
    if (activeSourceId) params.set("sourceId", activeSourceId);
    if (sourceType === "MYSQL" && selectedMySqlTable) {
      params.set("tableName", selectedMySqlTable);
    }
    nav(`/sql-workspace?${params.toString()}`);
  };

  // Layer 5: Run Pipeline & persist clean dataset (backend-first with local fallback)
  const handleRunPipeline = async () => {
    if (rawRows.length === 0) {
      pushToast("Chưa có dữ liệu thô để chạy Pipeline.", "error");
      return;
    }
    setRunningPipeline(true);
    const cleanName = (outputDatasetName.trim() || `${activeSourceLabel} (Clean)`).slice(0, 200);
    const isUuidSource =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activeSourceId);

    try {
      if (isUuidSource && typeof pipelineService.createPipeline === "function") {
        setSavingCleanOutput(true);
        try {
          const createdPipe = await pipelineService.createPipeline({
            name: `Pipeline · ${activeSourceLabel}`.slice(0, 200),
            description: `Làm sạch tự động 5 tầng từ ${activeSourceLabel}`,
            sourceType,
            sourceId: activeSourceId,
            tableName: sourceType === "MYSQL" ? selectedMySqlTable || undefined : undefined,
            steps,
          });
          if (createdPipe?.id && !createdPipe.id.startsWith("local-pipe-")) {
            const remoteRun = await pipelineService.runPipelineRemote(createdPipe.id, {
              sourceType,
              sourceId: activeSourceId,
              tableName: sourceType === "MYSQL" ? selectedMySqlTable || undefined : undefined,
              outputDatasetName: cleanName,
              steps,
            });
            if (remoteRun && remoteRun.status === "SUCCESS") {
              setRunResult(remoteRun);
              if (remoteRun.cleanWorkbookId) {
                setSavedCleanWorkbookId(remoteRun.cleanWorkbookId);
              }
              void useNotificationStore.getState().load();
              pushToast(
                `Chạy Pipeline hoàn tất: ${remoteRun.rawRowCount} → ${remoteRun.cleanRowCount} dòng sạch (đã lưu DB & Workbook).`,
              );
              return;
            }
          }
        } catch {
          // Fall back cleanly to local execution + /v1/sql/save-as-dataset
        } finally {
          setSavingCleanOutput(false);
        }
      }

      const localResult = executePipelineLocally(
        `pipe-${activeSourceId || "local"}`,
        activeSourceLabel,
        rawRows,
        steps,
        rawColumns,
      );
      setRunResult(localResult);

      // Persist clean output as a real Workbook via /v1/sql/save-as-dataset
      setSavingCleanOutput(true);
      try {
        const savedWorkbook = await sqlWorkspaceService.saveAsDataset({
          name: cleanName,
          description: `Dữ liệu sạch từ Data Pipeline (${localResult.rawRowCount} → ${localResult.cleanRowCount} dòng)`,
          columns: localResult.columns.map((c) => c.name),
          rows: localResult.cleanRows,
          overwrite: true,
        });
        setSavedCleanWorkbookId(savedWorkbook.id);
        setRunResult((prev) =>
          prev
            ? {
                ...prev,
                cleanWorkbookId: savedWorkbook.id,
                cleanWorkbookName: savedWorkbook.name,
              }
            : prev,
        );
        pushToast(
          `Chạy Pipeline hoàn tất: ${localResult.rawRowCount} → ${localResult.cleanRowCount} dòng sạch (đã lưu Workbook).`,
        );
      } catch {
        // Still keep local clean preview even if backend save-as-dataset fails
        const fallbackId = sourceType === "WORKBOOK" ? selectedWorkbookId : null;
        setSavedCleanWorkbookId(fallbackId);
        pushToast(
          `Chạy Pipeline hoàn tất: ${localResult.rawRowCount} → ${localResult.cleanRowCount} dòng sạch.`,
        );
      } finally {
        setSavingCleanOutput(false);
      }
    } finally {
      setRunningPipeline(false);
    }
  };

  const targetCleanWorkbookId =
    savedCleanWorkbookId || (sourceType === "WORKBOOK" ? selectedWorkbookId : "");
  const lineageWorkbookId = targetCleanWorkbookId || activeSourceId;

  // Fetch downstream AI Jobs & Dashboards for Data Lineage mini
  useEffect(() => {
    if (!lineageWorkbookId) {
      return;
    }
    let cancelled = false;
    (async () => {
      const [jobs, dashboards] = await Promise.all([
        aiStudioService.listJobs().catch(() => [] as AiTrainingJobDto[]),
        targetCleanWorkbookId
          ? vizService.getDashboards(targetCleanWorkbookId).catch(() => [] as DashboardDto[])
          : Promise.resolve([] as DashboardDto[]),
      ]);
      if (cancelled) return;
      const matchedJobs = jobs.filter(
        (j) =>
          j.datasetId === targetCleanWorkbookId ||
          j.datasetId === activeSourceId ||
          (j.outputWorkbookId && j.outputWorkbookId === targetCleanWorkbookId),
      );
      setRelatedAiJobs(matchedJobs);
      setRelatedDashboards(dashboards);
    })();
    return () => {
      cancelled = true;
    };
  }, [lineageWorkbookId, targetCleanWorkbookId, activeSourceId]);

  const displayedAiJobs = lineageWorkbookId ? relatedAiJobs : [];
  const displayedDashboards = lineageWorkbookId ? relatedDashboards : [];

  const enabledStepsCount = steps.filter((s) => s.enabled).length;

  return (
    <div data-testid="data-pipeline-page" className="mx-auto max-w-5xl pb-10">
      <PageHeader
        eyebrow="Data & AI · Quy trình 5 tầng"
        title="Data Pipeline — Xử lý & Làm sạch dữ liệu"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMysqlModalOpen(true)}
              data-testid="btn-open-mysql-modal-top"
            >
              <Plus className="size-4" />
              Kết nối MySQL
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={runningPipeline}
              disabled={!rawProfile || rawRows.length === 0}
              onClick={handleRunPipeline}
            >
              <Play className="size-4" />
              Chạy Pipeline
            </Button>
          </div>
        }
      />

      {/* TẦNG 1: NGUỒN DỮ LIỆU THÔ */}
      <section data-testid="pipeline-layer-1">
      <Card className="border-l-4 border-l-primary">
        <LayerHeader
          layerNumber={1}
          title="Tầng 1 — Nguồn dữ liệu thô"
          subtitle="Chọn Workbook có sẵn trong DAVS hoặc kết nối trực tiếp cơ sở dữ liệu MySQL."
          badge={sourceType === "WORKBOOK" ? "Workbook" : "MySQL Live"}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border bg-muted p-1">
            <button
              type="button"
              data-testid="source-tab-workbook"
              onClick={() => setSourceType("WORKBOOK")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                sourceType === "WORKBOOK"
                  ? "bg-white text-ink shadow-xs"
                  : "text-muted-foreground hover:text-ink",
              )}
            >
              <FileSpreadsheet className="size-3.5" />
              Workbook có sẵn
            </button>
            <button
              type="button"
              data-testid="source-tab-mysql"
              onClick={() => setSourceType("MYSQL")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                sourceType === "MYSQL"
                  ? "bg-white text-ink shadow-xs"
                  : "text-muted-foreground hover:text-ink",
              )}
            >
              <Database className="size-3.5" />
              MySQL ({mysqlConnections.length})
            </button>
          </div>

          <Button
            type="button"
            variant="secondary"
            data-testid="btn-open-mysql-modal"
            onClick={() => {
              setMysqlModalError(null);
              setMysqlTestResult(null);
              setMysqlModalOpen(true);
            }}
          >
            <Plus className="size-4" />
            + Kết nối MySQL
          </Button>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {sourceType === "WORKBOOK" ? (
            <div className="md:col-span-2">
              <Label htmlFor="pipeline-workbook-select">Chọn Workbook đầu vào</Label>
              <div className="flex gap-2">
                <Select
                  id="pipeline-workbook-select"
                  data-testid="pipeline-workbook-select"
                  className="flex-1"
                  value={selectedWorkbookId}
                  disabled={loadingSources}
                  onChange={(e) => setSelectedWorkbookId(e.target.value)}
                >
                  {workbooks.length === 0 && (
                    <option value="">Chưa có Workbook nào — hãy tải lên trước</option>
                  )}
                  {workbooks.map((wb) => (
                    <option key={wb.id} value={wb.id}>
                      {wb.name} ({wb.project})
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void loadRawDatasetProfile()}
                  disabled={loadingProfile || !selectedWorkbookId}
                  title="Tải lại thống kê dữ liệu thô"
                >
                  <RefreshCw className={cn("size-4", loadingProfile && "animate-spin")} />
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <Label htmlFor="pipeline-mysql-select">Chọn kết nối MySQL</Label>
                <Select
                  id="pipeline-mysql-select"
                  data-testid="pipeline-mysql-select"
                  className="w-full"
                  value={selectedMySqlId}
                  onChange={(e) => setSelectedMySqlId(e.target.value)}
                >
                  {mysqlConnections.length === 0 && (
                    <option value="">Chưa có kết nối MySQL — bấm "+ Kết nối MySQL"</option>
                  )}
                  {mysqlConnections.map((conn) => (
                    <option key={conn.id} value={conn.id}>
                      {conn.name} ({conn.host}:{conn.port}/{conn.databaseName})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="pipeline-mysql-table-select">Chọn bảng dữ liệu</Label>
                <Select
                  id="pipeline-mysql-table-select"
                  data-testid="pipeline-mysql-table-select"
                  className="w-full"
                  value={selectedMySqlTable}
                  disabled={mysqlTables.length === 0}
                  onChange={(e) => setSelectedMySqlTable(e.target.value)}
                >
                  {mysqlTables.length === 0 && <option value="">Không có bảng khả dụng</option>}
                  {mysqlTables.map((t) => (
                    <option key={t.tableName} value={t.tableName}>
                      {t.tableName} ({t.rowCount} dòng)
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}
        </div>
      </Card>
      </section>

      <LayerConnector />

      {/* TẦNG 2: THỐNG KÊ DỮ LIỆU THÔ */}
      <section data-testid="pipeline-layer-2">
      <Card>
        <LayerHeader
          layerNumber={2}
          title="Tầng 2 — Thống kê dữ liệu thô"
          subtitle="Đánh giá nhanh chất lượng dữ liệu trước khi làm sạch: kích thước, ô Null, dòng trùng và ngoại lai."
          badge={rawProfile ? `${rawProfile.sourceName}` : undefined}
        />

        {loadingProfile ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin text-primary" />
            <span>Đang phân tích dữ liệu thô...</span>
          </div>
        ) : profileError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary-tint/50 p-3 text-sm text-primary"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        ) : rawProfile ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div
                data-testid="stat-raw-rows"
                className="rounded-xl border bg-muted/30 p-4"
              >
                <div className="text-xs font-medium text-muted-foreground">Số dòng thô</div>
                <div className="mt-1 text-2xl font-bold text-ink">
                  {rawProfile.rawRowCount.toLocaleString("vi-VN")}
                </div>
              </div>
              <div
                data-testid="stat-raw-cols"
                className="rounded-xl border bg-muted/30 p-4"
              >
                <div className="text-xs font-medium text-muted-foreground">Số cột</div>
                <div className="mt-1 text-2xl font-bold text-ink">
                  {rawProfile.columnCount.toLocaleString("vi-VN")}
                </div>
              </div>
              <div
                data-testid="stat-raw-nulls"
                className={cn(
                  "rounded-xl border p-4",
                  rawProfile.nullCellCount > 0 ? "border-amber-200 bg-amber-50/60" : "bg-muted/30",
                )}
              >
                <div className="text-xs font-medium text-muted-foreground">Số ô Null</div>
                <div
                  className={cn(
                    "mt-1 text-2xl font-bold",
                    rawProfile.nullCellCount > 0 ? "text-amber-700" : "text-ink",
                  )}
                >
                  {rawProfile.nullCellCount.toLocaleString("vi-VN")}
                </div>
              </div>
              <div
                data-testid="stat-raw-duplicates"
                className={cn(
                  "rounded-xl border p-4",
                  rawProfile.duplicateRowCount > 0
                    ? "border-rose-200 bg-rose-50/60"
                    : "bg-muted/30",
                )}
              >
                <div className="text-xs font-medium text-muted-foreground">Số dòng trùng</div>
                <div
                  className={cn(
                    "mt-1 text-2xl font-bold",
                    rawProfile.duplicateRowCount > 0 ? "text-rose-700" : "text-ink",
                  )}
                >
                  {rawProfile.duplicateRowCount.toLocaleString("vi-VN")}
                </div>
              </div>
            </div>

            {rawProfile.columnStats.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {rawProfile.columnStats.slice(0, 12).map((col) => (
                  <span
                    key={col.name}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-xs"
                  >
                    <span className="font-semibold text-ink">{col.name}</span>
                    <span className="text-[11px] text-muted-foreground">{col.dataType}</span>
                    {col.nullCount > 0 && (
                      <span className="rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800">
                        {col.nullCount} null
                      </span>
                    )}
                  </span>
                ))}
                {rawProfile.estimatedOutlierCount > 0 && (
                  <Badge variant="danger">
                    ~{rawProfile.estimatedOutlierCount} ngoại lai IQR
                  </Badge>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-lg border border-dashed bg-muted/30 p-4 text-center text-sm text-muted-foreground">
            Chọn nguồn dữ liệu ở Tầng 1 để xem thống kê dữ liệu thô.
          </div>
        )}
      </Card>
      </section>

      <LayerConnector />

      {/* TẦNG 3: XỬ LÝ & LỌC NHIỄU */}
      <section id="pipeline-layer-3" data-testid="pipeline-layer-3">
      <Card>
        <LayerHeader
          layerNumber={3}
          title="Tầng 3 — Xử lý & Lọc nhiễu"
          subtitle="Bật/tắt từng bước làm sạch và tinh chỉnh tham số trước khi thực thi Pipeline."
          badge={`${enabledStepsCount}/${steps.length} bước đang bật`}
        />

        <div className="grid gap-3 md:grid-cols-2">
          {steps.map((step) => (
            <div
              key={step.id}
              data-testid={`pipeline-step-card-${step.type}`}
              className={cn(
                "rounded-xl border p-4 transition-colors",
                step.enabled ? "border-primary/40 bg-primary-tint/15" : "bg-muted/20 opacity-75",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {step.type === "FILTER_OUTLIERS_IQR" ? (
                      <Filter className="size-4 text-primary" />
                    ) : step.type === "NORMALIZE_DATA" ? (
                      <Sparkles className="size-4 text-primary" />
                    ) : (
                      <Sliders className="size-4 text-primary" />
                    )}
                    <span className="text-sm font-semibold text-ink">{step.label}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{step.description}</p>
                </div>

                {/* Accessible Toggle Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={step.enabled}
                  aria-label={`Bật/tắt ${step.label}`}
                  data-testid={`toggle-step-${step.type}`}
                  onClick={() => toggleStep(step.id)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
                    step.enabled ? "bg-primary" : "bg-border",
                  )}
                >
                  <span
                    className={cn(
                      "inline-block size-4 rounded-full bg-white shadow-xs transition-transform",
                      step.enabled ? "translate-x-6" : "translate-x-1",
                    )}
                  />
                </button>
              </div>

              {step.enabled && step.type === "HANDLE_NULLS" && (
                <div className="mt-3 border-t pt-3">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Chiến lược xử lý ô Null
                  </label>
                  <Select
                    data-testid="select-null-strategy"
                    className="h-9 w-full text-xs"
                    value={step.params.nullStrategy ?? "FILL_MEAN"}
                    onChange={(e) =>
                      updateStepParam(
                        step.id,
                        "nullStrategy",
                        e.target.value as NullHandlingStrategy,
                      )
                    }
                  >
                    <option value="FILL_MEAN">Điền trung bình cột (Mean) cho cột số</option>
                    <option value="DROP">Xóa toàn bộ dòng có chứa ô Null</option>
                    <option value="FILL_ZERO">Điền giá trị 0</option>
                    <option value="FILL_EMPTY">Điền chuỗi mặc định ("Không xác định")</option>
                  </Select>
                </div>
              )}

              {step.enabled && step.type === "FILTER_OUTLIERS_IQR" && (
                <div className="mt-3 border-t pt-3">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Hệ số ngưỡng IQR (k)
                  </label>
                  <Select
                    data-testid="select-iqr-multiplier"
                    className="h-9 w-full text-xs"
                    value={String(step.params.iqrMultiplier ?? 1.5)}
                    onChange={(e) =>
                      updateStepParam(step.id, "iqrMultiplier", Number(e.target.value))
                    }
                  >
                    <option value="1.5">1.5× IQR (Chuẩn thống kê)</option>
                    <option value="2">2.0× IQR (Nới lỏng vừa)</option>
                    <option value="3">3.0× IQR (Chỉ lọc ngoại lai cực đoan)</option>
                  </Select>
                </div>
              )}

              {step.enabled && step.type === "NORMALIZE_DATA" && (
                <div className="mt-3 space-y-2 border-t pt-3">
                  <Checkbox
                    id="pipeline-trim-ws"
                    checked={step.params.trimWhitespace ?? true}
                    onChange={(e) =>
                      updateStepParam(step.id, "trimWhitespace", e.target.checked)
                    }
                    label="Cắt khoảng trắng thừa đầu/cuối chuỗi"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-muted-foreground">
                        Kiểu chữ chuỗi
                      </label>
                      <Select
                        className="h-8 w-full text-xs"
                        value={step.params.standardizeCase ?? "NONE"}
                        onChange={(e) =>
                          updateStepParam(
                            step.id,
                            "standardizeCase",
                            e.target.value as "NONE" | "LOWER" | "UPPER" | "TITLE",
                          )
                        }
                      >
                        <option value="NONE">Giữ nguyên</option>
                        <option value="TITLE">Viết Hoa Đầu Từ</option>
                        <option value="UPPER">CHỮ HOA</option>
                        <option value="LOWER">chữ thường</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-muted-foreground">
                        Làm tròn số thập phân
                      </label>
                      <Select
                        className="h-8 w-full text-xs"
                        value={String(step.params.roundDecimals ?? 2)}
                        onChange={(e) =>
                          updateStepParam(step.id, "roundDecimals", Number(e.target.value))
                        }
                      >
                        <option value="0">0 chữ số (Số nguyên)</option>
                        <option value="2">2 chữ số thập phân</option>
                        <option value="4">4 chữ số thập phân</option>
                      </Select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
      </section>

      <LayerConnector />

      {/* TẦNG 4: CHỈNH SỬA BẰNG SQL */}
      <section data-testid="pipeline-layer-4">
      <Card>
        <LayerHeader
          layerNumber={4}
          title="Tầng 4 — Chỉnh sửa nâng cao bằng SQL"
          subtitle="Mở nhanh SQL Query Workspace để viết SELECT, GROUP BY, UPDATE hoặc DELETE trực tiếp trên dữ liệu đang xử lý."
          badge="SQL Engine"
        />

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-white p-2.5 text-primary shadow-xs">
              <Terminal className="size-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-ink">
                Nguồn đang xử lý: {activeSourceLabel}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Mở cửa sổ SQL Query Workspace chia đôi Trên/Dưới để lọc, tổng hợp hoặc sửa dữ liệu theo điều kiện tùy chỉnh.
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            data-testid="btn-open-sql-workspace"
            disabled={!activeSourceId}
            onClick={handleOpenSqlWorkspace}
          >
            <Terminal className="size-4" />
            Mở SQL Query Workspace
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </Card>
      </section>

      <LayerConnector />

      {/* TẦNG 5: DỮ LIỆU SẠCH ĐẦU RA */}
      <section id="pipeline-layer-5" data-testid="pipeline-layer-5">
      <Card className="border-l-4 border-l-emerald-600">
        <LayerHeader
          layerNumber={5}
          title="Tầng 5 — Dữ liệu sạch đầu ra"
          subtitle="Chạy toàn bộ đường ống, đối chiếu số dòng qua từng tầng và đẩy dữ liệu sạch sang AI Studio hoặc Studio biểu đồ."
          badge={
            runResult
              ? `${runResult.rawRowCount} → ${runResult.cleanRowCount} dòng sạch`
              : "Chờ thực thi"
          }
        />

        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[240px] flex-1">
            <Label htmlFor="pipeline-output-name">Tên dữ liệu sạch đầu ra</Label>
            <Input
              id="pipeline-output-name"
              data-testid="pipeline-output-name"
              value={outputDatasetName}
              onChange={(e) => setOutputDatasetName(e.target.value)}
              placeholder="VD: Doanh_Thu_Q4 (Clean)"
            />
          </div>
          <Button
            type="button"
            variant="primary"
            data-testid="btn-run-pipeline"
            loading={runningPipeline || savingCleanOutput}
            disabled={!rawProfile || rawRows.length === 0}
            onClick={handleRunPipeline}
          >
            <Workflow className="size-4" />
            Chạy Pipeline
          </Button>
        </div>

        {runResult ? (
          <div className="mt-6 space-y-6">
            {/* Bảng đối chiếu số dòng qua từng tầng */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">
                  Bảng đối chiếu số dòng qua từng tầng
                </h3>
                <Badge variant="success">
                  <CheckCircle2 className="size-3.5" />
                  Hoàn tất ({runResult.cleanRowCount.toLocaleString("vi-VN")} dòng sạch)
                </Badge>
              </div>
              <div className="overflow-x-auto rounded-xl border">
                <table
                  data-testid="pipeline-comparison-table"
                  className="w-full border-collapse text-left text-xs"
                >
                  <thead className="border-b bg-muted/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Tầng / Bước</th>
                      <th className="px-3 py-2.5 font-semibold">Trạng thái</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Dòng vào</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Dòng ra</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Đã loại bỏ</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Ô chuẩn hóa</th>
                      <th className="px-3 py-2.5 font-semibold">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y bg-white">
                    {runResult.stepMetrics.map((m) => (
                      <tr key={m.stepOrder} className="hover:bg-muted/20">
                        <td className="px-3 py-2.5 font-medium text-ink">{m.label}</td>
                        <td className="px-3 py-2.5">
                          {m.enabled ? (
                            <Badge variant="success">Bật</Badge>
                          ) : (
                            <Badge variant="muted">Tắt</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {m.inputRows.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-ink">
                          {m.outputRows.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-600">
                          {m.removedRows > 0 ? `-${m.removedRows.toLocaleString("vi-VN")}` : "0"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-blue-700">
                          {m.modifiedCells.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{m.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bảng xem trước dữ liệu sạch */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">
                  Xem trước dữ liệu sạch ({Math.min(20, runResult.previewRows.length)} /{" "}
                  {runResult.cleanRowCount.toLocaleString("vi-VN")} dòng)
                </h3>
                {runResult.cleanWorkbookName && (
                  <span className="text-xs text-muted-foreground">
                    Workbook sạch: <b className="text-ink">{runResult.cleanWorkbookName}</b>
                  </span>
                )}
              </div>
              <div className="max-h-72 overflow-auto rounded-xl border">
                <table
                  data-testid="pipeline-clean-preview-table"
                  className="w-full border-collapse text-left text-xs"
                >
                  <thead className="sticky top-0 border-b bg-muted text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      {runResult.columns.map((col) => (
                        <th key={col.name} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y bg-white">
                    {runResult.previewRows.slice(0, 20).map((row, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="px-3 py-2 font-mono text-muted-foreground">{idx + 1}</td>
                        {runResult.columns.map((col) => {
                          const val = row[col.name];
                          return (
                            <td key={col.name} className="max-w-[220px] truncate px-3 py-2">
                              {val === null || val === undefined ? (
                                <span className="italic text-muted-foreground">NULL</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2 nút điều hướng sang AI Studio & Vẽ biểu đồ Studio */}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              <Button
                type="button"
                variant="secondary"
                data-testid="btn-send-to-ai-studio"
                onClick={() =>
                  nav(
                    targetCleanWorkbookId
                      ? `/ai-studio?datasetId=${encodeURIComponent(targetCleanWorkbookId)}`
                      : "/ai-studio",
                  )
                }
              >
                <BrainCircuit className="size-4 text-primary" />
                Đưa vào AI Studio →
              </Button>
              <Button
                type="button"
                variant="primary"
                data-testid="btn-send-to-chart-studio"
                onClick={() =>
                  nav(
                    targetCleanWorkbookId
                      ? `/sheets/new/edit?workbookId=${encodeURIComponent(targetCleanWorkbookId)}`
                      : "/sheets/new/edit",
                  )
                }
              >
                <BarChart3 className="size-4" />
                Vẽ biểu đồ Studio →
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed bg-muted/20 p-5 text-center text-sm text-muted-foreground">
            Bấm <b>"Chạy Pipeline"</b> để thực thi các tầng xử lý và tạo dữ liệu sạch đầu ra.
          </div>
        )}
      </Card>
      </section>

      {/* DATA LINEAGE MINI: Nguồn → Pipeline → Dữ liệu sạch → AI Jobs / Dashboards */}
      <section
        id="pipeline-lineage"
        data-testid="pipeline-lineage-section"
        aria-label="Data Lineage mini"
        className="mt-6"
      >
        <Card className="border-t-4 border-t-ink">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-ink text-white">
                <GitBranch className="size-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">Data Lineage mini</h2>
                <p className="text-xs text-muted-foreground">
                  Dòng chảy dữ liệu đầu cuối — bấm vào từng khối để nhảy thẳng tới tài nguyên tương ứng.
                </p>
              </div>
            </div>
            <Badge variant="muted">Nguồn → Pipeline → Dữ liệu sạch → AI / Dashboard</Badge>
          </div>

          <div className="grid items-stretch gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1.2fr]">
            {/* Node 1: Nguồn */}
            <button
              type="button"
              data-testid="lineage-node-source"
              onClick={() => {
                if (activeSourceId) {
                  handleOpenSqlWorkspace();
                } else {
                  nav("/data-sources");
                }
              }}
              className="group flex flex-col justify-between rounded-xl border bg-muted/20 p-3.5 text-left transition-all hover:border-primary hover:bg-primary-tint/20"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                    {sourceType === "MYSQL" ? (
                      <Database className="size-3.5" />
                    ) : (
                      <FileSpreadsheet className="size-3.5" />
                    )}
                    Nguồn
                  </span>
                  <ExternalLink className="size-3.5 text-muted-foreground transition-colors group-hover:text-primary" />
                </div>
                <div className="mt-1.5 truncate text-sm font-semibold text-ink">
                  {activeSourceLabel}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {rawProfile
                    ? `${rawProfile.rawRowCount.toLocaleString("vi-VN")} dòng · ${rawProfile.columnCount} cột`
                    : "Chọn nguồn dữ liệu thô"}
                </div>
              </div>
              <div className="mt-3 text-[11px] font-medium text-primary">
                {activeSourceId ? "Mở dữ liệu nguồn (SQL) →" : "Quản lý nguồn dữ liệu →"}
              </div>
            </button>

            <div className="hidden items-center justify-center text-muted-foreground lg:flex" aria-hidden="true">
              <ArrowRight className="size-4" />
            </div>

            {/* Node 2: Pipeline */}
            <button
              type="button"
              data-testid="lineage-node-pipeline"
              onClick={() => {
                const el = document.getElementById("pipeline-layer-3");
                if (el && typeof el.scrollIntoView === "function") {
                  el.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
              className="group flex flex-col justify-between rounded-xl border bg-muted/20 p-3.5 text-left transition-all hover:border-primary hover:bg-primary-tint/20"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    <Workflow className="size-3.5" />
                    Pipeline
                  </span>
                  <Badge variant={runResult ? "success" : "info"}>
                    {runResult ? "Đã chạy" : "Sẵn sàng"}
                  </Badge>
                </div>
                <div className="mt-1.5 truncate text-sm font-semibold text-ink">
                  Làm sạch 5 tầng
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {enabledStepsCount}/{steps.length} bước lọc nhiễu đang bật
                </div>
              </div>
              <div className="mt-3 text-[11px] font-medium text-blue-700">
                Xem cấu hình bước xử lý →
              </div>
            </button>

            <div className="hidden items-center justify-center text-muted-foreground lg:flex" aria-hidden="true">
              <ArrowRight className="size-4" />
            </div>

            {/* Node 3: Dữ liệu sạch */}
            <button
              type="button"
              data-testid="lineage-node-clean"
              onClick={() => {
                if (targetCleanWorkbookId) {
                  nav(`/sheets/new/edit?workbookId=${encodeURIComponent(targetCleanWorkbookId)}`);
                } else {
                  const el = document.getElementById("pipeline-layer-5");
                  if (el && typeof el.scrollIntoView === "function") {
                    el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }
              }}
              className="group flex flex-col justify-between rounded-xl border bg-emerald-50/40 p-3.5 text-left transition-all hover:border-emerald-600 hover:bg-emerald-50"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    <Sparkles className="size-3.5" />
                    Dữ liệu sạch
                  </span>
                  <ExternalLink className="size-3.5 text-muted-foreground transition-colors group-hover:text-emerald-700" />
                </div>
                <div className="mt-1.5 truncate text-sm font-semibold text-ink">
                  {runResult?.cleanWorkbookName || outputDatasetName || "Chưa xuất dữ liệu sạch"}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {runResult
                    ? `${runResult.cleanRowCount.toLocaleString("vi-VN")} dòng sạch`
                    : "Chạy Pipeline ở Tầng 5 để tạo"}
                </div>
              </div>
              <div className="mt-3 text-[11px] font-medium text-emerald-700">
                {targetCleanWorkbookId ? "Mở trong Sheet Studio →" : "Đi tới Tầng 5 →"}
              </div>
            </button>

            <div className="hidden items-center justify-center text-muted-foreground lg:flex" aria-hidden="true">
              <ArrowRight className="size-4" />
            </div>

            {/* Node 4: AI Jobs / Dashboards */}
            <div
              data-testid="lineage-node-downstream"
              className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-2.5"
            >
              <button
                type="button"
                data-testid="lineage-node-ai-jobs"
                onClick={() => {
                  const params = new URLSearchParams();
                  const dsId = targetCleanWorkbookId || activeSourceId;
                  if (dsId) params.set("datasetId", dsId);
                  if (displayedAiJobs[0]?.id) params.set("jobId", displayedAiJobs[0].id);
                  const query = params.toString();
                  nav(query ? `/ai-studio?${query}` : "/ai-studio");
                }}
                className="group flex flex-1 items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary-tint/20"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <BrainCircuit className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">
                      AI Jobs ({displayedAiJobs.length})
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {displayedAiJobs[0]?.name || "Huấn luyện mô hình AI Studio"}
                  </div>
                </div>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
              </button>

              <button
                type="button"
                data-testid="lineage-node-dashboards"
                onClick={() => {
                  if (displayedDashboards[0]?.id) {
                    nav(`/dashboards/${encodeURIComponent(displayedDashboards[0].id)}`);
                  } else if (targetCleanWorkbookId) {
                    nav(`/sheets/new/edit?workbookId=${encodeURIComponent(targetCleanWorkbookId)}`);
                  } else {
                    nav("/projects");
                  }
                }}
                className="group flex flex-1 items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary-tint/20"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <LayoutDashboard className="size-3.5 shrink-0 text-blue-700" />
                    <span className="truncate">
                      Dashboards ({displayedDashboards.length})
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {displayedDashboards[0]?.name || "Mở Studio / Dashboard"}
                  </div>
                </div>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-blue-700" />
              </button>
            </div>
          </div>
        </Card>
      </section>

      {/* Modal "+ Kết nối MySQL" */}
      <Dialog
        open={mysqlModalOpen}
        onOpenChange={setMysqlModalOpen}
        title="Kết nối cơ sở dữ liệu MySQL"
        description="Nhập thông tin máy chủ MySQL, kiểm tra kết nối (Test Connection) và lưu để dùng trong Data Pipeline & SQL Workspace."
        className="max-w-lg"
      >
        <div className="space-y-4">
          <FormField id="mysql-name" label="Tên kết nối" required>
            <Input
              id="mysql-name"
              data-testid="mysql-input-name"
              placeholder="VD: MySQL Bán hàng Production"
              value={mysqlForm.name}
              onChange={(e) => setMysqlForm((p) => ({ ...p, name: e.target.value }))}
            />
          </FormField>

          <div className="grid grid-cols-3 gap-3">
            <FormField id="mysql-host" label="Host" required className="col-span-2">
              <Input
                id="mysql-host"
                data-testid="mysql-input-host"
                placeholder="127.0.0.1"
                value={mysqlForm.host}
                onChange={(e) => setMysqlForm((p) => ({ ...p, host: e.target.value }))}
              />
            </FormField>
            <FormField id="mysql-port" label="Port" required>
              <Input
                id="mysql-port"
                data-testid="mysql-input-port"
                type="number"
                placeholder="3306"
                value={mysqlForm.port}
                onChange={(e) => setMysqlForm((p) => ({ ...p, port: e.target.value }))}
              />
            </FormField>
          </div>

          <FormField id="mysql-db" label="Database" required>
            <Input
              id="mysql-db"
              data-testid="mysql-input-database"
              placeholder="VD: davs_sales"
              value={mysqlForm.databaseName}
              onChange={(e) => setMysqlForm((p) => ({ ...p, databaseName: e.target.value }))}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField id="mysql-user" label="Username" required>
              <Input
                id="mysql-user"
                data-testid="mysql-input-username"
                placeholder="root"
                value={mysqlForm.username}
                onChange={(e) => setMysqlForm((p) => ({ ...p, username: e.target.value }))}
              />
            </FormField>
            <FormField id="mysql-pass" label="Password">
              <Input
                id="mysql-pass"
                data-testid="mysql-input-password"
                type="password"
                placeholder="••••••••"
                value={mysqlForm.password}
                onChange={(e) => setMysqlForm((p) => ({ ...p, password: e.target.value }))}
              />
            </FormField>
          </div>

          {mysqlTestResult && mysqlTestResult.connected && (
            <div
              data-testid="mysql-test-success"
              className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="size-4" />
                <span>
                  Kết nối thành công! {mysqlTestResult.version ? `MySQL ${mysqlTestResult.version}` : ""}
                </span>
              </div>
              <div className="mt-1">
                Phát hiện {mysqlTestResult.tables.length} bảng:{" "}
                {mysqlTestResult.tables.slice(0, 6).join(", ") || "(chưa có bảng)"}
              </div>
            </div>
          )}

          {mysqlModalError && (
            <div
              role="alert"
              data-testid="mysql-test-error"
              className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary-tint/50 p-3 text-xs text-primary"
            >
              <XCircle className="mt-0.5 size-4 shrink-0" />
              <span>{mysqlModalError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <Button
              type="button"
              variant="secondary"
              data-testid="btn-test-mysql"
              loading={testingMySql}
              onClick={handleTestMySql}
            >
              <Database className="size-4" />
              Test Connection
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => setMysqlModalOpen(false)}>
                Hủy
              </Button>
              <Button
                type="button"
                variant="primary"
                data-testid="btn-save-mysql"
                loading={savingMySql}
                onClick={handleSaveMySql}
              >
                Lưu kết nối
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
