import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Copy,
  ExternalLink,
  Filter,
  GripVertical,
  Hash,
  Monitor,
  MousePointerClick,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Button, Input, Label, PageHeader, Select, Textarea } from "../../components/ui";
import ActionsDrawer from "./ActionsDrawer";
import { useUIStore } from "../../stores/ui.store";
import { extractApiError } from "../../lib/axios/client";
import type { DashboardItem } from "../../common/constants/types";
import {
  DEFAULT_WORKBOOK_ID,
  vizService,
  type DashboardActionDto,
  type DashboardDto,
  type DashboardTileDto,
  type SheetDto,
} from "../../services/viz.service";
import {
  workbookService,
  type WorkbookColumnSchema,
  type WorkbookDatasetDto,
} from "../../services/workbook.service";
import SheetChartRenderer, {
  type AggregationType,
  type ChartType,
  type CrossFilterState,
  type SheetChartConfig,
} from "../../components/viz/SheetChartRenderer";
import WorkbookBottomTabs from "../../components/viz/WorkbookBottomTabs";
import {
  computeOverallMeasureValue,
  filterDatasetRows,
  formatFullNumber,
} from "../../utils/chart-aggregator";

interface DashboardSnapshot {
  dashboardName: string;
  description: string;
  sizeMode: string;
  tiles: DashboardTileDto[];
  actions: DashboardActionDto[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_DESCRIPTION =
  "Nguồn: Hệ thống phân tích bán hàng DAVS, cập nhật định kỳ lúc 02:00";
const MAX_HISTORY = 50;
const QUICK_WIDTHS = [4, 6, 8, 12] as const;
const AGGREGATION_OPTIONS: AggregationType[] = ["SUM", "AVG", "COUNT", "MIN", "MAX"];

const VALID_CHART_TYPES: ChartType[] = [
  "BAR",
  "STACKED_BAR",
  "LINE",
  "AREA",
  "PIE",
  "SCATTER",
  "TABLE",
  "KPI_CARD",
];

function toSheetChartConfig(sheet: SheetDto | undefined): SheetChartConfig {
  const candidate = sheet?.config ?? sheet?.definition;
  let raw: Record<string, unknown> = {};
  if (typeof candidate === "string") {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object") {
        raw = parsed as Record<string, unknown>;
      }
    } catch {
      raw = {};
    }
  } else if (candidate && typeof candidate === "object") {
    raw = candidate as Record<string, unknown>;
  }
  const normalizedChartType = String(raw.chartType ?? sheet?.chartType ?? "BAR")
    .trim()
    .toUpperCase();
  const rawChartType = normalizedChartType === "KPI" ? "KPI_CARD" : normalizedChartType;
  const chartType: ChartType = VALID_CHART_TYPES.includes(rawChartType as ChartType)
    ? (rawChartType as ChartType)
    : "BAR";
  const rawAgg = String(raw.aggregation ?? "SUM").toUpperCase();
  const aggregation: AggregationType = AGGREGATION_OPTIONS.includes(rawAgg as AggregationType)
    ? (rawAgg as AggregationType)
    : "SUM";
  const rawSort = String(raw.sortOrder ?? "NONE").toUpperCase();
  const sortOrder =
    rawSort === "ASC" || rawSort === "DESC" ? rawSort : "NONE";
  const rawTableCalc = String(raw.tableCalculation ?? "NONE").toUpperCase();
  const tableCalculation =
    rawTableCalc === "PERCENT_OF_TOTAL" || rawTableCalc === "RUNNING_TOTAL"
      ? rawTableCalc
      : "NONE";

  const rawCols = raw.columns ?? raw.dimensions;
  const rawRows = raw.rows ?? raw.measures;

  return {
    chartType,
    columns: Array.isArray(rawCols) ? (rawCols as string[]) : [],
    rows: Array.isArray(rawRows) ? (rawRows as string[]) : [],
    aggregation,
    tableCalculation,
    sortOrder,
    showMarkLabels: Boolean(raw.showMarkLabels),
    marks: (raw.marks as SheetChartConfig["marks"]) ?? undefined,
    filters: Array.isArray(raw.filters)
      ? (raw.filters as SheetChartConfig["filters"])
      : undefined,
    analytics: (raw.analytics as SheetChartConfig["analytics"]) ?? undefined,
  };
}

function isMeasureSchema(col: WorkbookColumnSchema): boolean {
  const role = String(col.role ?? "").toUpperCase();
  if (role === "MEASURE") return true;
  if (role === "DIMENSION") return false;
  const dt = String(col.dataType ?? "").toUpperCase();
  return dt === "NUMBER" || dt === "INTEGER" || dt === "FLOAT" || dt === "DECIMAL" || dt === "NUMERIC";
}

