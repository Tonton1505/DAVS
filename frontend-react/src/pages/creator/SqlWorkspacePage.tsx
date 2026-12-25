import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  Database,
  FileSpreadsheet,
  History,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RefreshCw,
  Save,
  Table2,
  Terminal,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import type { DashboardItem } from "../../common/constants/types";
import {
  Badge,
  Button,
  Dialog,
  FormField,
  IconButton,
  Input,
  Label,
  PageHeader,
  Select,
  cn,
} from "../../components/ui";
import { applyApiError } from "../../lib/api/error";
import {
  pipelineService,
  type MySqlConnectionDto,
} from "../../services/pipeline.service";
import {
  SQL_QUICK_TEMPLATES,
  sqlWorkspaceService,
  type SqlColumnSchemaDto,
  type SqlExecuteResponse,
  type SqlQueryHistoryDto,
  type SqlSourceType,
  type SqlTableSchemaDto,
} from "../../services/sql-workspace.service";
import { workbookService } from "../../services/workbook.service";
import { useUIStore } from "../../stores/ui.store";

type ResultTab = "grid" | "schema" | "history";

export default function SqlWorkspacePage() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const pushToast = useUIStore((s) => s.toast);

  const initialSourceType: SqlSourceType =
    searchParams.get("sourceType")?.toUpperCase() === "MYSQL" ? "MYSQL" : "WORKBOOK";
  const initialSourceId =
    searchParams.get("sourceId") || searchParams.get("workbookId") || "";
  const initialTableName = searchParams.get("tableName") || "";

  // Left collapsible sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sourceType, setSourceType] = useState<SqlSourceType>(initialSourceType);
  const [workbooks, setWorkbooks] = useState<DashboardItem[]>([]);
  const [mysqlConnections, setMysqlConnections] = useState<MySqlConnectionDto[]>([]);
  const [selectedWorkbookId, setSelectedWorkbookId] = useState<string>(
    initialSourceType === "WORKBOOK" ? initialSourceId : "",
  );
  const [selectedMySqlId, setSelectedMySqlId] = useState<string>(
    initialSourceType === "MYSQL" ? initialSourceId : "",
  );
  const [tables, setTables] = useState<SqlTableSchemaDto[]>([]);
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});
  const [activeTableName, setActiveTableName] = useState<string>(initialTableName);
  const [loadingSchema, setLoadingSchema] = useState(false);

  // Top pane: SQL Editor state
  const [sqlText, setSqlText] = useState<string>(
    initialTableName
      ? `SELECT * FROM ${initialTableName} LIMIT 50;`
      : "SELECT * FROM dataset LIMIT 50;",
  );
  const [executing, setExecuting] = useState(false);
  const [sqlError, setSqlError] = useState<string | null>(null);

  // Bottom pane: 3 tabs (Data Grid, Schema, History)
  const [activeTab, setActiveTab] = useState<ResultTab>("grid");
  const [result, setResult] = useState<SqlExecuteResponse | null>(null);
  const [history, setHistory] = useState<SqlQueryHistoryDto[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Save as clean dataset modal state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [datasetName, setDatasetName] = useState("");
  const [datasetDesc, setDatasetDesc] = useState("");
  const [savingDataset, setSavingDataset] = useState(false);
  const [lastSavedWorkbookId, setLastSavedWorkbookId] = useState<string | null>(null);

  const activeSourceId = sourceType === "WORKBOOK" ? selectedWorkbookId : selectedMySqlId;

  const activeTableSchema = useMemo<SqlTableSchemaDto | undefined>(() => {
    if (activeTableName) {
      const exact = tables.find((t) => t.tableName === activeTableName);
      if (exact) return exact;
    }
    return tables[0];
  }, [tables, activeTableName]);

  const activeTableColumns: SqlColumnSchemaDto[] = useMemo(
    () => activeTableSchema?.columns ?? result?.columns ?? [],
    [activeTableSchema, result],
  );

  // Load sources & history on mount
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const items = await sqlWorkspaceService.listHistory(30);
      setHistory(items);
    } catch {
      // Non-blocking if history endpoint is empty/unavailable
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [wbList, mysqlList, histList] = await Promise.all([
        workbookService.list().catch(() => [] as DashboardItem[]),
        pipelineService.listMySqlConnections().catch(() => [] as MySqlConnectionDto[]),
        sqlWorkspaceService.listHistory(30).catch(() => [] as SqlQueryHistoryDto[]),
      ]);
      if (cancelled) return;
      setWorkbooks(wbList);
      setMysqlConnections(mysqlList);
      setHistory(histList);
      setSelectedWorkbookId((prev) => prev || wbList[0]?.id || "");
      setSelectedMySqlId((prev) => prev || mysqlList[0]?.id || "");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load schema tree whenever source changes
  const loadSchema = useCallback(async () => {
    if (!activeSourceId) {
      setTables([]);
      return;
    }
    setLoadingSchema(true);
    setSqlError(null);
    try {
      const schemaList = await sqlWorkspaceService.getSchema(sourceType, activeSourceId);
      setTables(schemaList);
      const firstTable = schemaList[0]?.tableName || (sourceType === "WORKBOOK" ? "dataset" : "");
      setActiveTableName((prev) =>
        prev && schemaList.some((t) => t.tableName === prev) ? prev : firstTable,
      );
      if (firstTable) {
        setExpandedTables((prev) => ({ ...prev, [firstTable]: true }));
      }
      const referencesKnownTable = schemaList.some((t) =>
        new RegExp(`\\b${t.tableName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
          sqlText,
        ),
      );
      if (firstTable && !referencesKnownTable) {
        setSqlText(`SELECT * FROM ${firstTable} LIMIT 50;`);
      }
    } catch (err) {
      setTables([]);
      setSqlError(applyApiError(err, { fallbackMessage: "Không thể tải cấu trúc bảng (Schema)." }));
    } finally {
      setLoadingSchema(false);
    }
  }, [activeSourceId, sourceType]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSchema();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSchema]);

  // Execute SQL
  const handleRunSql = useCallback(async () => {
    if (!activeSourceId) {
      pushToast("Vui lòng chọn nguồn dữ liệu trước khi chạy SQL.", "error");
      return;
    }
    const trimmed = sqlText.trim();
    if (!trimmed) {
      setSqlError("Vui lòng nhập câu lệnh SQL trước khi thực thi.");
      return;
    }

    setExecuting(true);
    setSqlError(null);
    try {
      const res = await sqlWorkspaceService.executeSql({
        sourceType,
        sourceId: activeSourceId,
        tableName: activeTableSchema?.tableName || activeTableName || undefined,
        sql: trimmed,
      });
      setResult(res);
      setActiveTab("grid");
      if (res.updatedSchema && res.updatedSchema.length > 0) {
        setTables(res.updatedSchema);
      }
      pushToast(
        res.message ||
          `Thực thi ${res.statementType} thành công (${res.totalRows} dòng · ${res.executionMs}ms).`,
      );
      void loadHistory();
    } catch (err) {
      const msg = applyApiError(err, { fallbackMessage: "Lỗi thực thi câu lệnh SQL." });
      setSqlError(msg);
      void loadHistory();
    } finally {
      setExecuting(false);
    }
  }, [activeSourceId, sqlText, sourceType, activeTableSchema, activeTableName, pushToast, loadHistory]);

  // Click table in Schema Tree -> auto-insert SELECT * FROM <table> LIMIT 50;
  const handleSelectTable = (tableName: string) => {
    setActiveTableName(tableName);
    setExpandedTables((prev) => ({ ...prev, [tableName]: true }));
    setSqlText(`SELECT * FROM ${tableName} LIMIT 50;`);
  };

  const toggleExpandTable = (tableName: string) => {
    setExpandedTables((prev) => ({ ...prev, [tableName]: !prev[tableName] }));
  };

  const handleInsertColumn = (colName: string) => {
    setSqlText((prev) => (prev.endsWith(" ") || prev.endsWith("\n") ? `${prev}${colName}` : `${prev} ${colName}`));
  };

  const handleApplyTemplate = (templateId: "SELECT" | "GROUP_BY" | "UPDATE" | "DELETE") => {
    const tpl = SQL_QUICK_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const tableName = activeTableSchema?.tableName || activeTableName || "dataset";
    setSqlText(tpl.buildSql(tableName, activeTableColumns));
    setSqlError(null);
  };

  // Save as clean dataset
  const handleOpenSaveModal = () => {
    const defaultName =
      sourceType === "WORKBOOK"
        ? `${workbooks.find((w) => w.id === selectedWorkbookId)?.name || "Dataset"} (SQL Clean)`
        : `${activeTableName || "MySQL_Query"} (SQL Clean)`;
    setDatasetName(defaultName);
    setDatasetDesc(`Lưu từ SQL Query Workspace (${sourceType})`);
    setSaveModalOpen(true);
  };

  const handleSaveAsDataset = async () => {
    if (!datasetName.trim()) {
      pushToast("Vui lòng nhập tên dữ liệu sạch.", "error");
      return;
    }
    setSavingDataset(true);
    try {
      const hasResultRows = result && result.rows.length > 0 && result.columns.length > 0;
      const saved = await sqlWorkspaceService.saveAsDataset(
        hasResultRows
          ? {
              name: datasetName.trim(),
              description: datasetDesc.trim() || undefined,
              columns: result.columns.map((c) => c.name),
              rows: result.rows,
              overwrite: true,
            }
          : {
              name: datasetName.trim(),
              description: datasetDesc.trim() || undefined,
              sourceType,
              sourceId: activeSourceId,
              tableName: activeTableSchema?.tableName || activeTableName || undefined,
              sql: sqlText.trim(),
              overwrite: true,
            },
      );
      setLastSavedWorkbookId(saved.id);
      setSaveModalOpen(false);
      pushToast(`Đã lưu dữ liệu sạch "${saved.name}" thành công!`);
    } catch (err) {
      applyApiError(err, {
        onToast: (msg) => pushToast(msg, "error"),
        fallbackMessage: "Không thể lưu kết quả thành dữ liệu sạch.",
      });
    } finally {
      setSavingDataset(false);
    }
  };

  return (
    <div data-testid="sql-workspace-page" className="flex flex-col gap-4">
      <PageHeader
        eyebrow="Data & AI · Trình truy vấn SQL"
        title="SQL Query Workspace"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastSavedWorkbookId && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    nav(`/ai-studio?datasetId=${encodeURIComponent(lastSavedWorkbookId)}`)
                  }
                >
                  <BrainCircuit className="size-4 text-primary" />
                  Đưa vào AI Studio →
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    nav(`/sheets/new/edit?workbookId=${encodeURIComponent(lastSavedWorkbookId)}`)
                  }
                >
                  <BarChart3 className="size-4 text-primary" />
                  Vẽ biểu đồ Studio →
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="secondary"
              data-testid="btn-toggle-sql-sidebar"
              onClick={() => setSidebarOpen((v) => !v)}
            >
              {sidebarOpen ? (
                <>
                  <PanelLeftClose className="size-4" />
                  Thu gọn cây bảng
                </>
              ) : (
                <>
                  <PanelLeftOpen className="size-4" />
                  Mở cây bảng
                </>
              )}
            </Button>
          </div>
        }
      />

      {/* Main Database Client Shell: Collapsible Left Tree + Split Top/Bottom Right */}
      <div className="flex min-h-[680px] flex-col gap-4 lg:flex-row">
        {/* CỘT TRÁI (THU GỌN ĐƯỢC): Nguồn dữ liệu + Cây Tables & Columns */}
        {sidebarOpen && (
          <aside
            data-testid="sql-left-sidebar"
            className="flex w-full shrink-0 flex-col rounded-xl border bg-white lg:w-72"
          >
            <div className="border-b p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Nguồn dữ liệu
                </span>
                <IconButton
                  label="Tải lại cấu trúc bảng"
                  onClick={() => void loadSchema()}
                  disabled={loadingSchema || !activeSourceId}
                >
                  <RefreshCw className={cn("size-3.5", loadingSchema && "animate-spin")} />
                </IconButton>
              </div>

              <div className="mb-2 grid grid-cols-2 rounded-lg border bg-muted p-0.5">
                <button
                  type="button"
                  data-testid="sql-source-tab-workbook"
                  onClick={() => setSourceType("WORKBOOK")}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium",
                    sourceType === "WORKBOOK"
                      ? "bg-white text-ink shadow-xs"
                      : "text-muted-foreground hover:text-ink",
                  )}
                >
                  <FileSpreadsheet className="size-3.5" />
                  Workbook
                </button>
                <button
                  type="button"
                  data-testid="sql-source-tab-mysql"
                  onClick={() => setSourceType("MYSQL")}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium",
                    sourceType === "MYSQL"
                      ? "bg-white text-ink shadow-xs"
                      : "text-muted-foreground hover:text-ink",
                  )}
                >
                  <Database className="size-3.5" />
                  MySQL
                </button>
              </div>

              {sourceType === "WORKBOOK" ? (
                <Select
                  aria-label="Chọn Workbook"
                  data-testid="sql-workbook-select"
                  className="h-9 w-full text-xs"
                  value={selectedWorkbookId}
                  onChange={(e) => setSelectedWorkbookId(e.target.value)}
                >
                  {workbooks.length === 0 && <option value="">Chưa có Workbook</option>}
                  {workbooks.map((wb) => (
                    <option key={wb.id} value={wb.id}>
                      {wb.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="space-y-1.5">
                  <Select
                    aria-label="Chọn kết nối MySQL"
                    data-testid="sql-mysql-select"
                    className="h-9 w-full text-xs"
                    value={selectedMySqlId}
                    onChange={(e) => setSelectedMySqlId(e.target.value)}
                  >
                    {mysqlConnections.length === 0 && <option value="">Chưa có kết nối MySQL</option>}
                    {mysqlConnections.map((conn) => (
                      <option key={conn.id} value={conn.id}>
                        {conn.name} ({conn.databaseName})
                      </option>
                    ))}
                  </Select>
                  {mysqlConnections.length === 0 && (
                    <button
                      type="button"
                      onClick={() => nav("/pipeline")}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      + Thêm kết nối MySQL ở Data Pipeline →
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Tables & Columns Tree */}
            <div className="flex-1 overflow-y-auto p-3" data-testid="sql-schema-tree">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Bảng &amp; Cột</span>
                <span>{tables.length} bảng</span>
              </div>

              {loadingSchema ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin text-primary" />
                  <span>Đang tải schema...</span>
                </div>
              ) : tables.length === 0 ? (
                <div className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">
                  Chọn nguồn dữ liệu để xem danh sách bảng &amp; cột.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {tables.map((table) => {
                    const isExpanded = !!expandedTables[table.tableName];
                    const isSelected = activeTableName === table.tableName;
                    return (
                      <div key={table.tableName} className="rounded-lg border bg-muted/15">
                        <div
                          className={cn(
                            "flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors",
                            isSelected ? "bg-primary-tint text-primary" : "hover:bg-muted",
                          )}
                        >
                          <button
                            type="button"
                            aria-label={`Mở rộng bảng ${table.tableName}`}
                            onClick={() => toggleExpandTable(table.tableName)}
                            className="rounded p-0.5 hover:bg-white/60"
                          >
                            {isExpanded ? (
                              <ChevronDown className="size-3.5" />
                            ) : (
                              <ChevronRight className="size-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            data-testid={`schema-table-${table.tableName}`}
                            title={`Bấm để chèn: SELECT * FROM ${table.tableName} LIMIT 50;`}
                            onClick={() => handleSelectTable(table.tableName)}
                            className="flex min-w-0 flex-1 items-center justify-between gap-1.5 text-left font-medium"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <Table2 className="size-3.5 shrink-0" />
                              <span className="truncate">{table.tableName}</span>
                            </span>
                            <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                              {table.rowCount}
                            </span>
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="space-y-0.5 border-t bg-white px-2 py-1.5">
                            {table.columns.map((col) => (
                              <button
                                key={col.name}
                                type="button"
                                onClick={() => handleInsertColumn(col.name)}
                                title={`Bấm để chèn tên cột ${col.name}`}
                                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] hover:bg-muted"
                              >
                                <span className="truncate font-mono text-ink">{col.name}</span>
                                <span className="shrink-0 text-[10px] uppercase text-muted-foreground">
                                  {col.dataType}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* CHIA ĐÔI TRÊN / DƯỚI: Nửa trên SQL Editor + Nửa dưới 3 Tab Kết quả */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {/* NỬA TRÊN: SQL EDITOR */}
          <section
            data-testid="sql-editor-pane"
            className="flex flex-col rounded-xl border bg-white"
          >
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  data-testid="btn-run-sql"
                  loading={executing}
                  disabled={!activeSourceId}
                  onClick={() => void handleRunSql()}
                  className="h-9 px-3.5 text-xs"
                >
                  <Play className="size-3.5" />
                  Chạy SQL (Ctrl+Enter)
                </Button>

                <div className="mx-1 hidden h-5 w-px bg-border sm:block" />

                <span className="text-[11px] font-medium text-muted-foreground">
                  Mẫu SQL nhanh:
                </span>
                {SQL_QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`btn-sql-template-${tpl.id}`}
                    title={tpl.description}
                    onClick={() => handleApplyTemplate(tpl.id)}
                    className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-mono font-medium text-ink transition-colors hover:border-primary hover:bg-primary-tint hover:text-primary"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="secondary"
                data-testid="btn-open-save-dataset"
                disabled={!activeSourceId}
                onClick={handleOpenSaveModal}
                className="h-9 px-3 text-xs"
              >
                <Save className="size-3.5" />
                Lưu thành dữ liệu sạch
              </Button>
            </div>

            {/* Editor Textarea */}
            <div className="p-3">
              <textarea
                data-testid="sql-editor-textarea"
                aria-label="Trình soạn thảo SQL"
                value={sqlText}
                onChange={(e) => setSqlText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleRunSql();
                  }
                }}
                rows={7}
                spellCheck={false}
                placeholder="Nhập câu lệnh SQL (SELECT, GROUP BY, UPDATE, DELETE)... Nhấn Ctrl+Enter để chạy."
                className="w-full resize-y rounded-lg border bg-slate-950 p-3.5 font-mono text-sm leading-relaxed text-slate-100 outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Mẹo: Nhấn Ctrl+Enter để chạy nhanh câu lệnh đang soạn.</span>
                <span>Giới hạn an toàn: mỗi lệnh SELECT trả về tối đa 1.000 dòng.</span>
              </div>

              {sqlError && (
                <div
                  role="alert"
                  data-testid="sql-error-banner"
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary-tint/50 p-3 text-xs text-primary"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>{sqlError}</span>
                </div>
              )}
            </div>
          </section>

          {/* NỬA DƯỚI: 3 TAB (DATA GRID, SCHEMA, LỊCH SỬ TRUY VẤN) */}
          <section
            data-testid="sql-results-pane"
            className="flex min-h-[340px] flex-1 flex-col rounded-xl border bg-white"
          >
            {/* Tabs + Execution status bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 pt-2">
              <div className="flex items-center gap-1" role="tablist" aria-label="Kết quả SQL">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "grid"}
                  data-testid="sql-tab-grid"
                  onClick={() => setActiveTab("grid")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
                    activeTab === "grid"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-ink",
                  )}
                >
                  <Table2 className="size-3.5" />
                  Bảng dữ liệu (Data Grid)
                  {result && (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-mono">
                      {result.rows.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "schema"}
                  data-testid="sql-tab-schema"
                  onClick={() => setActiveTab("schema")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
                    activeTab === "schema"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-ink",
                  )}
                >
                  <Columns3 className="size-3.5" />
                  Cấu trúc bảng (Schema)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "history"}
                  data-testid="sql-tab-history"
                  onClick={() => setActiveTab("history")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
                    activeTab === "history"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-ink",
                  )}
                >
                  <History className="size-3.5" />
                  Lịch sử truy vấn ({history.length})
                </button>
              </div>

              {result && (
                <div
                  data-testid="sql-execution-meta"
                  className="mb-1.5 flex flex-wrap items-center gap-2 text-xs"
                >
                  <Badge variant="success">
                    <CheckCircle2 className="size-3" />
                    {result.statementType}
                  </Badge>
                  <span className="text-muted-foreground">
                    {result.statementType === "SELECT"
                      ? `${result.totalRows.toLocaleString("vi-VN")} dòng`
                      : `Ảnh hưởng ${result.affectedRows.toLocaleString("vi-VN")} dòng · Hiển thị ${result.rows.length} dòng mới nhất`}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                    <Clock className="size-3" />
                    {result.executionMs}ms
                  </span>
                </div>
              )}
            </div>

            {/* Tab 1: Bảng dữ liệu (Data Grid) */}
            {activeTab === "grid" && (
              <div className="flex-1 overflow-auto p-3" data-testid="sql-panel-grid">
                {executing ? (
                  <div className="flex h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                    <LoaderCircle className="size-5 animate-spin text-primary" />
                    <span>Đang thực thi câu lệnh SQL...</span>
                  </div>
                ) : result ? (
                  result.columns.length > 0 ? (
                    <div className="overflow-auto rounded-lg border">
                      <table
                        data-testid="sql-data-grid-table"
                        className="w-full border-collapse text-left text-xs"
                      >
                        <thead className="sticky top-0 border-b bg-muted text-muted-foreground">
                          <tr>
                            <th className="w-10 px-3 py-2 font-semibold">#</th>
                            {result.columns.map((col) => (
                              <th
                                key={col.name}
                                className="whitespace-nowrap px-3 py-2 font-semibold"
                              >
                                <div className="text-ink">{col.name}</div>
                                <div className="text-[10px] font-normal uppercase text-muted-foreground">
                                  {col.dataType}
                                </div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y bg-white">
                          {result.rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={result.columns.length + 1}
                                className="px-4 py-8 text-center text-muted-foreground"
                              >
                                Truy vấn không trả về dòng dữ liệu nào.
                              </td>
                            </tr>
                          ) : (
                            result.rows.map((row, idx) => (
                              <tr key={idx} className="hover:bg-muted/25">
                                <td className="px-3 py-2 font-mono text-muted-foreground">
                                  {idx + 1}
                                </td>
                                {result.columns.map((col) => {
                                  const val = row[col.name];
                                  return (
                                    <td
                                      key={col.name}
                                      className="max-w-[260px] truncate px-3 py-2 font-mono text-[12px]"
                                    >
                                      {val === null || val === undefined ? (
                                        <span className="italic text-muted-foreground">NULL</span>
                                      ) : (
                                        String(val)
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded-lg border bg-emerald-50/50 p-4 text-sm text-emerald-800">
                      {result.message || "Thực thi thành công."}
                    </div>
                  )
                ) : (
                  <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-6 text-center">
                    <Terminal className="mb-2 size-7 text-muted-foreground" />
                    <div className="text-sm font-medium text-ink">
                      Sẵn sàng thực thi câu lệnh SQL
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Bấm vào tên bảng ở cột trái hoặc chọn mẫu SQL nhanh rồi nhấn{" "}
                      <kbd className="rounded border bg-white px-1.5 py-0.5 font-mono text-[11px]">
                        Ctrl+Enter
                      </kbd>{" "}
                      để xem bảng dữ liệu cập nhật tức thì.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Cấu trúc bảng (Schema) */}
            {activeTab === "schema" && (
              <div className="flex-1 overflow-auto p-3" data-testid="sql-panel-schema">
                {activeTableSchema ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-ink">
                        Bảng: <span className="font-mono text-primary">{activeTableSchema.tableName}</span>
                      </div>
                      <Badge variant="info">
                        {activeTableSchema.columns.length} cột ·{" "}
                        {activeTableSchema.rowCount.toLocaleString("vi-VN")} dòng
                      </Badge>
                    </div>
                    <div className="overflow-auto rounded-lg border">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="border-b bg-muted text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Tên cột</th>
                            <th className="px-3 py-2 font-semibold">Kiểu dữ liệu</th>
                            <th className="px-3 py-2 font-semibold">Cho phép Null</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y bg-white">
                          {activeTableSchema.columns.map((col, idx) => (
                            <tr key={col.name} className="hover:bg-muted/20">
                              <td className="px-3 py-2 font-mono text-muted-foreground">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-mono font-medium text-ink">
                                {col.name}
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant="muted">{col.dataType}</Badge>
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                {col.nullable ? "Có (NULL)" : "Không (NOT NULL)"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                    Chưa có thông tin cấu trúc bảng.
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Lịch sử truy vấn */}
            {activeTab === "history" && (
              <div className="flex-1 overflow-auto p-3" data-testid="sql-panel-history">
                {loadingHistory ? (
                  <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
                    <LoaderCircle className="size-4 animate-spin text-primary" />
                    <span>Đang tải lịch sử truy vấn...</span>
                  </div>
                ) : history.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                    Chưa có lịch sử truy vấn SQL nào.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/15 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                item.status === "SUCCESS"
                                  ? "success"
                                  : item.status === "BLOCKED"
                                    ? "danger"
                                    : "muted"
                              }
                            >
                              {item.status === "SUCCESS"
                                ? "Thành công"
                                : item.status === "BLOCKED"
                                  ? "Bị chặn"
                                  : item.status === "FAILED"
                                    ? "Thất bại"
                                    : item.status}
                            </Badge>
                            <Badge variant="info">{item.statementType}</Badge>
                            <span className="text-[11px] text-muted-foreground">
                              {item.rowCount} dòng · {item.executionMs}ms ·{" "}
                              {new Date(item.executedAt).toLocaleString("vi-VN")}
                            </span>
                          </div>
                          <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-ink">
                            {item.sqlText}
                          </pre>
                          {item.errorMessage && (
                            <div className="mt-1 text-[11px] text-primary">
                              {item.errorMessage}
                            </div>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-8 px-2.5 text-xs"
                          onClick={() => {
                            setSqlText(item.sqlText);
                            setSqlError(null);
                          }}
                        >
                          Nạp lại
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modal Lưu thành dữ liệu sạch */}
      <Dialog
        open={saveModalOpen}
        onOpenChange={setSaveModalOpen}
        title="Lưu kết quả thành dữ liệu sạch"
        description="Lưu bảng kết quả truy vấn SQL thành một Workbook sạch mới để sử dụng trong AI Studio và Studio biểu đồ."
        className="max-w-md"
      >
        <div className="space-y-4">
          <FormField id="save-dataset-name" label="Tên dữ liệu sạch" required>
            <Input
              id="save-dataset-name"
              data-testid="input-save-dataset-name"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              placeholder="VD: Doanh_Thu_Theo_Vung_Clean"
            />
          </FormField>
          <div>
            <Label htmlFor="save-dataset-desc">Mô tả (tùy chọn)</Label>
            <Input
              id="save-dataset-desc"
              value={datasetDesc}
              onChange={(e) => setDatasetDesc(e.target.value)}
              placeholder="Ghi chú nguồn dữ liệu hoặc truy vấn SQL"
            />
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="ghost" onClick={() => setSaveModalOpen(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              variant="primary"
              data-testid="btn-confirm-save-dataset"
              loading={savingDataset}
              onClick={handleSaveAsDataset}
            >
              <Save className="size-4" />
              Lưu Workbook sạch
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