export default function DashboardDesignerPage() {
  const nav = useNavigate();
  const { id: routeId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const queryWorkbookId = searchParams.get("workbookId") || "";
  const toast = useUIStore((s) => s.toast);

  const isNewRoute = routeId === "new";
  const initialWorkbookId =
    queryWorkbookId && queryWorkbookId !== "new" && queryWorkbookId !== "wb-default"
      ? queryWorkbookId
      : routeId && routeId !== "new" && routeId !== "wb-default" && UUID_REGEX.test(routeId)
        ? routeId
        : DEFAULT_WORKBOOK_ID;

  const [workbooks, setWorkbooks] = useState<DashboardItem[]>([]);
  const [activeWorkbookId, setActiveWorkbookId] = useState<string>(initialWorkbookId);
  const [savedDashboardId, setSavedDashboardId] = useState<string | null>(null);
  const [savedDashboards, setSavedDashboards] = useState<DashboardDto[]>([]);
  const [availableSheets, setAvailableSheets] = useState<SheetDto[]>([]);
  const [dataset, setDataset] = useState<WorkbookDatasetDto | null>(null);

  const [dashboardName, setDashboardName] = useState("Tổng quan kinh doanh");
  const [description, setDescription] = useState(DEFAULT_DESCRIPTION);
  const [sizeMode, setSizeMode] = useState("AUTOMATIC");
  const [device, setDevice] = useState<"desktop" | "tablet" | "phone">("desktop");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"actions" | "tooltip">("actions");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Tiles on 12-column grid (empty by default; populated from DB or user actions)
  const [tiles, setTiles] = useState<DashboardTileDto[]>([]);
  const [actions, setActions] = useState<DashboardActionDto[]>([]);

  // Live cross-filter & global filters
  const [crossFilter, setCrossFilter] = useState<CrossFilterState | null>(null);
  const [globalFilters, setGlobalFilters] = useState<Record<string, string>>({});

  // Undo / Redo history stacks (UC17 [4a], NFR-UI-02)
  const [past, setPast] = useState<DashboardSnapshot[]>([]);
  const [future, setFuture] = useState<DashboardSnapshot[]>([]);

  const tileCounterRef = useRef(10);

  const currentSnapshot = useCallback(
    (): DashboardSnapshot => ({
      dashboardName,
      description,
      sizeMode,
      tiles,
      actions,
    }),
    [dashboardName, description, sizeMode, tiles, actions],
  );

  const pushHistory = useCallback(
    (snapshot?: DashboardSnapshot) => {
      const snap = snapshot ?? currentSnapshot();
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
      setFuture([]);
    },
    [currentSnapshot],
  );

  const applyDashboardToState = useCallback((d: DashboardDto) => {
    setSavedDashboardId(d.id);
    if (d.workbookId) {
      setActiveWorkbookId(d.workbookId);
    }
    setDashboardName(d.name);
    setDescription(d.description ?? "");
    setSizeMode(d.sizeMode ?? d.sizeType ?? "AUTOMATIC");
    setTiles(Array.isArray(d.tiles) ? d.tiles : []);
    setActions(Array.isArray(d.actions) ? d.actions : []);
    setCrossFilter(null);
    setGlobalFilters({});
    setPast([]);
    setFuture([]);
    setSaveError(null);
  }, []);

  const loadWorkbookAssets = useCallback(
    async (wbId: string, opts?: { autoSelectLatest?: boolean; signal?: { cancelled: boolean } }) => {
      const cancelled = () => Boolean(opts?.signal?.cancelled);
      const [dashResult, sheetsResult, dsResult] = await Promise.allSettled([
        typeof vizService.getDashboards === "function"
          ? vizService.getDashboards(wbId)
          : Promise.resolve([]),
        typeof vizService.getSheets === "function"
          ? vizService.getSheets(wbId)
          : Promise.resolve([]),
        typeof workbookService.getDataset === "function"
          ? workbookService.getDataset(wbId)
          : Promise.resolve(null),
      ]);

      if (cancelled()) return;

      if (sheetsResult.status === "fulfilled" && Array.isArray(sheetsResult.value)) {
        setAvailableSheets(sheetsResult.value);
      } else {
        setAvailableSheets([]);
      }

      if (dsResult.status === "fulfilled" && dsResult.value) {
        setDataset(dsResult.value);
      } else {
        setDataset(null);
      }

      if (dashResult.status === "fulfilled" && Array.isArray(dashResult.value)) {
        const list = dashResult.value;
        setSavedDashboards(list);
        if (opts?.autoSelectLatest && list.length > 0) {
          const latest = [...list].sort(
            (a, b) =>
              new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
          )[0];
          if (latest) {
            applyDashboardToState(latest);
          }
        }
      }
    },
    [applyDashboardToState],
  );

  // Load workbook list and initial resources on mount / route change
  useEffect(() => {
    const signal = { cancelled: false };

    const loadInitialData = async () => {
      const validQueryWb =
        queryWorkbookId && queryWorkbookId !== "new" && queryWorkbookId !== "wb-default"
          ? queryWorkbookId
          : null;

      let resolvedWbId =
        validQueryWb ||
        (routeId && routeId !== "new" && routeId !== "wb-default" && UUID_REGEX.test(routeId)
          ? routeId
          : DEFAULT_WORKBOOK_ID);

      // Load workbook list for selector dropdown (HD-GD2-01)
      if (typeof workbookService.list === "function") {
        try {
          const wbList = await workbookService.list();
          if (!signal.cancelled && Array.isArray(wbList)) {
            setWorkbooks(wbList);
            if (isNewRoute && !validQueryWb && wbList.length > 0) {
              resolvedWbId = wbList[0].id;
            }
          }
        } catch {
          if (!signal.cancelled) setWorkbooks([]);
        }
      }

      let loadedExistingDashboard: DashboardDto | null = null;

      // 1. If routeId is a UUID (and not "new" and not identical to queryWorkbookId), try loading saved dashboard
      if (
        !isNewRoute &&
        routeId &&
        UUID_REGEX.test(routeId) &&
        routeId !== validQueryWb &&
        typeof vizService.getDashboard === "function"
      ) {
        try {
          const existing = await vizService.getDashboard(
            validQueryWb || DEFAULT_WORKBOOK_ID,
            routeId,
          );
          if (!signal.cancelled && existing) {
            loadedExistingDashboard = existing;
            resolvedWbId = existing.workbookId || resolvedWbId;
          }
        } catch {
          // routeId may be a workbookId rather than a dashboardId; fall through cleanly
        }
      }

      if (signal.cancelled) return;
      setActiveWorkbookId(resolvedWbId);

      // 2. Load sheets, dataset, and dashboards in parallel so charts render immediately without blank SVGs
      const shouldAutoSelect =
        !isNewRoute && !loadedExistingDashboard && !(routeId && UUID_REGEX.test(routeId));
      await loadWorkbookAssets(resolvedWbId, { autoSelectLatest: shouldAutoSelect, signal });

      if (!signal.cancelled && loadedExistingDashboard) {
        applyDashboardToState(loadedExistingDashboard);
      }
    };

    void loadInitialData();
    return () => {
      signal.cancelled = true;
    };
  }, [routeId, queryWorkbookId, isNewRoute, applyDashboardToState, loadWorkbookAssets]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setFuture((prev) => [currentSnapshot(), ...prev.slice(0, MAX_HISTORY - 1)]);
    setPast((prev) => prev.slice(0, -1));
    setDashboardName(previous.dashboardName);
    setDescription(previous.description);
    setSizeMode(previous.sizeMode);
    setTiles(previous.tiles);
    setActions(previous.actions);
  }, [past, currentSnapshot]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), currentSnapshot()]);
    setFuture((prev) => prev.slice(1));
    setDashboardName(next.dashboardName);
    setDescription(next.description);
    setSizeMode(next.sizeMode);
    setTiles(next.tiles);
    setActions(next.actions);
  }, [future, currentSnapshot]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y (NFR-UI-02)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isEditable) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  const datasetRows = useMemo(() => dataset?.rows ?? [], [dataset]);
  const columnSchemas = useMemo(() => dataset?.columnSchemas ?? [], [dataset]);
  const measureColumns = useMemo(
    () => columnSchemas.filter(isMeasureSchema),
    [columnSchemas],
  );
  const dimensionColumns = useMemo(
    () => columnSchemas.filter((c) => !isMeasureSchema(c)),
    [columnSchemas],
  );

  const sheetMap = useMemo(() => {
    const map = new Map<string, SheetDto>();
    for (const s of availableSheets) {
      map.set(s.id, s);
      map.set(s.name, s);
    }
    return map;
  }, [availableSheets]);

  const filteredRowsForObjects = useMemo(
    () => filterDatasetRows(datasetRows, {}, crossFilter, globalFilters),
    [datasetRows, crossFilter, globalFilters],
  );

  // BUS-VIZ-08: Warning when dashboard has more than 10 objects
  const overTenObjects = tiles.length > 10;

  const handleAddSheetTile = (sheet: Pick<SheetDto, "id" | "name"> | string) => {
    const sheetObj =
      typeof sheet === "string" ? { id: sheet, name: sheet } : { id: sheet.id, name: sheet.name };
    pushHistory();
    tileCounterRef.current += 1;
    const newTile: DashboardTileDto = {
      id: `tile-${tileCounterRef.current}`,
      tileType: "SHEET",
      sheetId: sheetObj.id,
      title: sheetObj.name,
      x: (tiles.length % 2) * 6,
      y: Math.floor(tiles.length / 2) * 4,
      width: 6,
      height: 4,
      useAsFilter: false,
    };
    setTiles((prev) => [...prev, newTile]);
    toast(`Đã thêm sheet "${sheetObj.name}" vào dashboard`);
  };

  const handleAddObjectTile = (type: "KPI" | "TEXT" | "FILTER", title: string) => {
    pushHistory();
    tileCounterRef.current += 1;
    let defaultConfig: Record<string, unknown> | undefined;
    if (type === "KPI") {
      defaultConfig = {
        measure: measureColumns[0]?.name ?? "",
        aggregation: "SUM",
      };
    } else if (type === "FILTER") {
      defaultConfig = {
        field: dimensionColumns[0]?.name ?? "",
      };
    }

    const newTile: DashboardTileDto = {
      id: `tile-${tileCounterRef.current}`,
      tileType: type,
      title,
      content: type === "TEXT" ? "Nhập ghi chú hoặc phân tích tại đây..." : undefined,
      config: defaultConfig,
      x: 0,
      y: Math.floor(tiles.length / 2) * 4,
      width: type === "FILTER" ? 12 : type === "KPI" ? 4 : 6,
      height: 2,
    };
    setTiles((prev) => [...prev, newTile]);
    toast(`Đã thêm đối tượng "${title}"`);
  };

  const handleDeleteTile = (id: string) => {
    const target = tiles.find((t) => t.id === id);
    const nextTiles = tiles.filter((t) => t.id !== id);
    pushHistory();
    setTiles(nextTiles);
    if (crossFilter?.sourceTileId === id) {
      setCrossFilter(null);
    }
    if (target?.tileType === "FILTER" && typeof target.config?.field === "string") {
      const removedField = target.config.field;
      const stillUsed = nextTiles.some(
        (t) => t.tileType === "FILTER" && t.config?.field === removedField,
      );
      if (!stillUsed) {
        setGlobalFilters((prev) => {
          if (!(removedField in prev)) return prev;
          const next = { ...prev };
          delete next[removedField];
          return next;
        });
      }
    }
  };

  const handleDuplicateTile = (tile: DashboardTileDto) => {
    pushHistory();
    tileCounterRef.current += 1;
    const duplicate: DashboardTileDto = {
      ...tile,
      id: `tile-${tileCounterRef.current}`,
      title: `${tile.title} (Bản sao)`,
      x: 0,
      y: tile.y + 4,
    };
    setTiles((prev) => [...prev, duplicate]);
    toast(`Đã nhân bản "${tile.title}"`);
  };

  const handleSetWidth = (tileId: string, width: number) => {
    const nextW = Math.max(2, Math.min(12, width));
    pushHistory();
    setTiles((prev) => prev.map((t) => (t.id === tileId ? { ...t, width: nextW, w: nextW } : t)));
  };

  const handleToggleUseAsFilter = (tileId: string) => {
    pushHistory();
    setTiles((prev) =>
      prev.map((t) => (t.id === tileId ? { ...t, useAsFilter: !t.useAsFilter } : t)),
    );
    if (crossFilter?.sourceTileId === tileId) {
      setCrossFilter(null);
    }
  };

  const handleTileContentChange = (tileId: string, content: string) => {
    pushHistory();
    setTiles((prev) => prev.map((t) => (t.id === tileId ? { ...t, content } : t)));
  };

  const handleUpdateTileConfig = (tileId: string, patch: Record<string, unknown>) => {
    pushHistory();
    setTiles((prev) =>
      prev.map((t) =>
        t.id === tileId ? { ...t, config: { ...(t.config ?? {}), ...patch } } : t,
      ),
    );
  };

  const handleMarkClick = (tileId: string, field: string, value: string) => {
    setCrossFilter((prev) => {
      if (prev && prev.sourceTileId === tileId && prev.field === field && prev.value === value) {
        return null;
      }
      return { sourceTileId: tileId, field, value };
    });
  };

  const handleActionsChange = (nextActions: DashboardActionDto[]) => {
    pushHistory();
    setActions(nextActions);
  };

  const handleStartNewDashboard = () => {
    pushHistory();
    setSavedDashboardId(null);
    setDashboardName("Dashboard mới");
    setDescription(DEFAULT_DESCRIPTION);
    setSizeMode("AUTOMATIC");
    setTiles([]);
    setActions([]);
    setCrossFilter(null);
    setGlobalFilters({});
    setSaveError(null);
  };

  const handleSwitchWorkbook = async (nextWbId: string) => {
    if (!nextWbId || nextWbId === activeWorkbookId) return;
    setActiveWorkbookId(nextWbId);
    setSavedDashboardId(null);
    setDashboardName("Dashboard mới");
    setDescription(DEFAULT_DESCRIPTION);
    setSizeMode("AUTOMATIC");
    setTiles([]);
    setActions([]);
    setCrossFilter(null);
    setGlobalFilters({});
    setPast([]);
    setFuture([]);
    setSaveError(null);
    nav(`/dashboards/new/design?workbookId=${encodeURIComponent(nextWbId)}`, { replace: true });
    await loadWorkbookAssets(nextWbId);
  };

  const handleSaveDashboard = async (forceCreateNew = false) => {
    const trimmedName = dashboardName.trim();
    if (!trimmedName || trimmedName.length > 128) {
      const msg = "VAL-VIZ-12: Tên dashboard gồm 1–128 ký tự và không được để trống.";
      setSaveError(msg);
      toast(msg, "error");
      return;
    }

    setSaving(true);
    setSaveError(null);
    const payload = {
      name: trimmedName,
      description: description.trim(),
      sizeMode,
      sizeType: sizeMode,
      customWidth: 1366,
      customHeight: 768,
      width: 1366,
      height: 768,
      tiles,
      actions,
    };

    try {
      const saved =
        !forceCreateNew && savedDashboardId && typeof vizService.updateDashboard === "function"
          ? await vizService.updateDashboard(activeWorkbookId, savedDashboardId, payload)
          : await vizService.saveDashboard(activeWorkbookId, payload);

      setSavedDashboardId(saved.id);
      setSavedDashboards((prev) => {
        const exists = prev.some((d) => d.id === saved.id);
        return exists ? prev.map((d) => (d.id === saved.id ? saved : d)) : [...prev, saved];
      });
      if (saved.id && (isNewRoute || routeId !== saved.id)) {
        nav(`/dashboards/${saved.id}/design?workbookId=${encodeURIComponent(activeWorkbookId)}`, {
          replace: true,
        });
      }
      toast(`Đã lưu dashboard "${trimmedName}" thành công!`);
    } catch (err) {
      const apiErr = extractApiError(err);
      const errMsg = apiErr?.code
        ? `${apiErr.code}: ${apiErr.message}`
        : apiErr?.message || "Không thể lưu dashboard. Vui lòng thử lại.";
      setSaveError(errMsg);
      toast(errMsg, "error");
    } finally {
      setSaving(false);
    }
  };

  const activeSheetNames = tiles
    .filter((t) => t.tileType === "SHEET" && t.title)
    .map((t) => t.title as string);

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Top Header */}
      <div className="border-b bg-white px-6 py-3">
        <PageHeader
          title={`Thiết kế · ${dashboardName || "Dashboard mới"}`}
          eyebrow="Dashboard Designer › Visual Analytics Studio"
          actions={
            <>
              <Button onClick={handleUndo} disabled={past.length === 0}>
                <Undo2 className="size-4" />
                Hoàn tác
              </Button>
              <Button onClick={handleRedo} disabled={future.length === 0}>
                <Redo2 className="size-4" />
                Làm lại
              </Button>
              <Button
                onClick={() => {
                  setDrawerTab("actions");
                  setDrawerOpen(true);
                }}
              >
                <MousePointerClick className="size-4" />
                Hành động tương tác ({actions.length})
              </Button>
              <Button
                variant="primary"
                loading={saving}
                onClick={() => void handleSaveDashboard(false)}
              >
                <Save className="size-4" />
                Lưu dashboard
              </Button>
              {savedDashboardId && (
                <Button
                  disabled={saving}
                  onClick={() => void handleSaveDashboard(true)}
                  title="Tạo một bản dashboard mới từ bố cục hiện tại"
                >
                  Lưu bản mới
                </Button>
              )}
              <Button onClick={() => nav(`/workbooks/${activeWorkbookId}/publish`)}>
                Xuất bản
              </Button>
            </>
          }
        />
      </div>

      <div className="grid flex-1 grid-cols-[200px_minmax(0,1fr)_240px] xl:grid-cols-[232px_minmax(0,1fr)_268px] max-md:hidden">
        {/* Left Sidebar: Available Sheets & Objects Palette */}
        <aside className="overflow-y-auto border-r bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sheets khả dụng
            </span>
            <button
              type="button"
              onClick={() => nav(`/sheets/new/edit?workbookId=${activeWorkbookId}`)}
              className="text-[11px] font-medium text-primary hover:underline"
            >
              + Sheet
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {availableSheets.length === 0 ? (
              <div className="rounded-lg border border-dashed bg-muted/30 p-3 text-center text-xs text-muted-foreground">
                <p>Workbook chưa có sheet nào.</p>
                <button
                  type="button"
                  onClick={() => nav(`/sheets/new/edit?workbookId=${activeWorkbookId}`)}
                  className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  <Plus className="size-3.5" />
                  Tạo Sheet đầu tiên
                </button>
              </div>
            ) : (
              availableSheets.map((s) => (
                <div
                  key={s.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "sheet",
                      JSON.stringify({ id: s.id, name: s.name }),
                    );
                  }}
                  className="group relative cursor-grab rounded-lg border bg-white p-2.5 shadow-sm transition-all hover:border-ink hover:shadow"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <GripVertical className="size-3 shrink-0 text-muted-foreground" />
                      <BarChart3 className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate font-medium">{s.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddSheetTile(s)}
                      className="p-1 hover:text-primary"
                      title={`Thêm ${s.name} vào Dashboard`}
                      aria-label={`Thêm ${s.name} vào Dashboard`}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                  <div className="mt-1 pl-5 text-[10px] text-muted-foreground">
                    Biểu đồ: {s.chartType || "BAR"}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Đối tượng hỗ trợ
            </span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2">
            {[
              { type: "KPI" as const, label: "Thẻ KPI", icon: Hash },
              { type: "TEXT" as const, label: "Văn bản", icon: Type },
              { type: "FILTER" as const, label: "Bộ lọc chung", icon: SlidersHorizontal },
            ].map((obj) => {
              const Icon = obj.icon;
              return (
                <button
                  key={obj.type}
                  type="button"
                  onClick={() => handleAddObjectTile(obj.type, obj.label)}
                  className="flex items-center gap-2.5 rounded-lg border bg-white px-3 py-2.5 text-xs font-medium shadow-sm transition-all hover:border-ink hover:bg-muted/40"
                >
                  <Icon className="size-4 text-primary" />
                  <span>{obj.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Central Workspace: 12-Column Grid Canvas */}
        <main
          className="dot-grid flex min-w-0 flex-col items-center overflow-auto bg-muted/40 p-6"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const raw = e.dataTransfer.getData("sheet");
            if (!raw) return;
            try {
              const parsed = JSON.parse(raw) as { id: string; name: string };
              if (parsed?.name) {
                handleAddSheetTile(parsed);
                return;
              }
            } catch {
              // Plain sheet name string
            }
            handleAddSheetTile(raw);
          }}
        >
          {/* Save error alert */}
          {saveError && (
            <div
              role="alert"
              className="mb-4 flex w-full max-w-5xl items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700 shadow-sm"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* BUS-VIZ-08 Performance Warning */}
          {overTenObjects && (
            <div className="mb-4 flex w-full max-w-5xl items-center gap-2 rounded-lg border border-primary-border bg-primary-tint p-3 text-xs text-primary shadow-sm">
              <AlertCircle className="size-4 shrink-0" />
              <span>
                <strong>Cảnh báo BUS-VIZ-08:</strong> Dashboard có {tiles.length} đối tượng (vượt ngưỡng 10 đối tượng khuyến nghị). Điều này có thể làm chậm thời gian tải trang của người xem.
              </span>
            </div>
          )}

          {/* Canvas Sheet Area */}
          <div
            className={`min-h-[600px] rounded-xl border bg-white p-6 shadow-sm transition-all duration-300 ${
              device === "phone"
                ? "w-[380px]"
                : device === "tablet"
                  ? "w-[768px]"
                  : "w-full max-w-5xl"
            }`}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  {dashboardName || "Dashboard chưa đặt tên"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Lưới 12 cột · {tiles.length} đối tượng · Chế độ {device}
                </p>
                {description.trim() && (
                  <p className="mt-1 text-[11px] italic text-muted-foreground">
                    {description}
                  </p>
                )}
              </div>

              {crossFilter && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-tint px-3 py-1 text-xs font-medium text-primary">
                  <Filter className="size-3" />
                  <span>
                    Đang lọc chéo: {crossFilter.field} = {crossFilter.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCrossFilter(null)}
                    aria-label="Xóa lọc chéo"
                    className="ml-1 rounded-full p-0.5 hover:bg-primary/10"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              )}
            </div>

            {tiles.length === 0 ? (
              <div className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-8 text-center">
                <BarChart3 className="mb-3 size-10 text-muted-foreground/50" />
                <h3 className="text-sm font-semibold text-ink">Dashboard đang trống</h3>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  {availableSheets.length === 0
                    ? "Workbook chưa có sheet dữ liệu nào. Hãy bấm + Sheet ở thanh tab bên dưới để tạo biểu đồ đầu tiên."
                    : "Kéo thả sheet từ thanh bên trái hoặc bấm nút + để thêm biểu đồ và thẻ KPI vào dashboard."}
                </p>
                {availableSheets.length === 0 && (
                  <Button
                    className="mt-4"
                    variant="primary"
                    onClick={() => nav(`/sheets/new/edit?workbookId=${activeWorkbookId}`)}
                  >
                    <Plus className="size-4" />
                    Tạo Sheet mới
                  </Button>
                )}
              </div>
            ) : (
              <div
                className={`grid gap-4 ${
                  device === "phone"
                    ? "grid-cols-1"
                    : device === "tablet"
                      ? "grid-cols-6"
                      : "grid-cols-12"
                }`}
              >
                {tiles.map((tile) => {
                  const colSpan =
                    device === "phone"
                      ? "col-span-1"
                      : device === "tablet"
                        ? tile.width >= 6
                          ? "col-span-6"
                          : "col-span-3"
                        : `col-span-${tile.width}`;

                  const linkedSheet = tile.sheetId ? sheetMap.get(tile.sheetId) : undefined;
                  const sheetConfig = toSheetChartConfig(linkedSheet);
                  const isSheetTile = tile.tileType === "SHEET";

                  return (
                    <div
                      key={tile.id}
                      style={{
                        gridColumn:
                          device === "desktop"
                            ? `span ${tile.width} / span ${tile.width}`
                            : undefined,
                      }}
                      className={`group relative min-w-0 overflow-hidden rounded-lg border bg-white p-4 shadow-sm transition-all hover:border-ink ${colSpan}`}
                    >
                      {/* Tile Header & Mini Toolbar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                        <div
                          className="max-w-[200px] truncate text-xs font-semibold"
                          title={tile.title}
                        >
                          {tile.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {isSheetTile && (
                            <button
                              type="button"
                              aria-label="Use as Filter"
                              aria-pressed={Boolean(tile.useAsFilter)}
                              onClick={() => handleToggleUseAsFilter(tile.id)}
                              title="Dùng làm bộ lọc chéo (Use as Filter)"
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                tile.useAsFilter
                                  ? "bg-primary text-white"
                                  : "bg-muted text-muted-foreground hover:text-ink"
                              }`}
                            >
                              <Filter className="size-3" />
                              <span>Lọc chéo</span>
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 rounded bg-muted/60 p-0.5">
                            {QUICK_WIDTHS.map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => handleSetWidth(tile.id, w)}
                                title={`Độ rộng ${w}/12 cột`}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  tile.width === w
                                    ? "bg-white text-primary shadow-sm"
                                    : "text-muted-foreground hover:text-ink"
                                }`}
                              >
                                {w}
                              </button>
                            ))}
                          </div>

                          {isSheetTile && tile.sheetId && (
                            <button
                              type="button"
                              onClick={() =>
                                nav(`/sheets/${tile.sheetId}/edit?workbookId=${activeWorkbookId}`)
                              }
                              className="p-1 text-muted-foreground hover:text-primary"
                              title="Mở Sheet để chỉnh sửa"
                              aria-label="Mở Sheet để chỉnh sửa"
                            >
                              <ExternalLink className="size-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDuplicateTile(tile)}
                            className="p-1 text-muted-foreground hover:text-primary"
                            title="Nhân bản"
                            aria-label="Nhân bản"
                          >
                            <Copy className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTile(tile.id)}
                            className="p-1 text-muted-foreground hover:text-red-600"
                            title="Xóa"
                            aria-label="Xóa"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Tile Body */}
                      <div className="mt-3 w-full min-w-0">
                        {isSheetTile ? (
                          <SheetChartRenderer
                            rows={datasetRows}
                            config={sheetConfig}
                            crossFilter={
                              crossFilter && crossFilter.sourceTileId !== tile.id
                                ? crossFilter
                                : null
                            }
                            globalFilters={globalFilters}
                            onMarkClick={
                              tile.useAsFilter
                                ? (field, value) => handleMarkClick(tile.id, field, value)
                                : undefined
                            }
                            compact
                            height={190}
                          />
                        ) : tile.tileType === "KPI" ? (
                          <KpiTileBody
                            tile={tile}
                            measureColumns={measureColumns}
                            rows={filteredRowsForObjects}
                            onUpdateConfig={(patch) => handleUpdateTileConfig(tile.id, patch)}
                          />
                        ) : tile.tileType === "TEXT" ? (
                          <Textarea
                            className="h-28 font-sans text-xs"
                            value={tile.content ?? ""}
                            onChange={(e) => handleTileContentChange(tile.id, e.target.value)}
                            placeholder="Nhập văn bản mô tả..."
                          />
                        ) : tile.tileType === "FILTER" ? (
                          <GlobalFilterTileBody
                            tile={tile}
                            dimensionColumns={dimensionColumns}
                            rows={datasetRows}
                            globalFilters={globalFilters}
                            onUpdateConfig={(patch) => handleUpdateTileConfig(tile.id, patch)}
                            onChangeFilterValue={(field, value) =>
                              setGlobalFilters((prev) => {
                                const next = { ...prev };
                                if (!value) {
                                  delete next[field];
                                } else {
                                  next[field] = value;
                                }
                                return next;
                              })
                            }
                            onClearFilterField={(oldField) =>
                              setGlobalFilters((prev) => {
                                if (!(oldField in prev)) return prev;
                                const next = { ...prev };
                                delete next[oldField];
                                return next;
                              })
                            }
                          />
                        ) : (
                          <div className="flex h-28 items-center justify-center rounded border border-dashed text-xs text-muted-foreground">
                            {tile.title} ({tile.tileType})
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>

        {/* Right Sidebar: Dashboard Properties & Device Preview */}
        <aside className="overflow-y-auto border-l bg-white p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">Thuộc tính Dashboard</div>
            {savedDashboards.length > 0 && (
              <button
                type="button"
                onClick={handleStartNewDashboard}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                + Tạo mới
              </button>
            )}
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <Label>Workbook nguồn dữ liệu</Label>
              <Select
                aria-label="Chọn Workbook"
                className="w-full text-xs"
                value={activeWorkbookId}
                onChange={(e) => void handleSwitchWorkbook(e.target.value)}
              >
                {workbooks.length === 0 ? (
                  <option value={activeWorkbookId}>Workbook mặc định</option>
                ) : (
                  <>
                    {!workbooks.some((wb) => wb.id === activeWorkbookId) && (
                      <option value={activeWorkbookId}>Workbook hiện tại</option>
                    )}
                    {workbooks.map((wb) => (
                      <option key={wb.id} value={wb.id}>
                        {wb.name}
                      </option>
                    ))}
                  </>
                )}
              </Select>
            </div>

            {savedDashboards.length > 0 && (
              <div>
                <Label>Dashboard đã lưu</Label>
                <Select
                  className="w-full text-xs"
                  value={savedDashboardId ?? "__new__"}
                  onChange={(e) => {
                    if (e.target.value === "__new__") {
                      handleStartNewDashboard();
                      return;
                    }
                    const found = savedDashboards.find((d) => d.id === e.target.value);
                    if (found) applyDashboardToState(found);
                  }}
                >
                  <option value="__new__">-- Tạo dashboard mới --</option>
                  {savedDashboards.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <Label required>Tên dashboard</Label>
              <Input
                value={dashboardName}
                onChange={(e) => {
                  pushHistory();
                  setDashboardName(e.target.value);
                  if (saveError) setSaveError(null);
                }}
                placeholder="Nhập tên dashboard..."
              />
            </div>

            <div>
              <Label>Kích thước canvas</Label>
              <Select
                className="w-full text-xs"
                value={sizeMode}
                onChange={(e) => {
                  pushHistory();
                  setSizeMode(e.target.value);
                }}
              >
                <option value="AUTOMATIC">Tự động thích ứng (Automatic)</option>
                <option value="FIXED">Cố định (Fixed 1366 × 768)</option>
                <option value="RANGE">Phạm vi co giãn (Range)</option>
              </Select>
            </div>

            <div>
              <Label>Tiêu đề / Chú thích nguồn</Label>
              <Textarea
                value={description}
                onChange={(e) => {
                  pushHistory();
                  setDescription(e.target.value);
                }}
                maxLength={500}
                placeholder="Nhập chú thích nguồn dữ liệu (tối đa 500 ký tự)..."
                className="text-xs"
              />
            </div>

            <div className="border-t pt-4">
              <Label>Thiết bị xem trước (Device Preview)</Label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[
                  { id: "desktop", label: "Desktop", icon: Monitor },
                  { id: "tablet", label: "Tablet", icon: Tablet },
                  { id: "phone", label: "Phone", icon: Smartphone },
                ].map((item) => {
                  const Icon = item.icon;
                  const isSelected = device === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDevice(item.id as typeof device)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg border p-2.5 text-[11px] transition-colors ${
                        isSelected
                          ? "border-primary bg-primary-tint font-semibold text-primary"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      <Icon className="size-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t pt-4">
              <Button
                className="w-full text-xs"
                onClick={() => {
                  setDrawerTab("actions");
                  setDrawerOpen(true);
                }}
              >
                <MousePointerClick className="size-4" />
                Cấu hình tương tác
              </Button>
              <Button
                className="w-full text-xs"
                onClick={() => {
                  setDrawerTab("tooltip");
                  setDrawerOpen(true);
                }}
              >
                <Type className="size-4" />
                Chỉnh sửa Tooltip
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <div className="m-6 rounded-xl border border-primary-border bg-primary-tint p-6 text-center md:hidden">
        Vui lòng dùng máy tính để chỉnh sửa và thiết kế dashboard
      </div>

      {/* Tableau-style Workbook Bottom Tabs */}
      <WorkbookBottomTabs
        workbookId={activeWorkbookId}
        activeTab={{ kind: "DASHBOARD", id: savedDashboardId ?? "new" }}
        sheets={availableSheets.map((s) => ({ id: s.id, name: s.name }))}
        dashboards={savedDashboards.map((d) => ({ id: d.id, name: d.name }))}
        onSelectTab={(tab) => {
          if (tab.kind === "DATASOURCE") {
            nav(`/datasources/${activeWorkbookId}/model`);
            return;
          }
          if (tab.kind === "SHEET" && tab.id) {
            nav(`/sheets/${tab.id}/edit?workbookId=${activeWorkbookId}`);
            return;
          }
          if (tab.kind === "DASHBOARD" && tab.id) {
            const found = savedDashboards.find((d) => d.id === tab.id);
            if (found) applyDashboardToState(found);
            nav(`/dashboards/${tab.id}/design`);
          }
        }}
        onCreateSheet={() => nav(`/sheets/new/edit?workbookId=${activeWorkbookId}`)}
        onCreateDashboard={handleStartNewDashboard}
      />

      {/* UC18 Actions & Tooltip Drawer */}
      <ActionsDrawer
        key={`${drawerOpen}-${drawerTab}`}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        sheets={
          activeSheetNames.length > 0
            ? activeSheetNames
            : availableSheets.map((s) => s.name)
        }
        availableSheets={availableSheets.map((s) => ({ id: s.id, name: s.name }))}
        actions={actions}
        onActionsChange={handleActionsChange}
        workbookId={activeWorkbookId}
        dashboardId={savedDashboardId}
        initialTab={drawerTab}
      />
    </div>
  );
}

function KpiTileBody({
  tile,
  measureColumns,
  rows,
  onUpdateConfig,
}: {
  tile: DashboardTileDto;
  measureColumns: WorkbookColumnSchema[];
  rows: Array<Record<string, unknown>>;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
}) {
  const selectedMeasure =
    (typeof tile.config?.measure === "string" && tile.config.measure) ||
    measureColumns[0]?.name ||
    "";
  const rawAgg = String(tile.config?.aggregation ?? "SUM").toUpperCase();
  const aggregation: AggregationType = AGGREGATION_OPTIONS.includes(rawAgg as AggregationType)
    ? (rawAgg as AggregationType)
    : "SUM";

  const value = computeOverallMeasureValue(rows, selectedMeasure, aggregation);

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3">
      <div className="grid grid-cols-2 gap-2">
        <Select
          aria-label="Chỉ số KPI"
          className="text-xs"
          value={selectedMeasure}
          onChange={(e) => onUpdateConfig({ measure: e.target.value })}
        >
          {measureColumns.length === 0 ? (
            <option value="">Chưa có Measure</option>
          ) : (
            measureColumns.map((col) => (
              <option key={col.name} value={col.name}>
                {col.name}
              </option>
            ))
          )}
        </Select>
        <Select
          aria-label="Hàm tổng hợp KPI"
          className="text-xs"
          value={aggregation}
          onChange={(e) => onUpdateConfig({ aggregation: e.target.value })}
        >
          {AGGREGATION_OPTIONS.map((agg) => (
            <option key={agg} value={agg}>
              {agg}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {aggregation}({selectedMeasure || "—"})
        </div>
        <div className="mt-1 text-2xl font-bold text-ink" data-testid={`kpi-value-${tile.id}`}>
          {selectedMeasure ? formatFullNumber(value) : "—"}
        </div>
      </div>
    </div>
  );
}

function GlobalFilterTileBody({
  tile,
  dimensionColumns,
  rows,
  globalFilters,
  onUpdateConfig,
  onChangeFilterValue,
  onClearFilterField,
}: {
  tile: DashboardTileDto;
  dimensionColumns: WorkbookColumnSchema[];
  rows: Array<Record<string, unknown>>;
  globalFilters: Record<string, string>;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
  onChangeFilterValue: (field: string, value: string) => void;
  onClearFilterField: (field: string) => void;
}) {
  const selectedField =
    (typeof tile.config?.field === "string" && tile.config.field) ||
    dimensionColumns[0]?.name ||
    "";

  const uniqueValues = useMemo(() => {
    if (!selectedField) return [];
    const set = new Set<string>();
    for (const r of rows) {
      const val = r[selectedField];
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        set.add(String(val));
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows, selectedField]);

  const activeValue = selectedField ? globalFilters[selectedField] ?? "" : "";

  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
      <div>
        <Label>Trường lọc (Dimension)</Label>
        <Select
          aria-label="Trường bộ lọc chung"
          className="mt-1 w-full text-xs"
          value={selectedField}
          onChange={(e) => {
            const nextField = e.target.value;
            if (selectedField && selectedField !== nextField) {
              onClearFilterField(selectedField);
            }
            onUpdateConfig({ field: nextField });
          }}
        >
          {dimensionColumns.length === 0 ? (
            <option value="">Chưa có Dimension</option>
          ) : (
            dimensionColumns.map((col) => (
              <option key={col.name} value={col.name}>
                {col.name}
              </option>
            ))
          )}
        </Select>
      </div>
      <div>
        <Label>Giá trị lọc</Label>
        <Select
          aria-label="Giá trị bộ lọc chung"
          className="mt-1 w-full text-xs"
          value={activeValue}
          onChange={(e) => {
            if (selectedField) {
              onChangeFilterValue(selectedField, e.target.value);
            }
          }}
        >
          <option value="">Tất cả</option>
          {uniqueValues.map((val) => (
            <option key={val} value={val}>
              {val}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
