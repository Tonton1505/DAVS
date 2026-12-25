import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BellRing,
  Bookmark,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Filter,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  MousePointerClick,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Undo2,
  X,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartCard from "../../components/ui/ChartCard";
import { Button, Card, Input, Label, PageHeader, Select } from "../../components/ui";
import SplitScreen from "../../components/split-screen/SplitScreen";
import SheetChartRenderer, { type CrossFilterState } from "../../components/viz/SheetChartRenderer";
import WorkbookBottomTabs from "../../components/viz/WorkbookBottomTabs";
import { useAuthStore } from "../../stores/auth.store";
import { roleCan } from "../../common/permission-config/role-permissions";
import ExportDialog from "./dialogs/ExportDialog";
import ShareDialog from "./dialogs/ShareDialog";
import CommentsPanel from "./dialogs/CommentsPanel";
import CustomViewsModal from "./dialogs/CustomViewsModal";
import SaveAsWorkbookModal from "./dialogs/SaveAsWorkbookModal";
import KpiAlertsDialog from "./dialogs/KpiAlertsDialog";
import {
  dashboardService,
  type DashboardViewDto,
  type DashboardViewSheetDto,
  type DashboardViewTileDto,
} from "../../services/dashboard.service";
import { customViewService, type CustomViewDto } from "../../services/custom-view.service";
import { portalService, type PortalResourceType } from "../../services/portal.service";
import { workbookService } from "../../services/workbook.service";
import {
  DEFAULT_WORKBOOK_ID,
  vizService,
  type DashboardActionDto,
  type DashboardDto,
  type SheetDto,
  type TooltipConfigDto,
} from "../../services/viz.service";
import { TOOLTIP_STORAGE_PREFIX } from "../creator/ActionsDrawer";
import { useUIStore } from "../../stores/ui.store";
import { extractApiError } from "../../lib/api/error";
import {
  computeKpiTileMetric,
  extractDistinctFilterValues,
  getTileColSpanClass,
  normalizeTileConfig,
  parseSheetConfig,
  sortTilesByLayout,
} from "./dashboard-view-utils";

const months = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
const base = [82, 96, 105, 118, 126, 138, 148, 156, 172, 188, 205, 240];
const products = [
  "Laptop Pro",
  "Điện thoại X",
  "Màn hình 4K",
  "Tai nghe Air",
  "Máy tính bảng",
  "Đồng hồ S",
  "Camera Mini",
  "Loa Studio",
  "Bàn phím Cơ",
  "Chuột Pro",
];

const DEFAULT_DASHBOARD_ID = "00000000-0000-0000-0000-000000000501";
const DEFAULT_Q4_SAMPLE_WORKBOOK_ID = "00000000-0000-0000-0000-000000000401";
const REGION_COLORS: Record<string, string> = {
  "Miền Bắc": "#C62828",
  "Miền Trung": "#1D4ED8",
  "Miền Nam": "#0F766E",
};

interface FilterSnapshot {
  region: string;
  top: number;
  selected: number | null;
  tabularCategory: string;
  tabularSearch: string;
  crossFilter: CrossFilterState | null;
  globalFilters: Record<string, string>;
}

export default function DashboardViewPage() {
  const { id } = useParams<{ id: string }>();
  const activeDashboardId = id || DEFAULT_DASHBOARD_ID;

  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const toast = useUIStore((s) => s.toast);
  const viewerContainerRef = useRef<HTMLDivElement>(null);

  const [dashboardView, setDashboardView] = useState<DashboardViewDto | null>(null);
  const [queriedRows, setQueriedRows] = useState<Record<string, unknown>[] | null>(null);
  const [allowedRegionsState, setAllowedRegionsState] = useState<{
    dashboardId: string;
    regions: string[];
  } | null>(null);
  const [rlsInitialLoadedForId, setRlsInitialLoadedForId] = useState<string | null>(null);
  const [datasetState, setDatasetState] = useState<{
    workbookId: string;
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [fetchedDashboards, setFetchedDashboards] = useState<DashboardDto[]>([]);
  const [fetchedSheets, setFetchedSheets] = useState<SheetDto[]>([]);
  const [dashboardActions, setDashboardActions] = useState<DashboardActionDto[]>([]);
  const [highlightedActionName, setHighlightedActionName] = useState<string | null>(null);
  const [loadedDashboardId, setLoadedDashboardId] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [customViews, setCustomViews] = useState<CustomViewDto[]>([]);
  const [activeCustomView, setActiveCustomView] = useState<CustomViewDto | null>(null);

  // Tableau Viewer interactive states (5.2.4) — scoped by dashboardId so route switches never leak stale filters
  const [scopedCrossFilter, setScopedCrossFilter] = useState<{
    dashboardId: string;
    value: CrossFilterState | null;
  }>({ dashboardId: activeDashboardId, value: null });
  const [scopedGlobalFilters, setScopedGlobalFilters] = useState<{
    dashboardId: string;
    value: Record<string, string>;
  }>({ dashboardId: activeDashboardId, value: {} });
  const [activeSheetSelection, setActiveSheetSelection] = useState<{
    dashboardId: string;
    sheetId: string | null;
  }>({ dashboardId: activeDashboardId, sheetId: null });
  const [favoriteOverride, setFavoriteOverride] = useState<{
    dashboardId: string;
    favorited: boolean;
  } | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const crossFilter =
    scopedCrossFilter.dashboardId === activeDashboardId ? scopedCrossFilter.value : null;
  const globalFilters = useMemo(
    () => (scopedGlobalFilters.dashboardId === activeDashboardId ? scopedGlobalFilters.value : {}),
    [scopedGlobalFilters, activeDashboardId],
  );

  const setCrossFilter = useCallback(
    (
      updater:
        CrossFilterState | null | ((prev: CrossFilterState | null) => CrossFilterState | null),
    ) => {
      setScopedCrossFilter((prev) => {
        const current = prev.dashboardId === activeDashboardId ? prev.value : null;
        const next = typeof updater === "function" ? updater(current) : updater;
        return { dashboardId: activeDashboardId, value: next };
      });
    },
    [activeDashboardId],
  );

  const setGlobalFilters = useCallback(
    (
      updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>),
    ) => {
      setScopedGlobalFilters((prev) => {
        const current = prev.dashboardId === activeDashboardId ? prev.value : {};
        const next = typeof updater === "function" ? updater(current) : updater;
        return { dashboardId: activeDashboardId, value: next };
      });
    },
    [activeDashboardId],
  );

  // Legacy sample & tabular fallback states
  const [region, setRegion] = useState("Tất cả vùng");
  const [top, setTop] = useState(10);
  const [selected, setSelected] = useState<number | null>(null);
  const [tabularCategory, setTabularCategory] = useState("ALL");
  const [tabularSearch, setTabularSearch] = useState("");
  const [filterHistory, setFilterHistory] = useState<FilterSnapshot[]>([]);
  const [loading, setLoading] = useState(false);

  const canFilter = dashboardView?.canFilter !== false;
  const canInteract = dashboardView?.canInteract !== false;
  const canDesignInStudio = Boolean(role && roleCan(role, "UC15"));

  const isFavorite =
    favoriteOverride?.dashboardId === activeDashboardId
      ? favoriteOverride.favorited
      : Boolean(dashboardView?.isFavorite);

  const activeSheetId =
    activeSheetSelection.dashboardId === activeDashboardId ? activeSheetSelection.sheetId : null;

  const pushFilterSnapshot = useCallback(() => {
    setFilterHistory((prev) => [
      ...prev.slice(-19),
      {
        region,
        top,
        selected,
        tabularCategory,
        tabularSearch,
        crossFilter,
        globalFilters: { ...globalFilters },
      },
    ]);
  }, [region, top, selected, tabularCategory, tabularSearch, crossFilter, globalFilters]);

  const handleResetFilters = useCallback(() => {
    if (!canFilter) return;
    pushFilterSnapshot();
    setSelected(null);
    setRegion("Tất cả vùng");
    setTop(10);
    setTabularCategory("ALL");
    setTabularSearch("");
    setCrossFilter(null);
    setGlobalFilters({});
    setActiveCustomView(null);
  }, [canFilter, pushFilterSnapshot, setCrossFilter, setGlobalFilters]);

  const handleUndoFilters = useCallback(() => {
    if (!canFilter) return;
    setFilterHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRegion(last.region);
      setTop(last.top);
      setSelected(last.selected);
      setTabularCategory(last.tabularCategory);
      setTabularSearch(last.tabularSearch);
      setCrossFilter(last.crossFilter);
      setGlobalFilters(last.globalFilters);
      return prev.slice(0, -1);
    });
  }, [canFilter, setCrossFilter, setGlobalFilters]);

  const handleCrossFilterMarkClick = useCallback(
    (sourceTileId: string, field: string, value: string) => {
      if (!canFilter || !canInteract || !field) return;
      pushFilterSnapshot();
      setCrossFilter((prev) => {
        if (
          prev &&
          prev.field === field &&
          prev.value === value &&
          prev.sourceTileId === sourceTileId
        ) {
          return null;
        }
        return { field, value, sourceTileId };
      });
    },
    [canFilter, canInteract, pushFilterSnapshot, setCrossFilter],
  );

  const handleClearCrossFilter = useCallback(() => {
    if (!canFilter) return;
    pushFilterSnapshot();
    setCrossFilter(null);
  }, [canFilter, pushFilterSnapshot, setCrossFilter]);

  const handleGlobalFilterChange = useCallback(
    (field: string, value: string) => {
      if (!canFilter || !field) return;
      pushFilterSnapshot();
      setGlobalFilters((prev) => {
        const next = { ...prev };
        if (!value || value === "ALL") {
          delete next[field];
        } else {
          next[field] = value;
        }
        return next;
      });
    },
    [canFilter, pushFilterSnapshot, setGlobalFilters],
  );

  // Modals & Panels
  const [share, setShare] = useState(false);
  const [exp, setExp] = useState(false);
  const [comments, setComments] = useState(false);
  const [customViewsOpen, setCustomViewsOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const applyCustomView = useCallback(
    (cv: CustomViewDto) => {
      setActiveCustomView(cv);
      if (cv.filters) {
        if (cv.filters.region) {
          setRegion(String(cv.filters.region));
        }
        if (cv.filters.crossFilter && typeof cv.filters.crossFilter === "object") {
          const cf = cv.filters.crossFilter as Record<string, unknown>;
          if (typeof cf.field === "string" && typeof cf.value === "string") {
            setCrossFilter({
              field: cf.field,
              value: cf.value,
              sourceTileId: typeof cf.sourceTileId === "string" ? cf.sourceTileId : "custom-view",
            });
          }
        }
        if (cv.filters.globalFilters && typeof cv.filters.globalFilters === "object") {
          const nextGlobal: Record<string, string> = {};
          for (const [k, v] of Object.entries(
            cv.filters.globalFilters as Record<string, unknown>,
          )) {
            if (v != null && String(v).trim() !== "" && String(v) !== "ALL") {
              nextGlobal[k] = String(v);
            }
          }
          setGlobalFilters(nextGlobal);
        }
      }
      if (cv.parameters && cv.parameters.top) {
        setTop(Number(cv.parameters.top));
      }
      setLoading(true);
      setTimeout(() => setLoading(false), 300);
    },
    [setCrossFilter, setGlobalFilters],
  );

  const refreshDashboardData = useCallback(async () => {
    setRefreshing(true);
    try {
      const view = await dashboardService.getView(activeDashboardId);
      setDashboardView(view);
      setViewError(null);
      setLoadedDashboardId(activeDashboardId);
      if (typeof view.isFavorite === "boolean") {
        setFavoriteOverride({ dashboardId: activeDashboardId, favorited: view.isFavorite });
      }
      const targetWorkbookId = view.workbookId;
      if (targetWorkbookId && typeof workbookService.getDataset === "function") {
        try {
          const dataset = await workbookService.getDataset(targetWorkbookId);
          if (dataset && Array.isArray(dataset.rows)) {
            setDatasetState({ workbookId: targetWorkbookId, rows: dataset.rows });
          }
        } catch {
          // keep previous dataset or fallback
        }
      }
      try {
        const views = await customViewService.list(activeDashboardId);
        setCustomViews(views);
      } catch {
        // ignore custom views refresh error
      }
      if (targetWorkbookId && typeof vizService.getDashboards === "function") {
        try {
          const list = await vizService.getDashboards(targetWorkbookId);
          if (Array.isArray(list)) {
            setFetchedDashboards(list);
          }
        } catch {
          // ignore
        }
      }
      if (
        targetWorkbookId &&
        activeDashboardId !== DEFAULT_DASHBOARD_ID &&
        typeof vizService.getSheets === "function"
      ) {
        try {
          const list = await vizService.getSheets(targetWorkbookId);
          if (Array.isArray(list)) {
            setFetchedSheets(list);
          }
        } catch {
          // ignore
        }
      }
      toast("Đã làm mới dữ liệu dashboard");
    } catch (err: unknown) {
      const apiErr = extractApiError(err);
      toast(apiErr?.message || "Không thể làm mới dữ liệu dashboard.", "error");
    } finally {
      setRefreshing(false);
    }
  }, [activeDashboardId, toast]);

  // Real Favorite Toggle (Contract B: POST /api/v1/favorites/toggle)
  const handleToggleFavorite = useCallback(async () => {
    if (favoriteBusy) return;
    const resourceId = dashboardView?.id || activeDashboardId;
    const resourceType: PortalResourceType =
      dashboardView?.workbookId && dashboardView.id === dashboardView.workbookId
        ? "WORKBOOK"
        : "DASHBOARD";
    setFavoriteBusy(true);
    try {
      const res = await portalService.toggleFavorite(resourceType, resourceId);
      const nextFav = Boolean(res?.favorited);
      setFavoriteOverride({ dashboardId: activeDashboardId, favorited: nextFav });
      toast(nextFav ? "Đã thêm vào Yêu thích" : "Đã bỏ khỏi Yêu thích");
    } catch (err: unknown) {
      const apiErr = extractApiError(err);
      toast(apiErr?.message || "Không thể cập nhật trạng thái Yêu thích.", "error");
    } finally {
      setFavoriteBusy(false);
    }
  }, [activeDashboardId, dashboardView, favoriteBusy, toast]);

  // Real Full Screen toggle (Browser Fullscreen API + overlay fallback + Escape)
  const handleToggleFullScreen = useCallback(() => {
    setIsFullScreen((prev) => {
      const next = !prev;
      try {
        if (next) {
          const el = viewerContainerRef.current;
          if (el && typeof el.requestFullscreen === "function" && !document.fullscreenElement) {
            void el.requestFullscreen().catch(() => {});
          }
        } else if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {
        // fallback overlay still works in headless / JSDOM environments
      }
      window.setTimeout(() => window.dispatchEvent(new Event("resize")), 80);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isFullScreen) {
        setIsFullScreen(false);
        window.setTimeout(() => window.dispatchEvent(new Event("resize")), 80);
      }
    };
    const onFullScreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullScreen(false);
        window.setTimeout(() => window.dispatchEvent(new Event("resize")), 80);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullScreenChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullScreenChange);
    };
  }, [isFullScreen]);

  // Main view + custom views loader
  useEffect(() => {
    let ignore = false;

    dashboardService
      .getView(activeDashboardId)
      .then((view) => {
        if (!ignore) {
          setDashboardView(view);
          setViewError(null);
          setLoadedDashboardId(activeDashboardId);
          if (typeof view.isFavorite === "boolean") {
            setFavoriteOverride({ dashboardId: activeDashboardId, favorited: view.isFavorite });
          }
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          const status =
            err && typeof err === "object" && "response" in err
              ? (err as { response?: { status?: number } }).response?.status
              : undefined;
          const apiError = extractApiError(err);
          if (status === 403 || apiError?.code === "ERR-PRJ-03") {
            setDashboardView(null);
            setViewError(apiError?.message || "Bạn không có quyền xem dashboard này.");
            setLoadedDashboardId(activeDashboardId);
            return;
          }
          if (activeDashboardId === DEFAULT_DASHBOARD_ID) {
            setDashboardView({
              id: activeDashboardId,
              workbookId: "00000000-0000-0000-0000-000000000201",
              workbookName: "Báo cáo bán hàng Q4",
              name: "Tổng quan kinh doanh",
              description: "Báo cáo bán hàng công ty",
              definition: "{}",
              dataAsOf: new Date().toISOString(),
              canView: true,
              canInteract: true,
              canFilter: true,
              canDownload: true,
              canComment: true,
              canWebEdit: role === "creator" || role === "admin",
            });
            setViewError(null);
          } else {
            setDashboardView(null);
            const message =
              apiError?.message ||
              (err instanceof Error && err.message
                ? err.message
                : "Không thể tải dữ liệu biểu đồ của tài liệu này.");
            setViewError(message);
          }
          setLoadedDashboardId(activeDashboardId);
        }
      });

    customViewService
      .list(activeDashboardId)
      .then((views) => {
        if (!ignore) {
          setCustomViews(views);
          const defaultView = views.find((v) => v.isDefault);
          if (defaultView) {
            applyCustomView(defaultView);
          }
        }
      })
      .catch(() => {
        if (!ignore) setCustomViews([]);
      });

    return () => {
      ignore = true;
    };
  }, [activeDashboardId, role, applyCustomView, reloadNonce]);

  // Fallback favorite sync if backend did not include `isFavorite` on `/view`
  useEffect(() => {
    if (!dashboardView || typeof dashboardView.isFavorite === "boolean") return;
    if (typeof portalService.listFavorites !== "function") return;
    let ignore = false;
    const targetId = dashboardView.id || activeDashboardId;
    portalService
      .listFavorites()
      .then((items) => {
        if (ignore || !Array.isArray(items)) return;
        const found = items.some((item) => item.resourceId === targetId);
        if (found) {
          setFavoriteOverride({ dashboardId: activeDashboardId, favorited: true });
        }
      })
      .catch(() => {
        // non-fatal when offline or unmocked
      });
    return () => {
      ignore = true;
    };
  }, [activeDashboardId, dashboardView]);

  // Load Contract A dataset for live tiles / sheets
  const resolvedWorkbookId = dashboardView?.workbookId || "";
  const hasPayloadTilesOrSheets = Boolean(
    (Array.isArray(dashboardView?.tiles) && dashboardView.tiles.length > 0) ||
    (Array.isArray(dashboardView?.sheets) && dashboardView.sheets.length > 0),
  );

  const isDefaultQ4SampleTarget =
    activeDashboardId === DEFAULT_DASHBOARD_ID ||
    activeDashboardId === DEFAULT_Q4_SAMPLE_WORKBOOK_ID ||
    dashboardView?.id === DEFAULT_DASHBOARD_ID;

  useEffect(() => {
    if (!resolvedWorkbookId) return;
    if (isDefaultQ4SampleTarget && !hasPayloadTilesOrSheets) {
      return;
    }
    if (typeof workbookService.getDataset !== "function") return;
    let ignore = false;
    workbookService
      .getDataset(resolvedWorkbookId)
      .then((dataset) => {
        if (!ignore && dataset && Array.isArray(dataset.rows)) {
          setDatasetState({ workbookId: resolvedWorkbookId, rows: dataset.rows });
        }
      })
      .catch(() => {
        // keep parsedDef.sampleRows fallback if dataset endpoint is unavailable
      });
    return () => {
      ignore = true;
    };
  }, [resolvedWorkbookId, isDefaultQ4SampleTarget, hasPayloadTilesOrSheets, reloadNonce]);

  // Query RLS-filtered data from /api/v1/dashboards/query (BUS-VIZ-15, NFR-SEC-04)
  const hasQueryFn = typeof dashboardService.query === "function";
  const effectiveQueryDashboardId = isDefaultQ4SampleTarget
    ? dashboardView?.id || DEFAULT_DASHBOARD_ID
    : "";
  useEffect(() => {
    if (!effectiveQueryDashboardId || !hasQueryFn) return;
    let ignore = false;
    Promise.resolve(
      dashboardService.query({
        dashboardId: effectiveQueryDashboardId,
        filters: { region },
        parameters: { topProducts: top, top },
      }),
    )
      .then((res) => {
        if (!ignore && res && Array.isArray(res.data)) {
          setQueriedRows(res.data);
          if (region === "Tất cả vùng") {
            const regs = Array.from(
              new Set(
                res.data
                  .map((r) => String(r.region ?? r.Vung ?? ""))
                  .filter((r) => Boolean(r) && r !== "Tất cả vùng"),
              ),
            );
            setAllowedRegionsState({ dashboardId: activeDashboardId, regions: regs });
          }
        }
      })
      .catch(() => {
        // Keep previous or fallback data if offline/mocked without query result
      })
      .finally(() => {
        if (!ignore) {
          setRlsInitialLoadedForId(activeDashboardId);
        }
      });
    return () => {
      ignore = true;
    };
  }, [effectiveQueryDashboardId, hasQueryFn, activeDashboardId, region, top, reloadNonce]);

  const customTooltip = useMemo<TooltipConfigDto | null>(() => {
    const wbId = dashboardView?.workbookId || DEFAULT_WORKBOOK_ID;
    try {
      const rawTip = localStorage.getItem(`${TOOLTIP_STORAGE_PREFIX}${wbId}`);
      if (rawTip) {
        return JSON.parse(rawTip) as TooltipConfigDto;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  }, [dashboardView?.workbookId]);

  // Load UC18 configured interactive actions & fallback Viz dashboards/sheets
  useEffect(() => {
    let ignore = false;
    const wbId = dashboardView?.workbookId || DEFAULT_WORKBOOK_ID;

    if (typeof vizService.getDashboards === "function") {
      vizService
        .getDashboards(wbId)
        .then((list) => {
          if (ignore || !Array.isArray(list) || list.length === 0) return;
          setFetchedDashboards(list);
          const match =
            list.find((d) => d.id === activeDashboardId) ??
            [...list].sort(
              (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
            )[0];
          if (match && Array.isArray(match.actions)) {
            setDashboardActions(match.actions);
          }
        })
        .catch(() => {
          // ignore if offline or mocked
        });
    }

    if (
      dashboardView?.workbookId &&
      activeDashboardId !== DEFAULT_DASHBOARD_ID &&
      typeof vizService.getSheets === "function"
    ) {
      vizService
        .getSheets(dashboardView.workbookId)
        .then((list) => {
          if (!ignore && Array.isArray(list)) {
            setFetchedSheets(list);
          }
        })
        .catch(() => {
          // ignore if offline or mocked
        });
    }

    return () => {
      ignore = true;
    };
  }, [activeDashboardId, dashboardView?.workbookId, reloadNonce]);

  const rawDef = dashboardView?.definition;
  const parsedDef = useMemo(() => {
    if (!rawDef) return null;
    try {
      const obj = JSON.parse(rawDef) as {
        fileName?: string;
        extension?: string;
        sizeBytes?: number;
        previewType?: "TABULAR" | "TABLEAU" | "FILE";
        columns?: string[];
        totalRows?: number;
        sampleRows?: Array<Record<string, unknown>>;
        labelColumn?: string;
        metricColumn?: string;
        primarySeries?: Array<{ name: string; value: number }>;
        secondaryLabelColumn?: string;
        secondarySeries?: Array<{ name: string; value: number }>;
        sheets?: string[];
        dashboards?: string[];
        datasources?: string[];
      };
      return obj && (obj.previewType || obj.fileName) ? obj : null;
    } catch {
      return null;
    }
  }, [rawDef]);

  const isDefaultSampleDashboard =
    activeDashboardId === DEFAULT_DASHBOARD_ID ||
    activeDashboardId === DEFAULT_Q4_SAMPLE_WORKBOOK_ID ||
    dashboardView?.id === DEFAULT_DASHBOARD_ID;

  // Resolve Contract B tiles, sheets, actions, and rows (with Viz API fallback)
  const effectiveTiles = useMemo<DashboardViewTileDto[]>(() => {
    if (Array.isArray(dashboardView?.tiles) && dashboardView.tiles.length > 0) {
      return sortTilesByLayout(dashboardView.tiles);
    }
    if (!isDefaultSampleDashboard && fetchedDashboards.length > 0) {
      const matched =
        fetchedDashboards.find((d) => d.id === activeDashboardId) ??
        fetchedDashboards.find((d) => d.id === dashboardView?.id) ??
        fetchedDashboards[0];
      if (matched && Array.isArray(matched.tiles) && matched.tiles.length > 0) {
        return sortTilesByLayout(
          matched.tiles.map((t) => {
            const extra = t as unknown as Record<string, unknown>;
            return {
              id: t.id,
              tileType: String(extra.tileType ?? t.type ?? "SHEET"),
              type: t.type,
              sheetId: t.sheetId,
              title: t.title,
              content: typeof extra.content === "string" ? extra.content : null,
              x: t.x,
              y: t.y,
              width: t.width,
              height: t.height,
              useAsFilter: Boolean(extra.useAsFilter),
              config:
                extra.config && typeof extra.config === "object"
                  ? (extra.config as Record<string, unknown>)
                  : null,
            };
          }),
        );
      }
    }
    return [];
  }, [dashboardView, fetchedDashboards, activeDashboardId, isDefaultSampleDashboard]);

  const effectiveSheets = useMemo<DashboardViewSheetDto[]>(() => {
    if (Array.isArray(dashboardView?.sheets) && dashboardView.sheets.length > 0) {
      return dashboardView.sheets;
    }
    if (!isDefaultSampleDashboard && fetchedSheets.length > 0) {
      return fetchedSheets.map((s) => ({
        id: s.id,
        workbookId: s.workbookId,
        name: s.name,
        chartType: s.chartType,
        config: s.config,
      }));
    }
    return [];
  }, [dashboardView, fetchedSheets, isDefaultSampleDashboard]);

  const effectiveActions = useMemo<DashboardActionDto[]>(() => {
    if (Array.isArray(dashboardView?.actions) && dashboardView.actions.length > 0) {
      return dashboardView.actions;
    }
    return dashboardActions;
  }, [dashboardView, dashboardActions]);

  const effectiveRows = useMemo<Array<Record<string, unknown>>>(() => {
    if (
      datasetState &&
      resolvedWorkbookId &&
      datasetState.workbookId === resolvedWorkbookId &&
      datasetState.rows.length > 0
    ) {
      return datasetState.rows;
    }
    if (Array.isArray(parsedDef?.sampleRows) && parsedDef.sampleRows.length > 0) {
      return parsedDef.sampleRows;
    }
    return [];
  }, [datasetState, resolvedWorkbookId, parsedDef]);

  const alertSuggestedFields = useMemo<string[]>(() => {
    if (isDefaultSampleDashboard) return ["value"];
    const first = effectiveRows[0];
    if (!first) return [];
    return Object.keys(first).filter((k) => {
      const v = first[k];
      return typeof v === "number" || (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(/,/g, ""))));
    });
  }, [isDefaultSampleDashboard, effectiveRows]);

  const sheetById = useMemo(() => {
    const map = new Map<string, DashboardViewSheetDto>();
    for (const s of effectiveSheets) {
      map.set(s.id, s);
    }
    return map;
  }, [effectiveSheets]);

  const activeSheet = useMemo(
    () => (activeSheetId ? (sheetById.get(activeSheetId) ?? null) : null),
    [activeSheetId, sheetById],
  );

  const bottomTabsDashboards = useMemo(() => {
    const currentId = dashboardView?.id || activeDashboardId;
    const currentName = dashboardView?.name || "Dashboard";
    const items: Array<{ id: string; name: string }> = [{ id: currentId, name: currentName }];
    const seen = new Set<string>([currentId]);
    for (const d of fetchedDashboards) {
      if (d.id && !seen.has(d.id)) {
        seen.add(d.id);
        items.push({ id: d.id, name: d.name });
      }
    }
    return items;
  }, [dashboardView, activeDashboardId, fetchedDashboards]);

  const showBottomTabs = effectiveTiles.length > 0 || effectiveSheets.length > 0;
  const hasLiveTiles = effectiveTiles.length > 0;

  const executeDashboardAction = useCallback(
    (action: DashboardActionDto) => {
      if (dashboardView && !dashboardView.canInteract) return;
      const type = (action.actionType || action.type || "FILTER").toUpperCase();
      if (type === "URL") {
        const rawUrl =
          action.targetUrl ||
          (typeof action.config?.url === "string" ? (action.config.url as string) : "");
        if (!rawUrl || !rawUrl.toLowerCase().startsWith("https://")) {
          toast("BUS-VIZ-12: Liên kết URL không hợp lệ hoặc không bảo mật.", "error");
          return;
        }
        const monthVal = selected != null ? months[selected] : "T12";
        const resolvedUrl = rawUrl
          .replace(/\{Vung\}/gi, encodeURIComponent(region))
          .replace(/\{Region\}/gi, encodeURIComponent(region))
          .replace(/\{Month\}/gi, encodeURIComponent(monthVal));
        window.open(resolvedUrl, "_blank", "noopener,noreferrer");
        toast(`Đã thực thi URL Action "${action.name}"`);
        return;
      }
      if (type === "HIGHLIGHT") {
        setHighlightedActionName((prev) => (prev === action.name ? null : action.name));
        toast(`Đã kích hoạt Highlight Action "${action.name}"`);
        return;
      }
      if (type === "FILTER") {
        if (!canFilter) return;
        const nextIdx = selected != null ? null : 11;
        setSelected(nextIdx);
        toast(
          nextIdx != null
            ? `Đã kích hoạt Filter Action "${action.name}" (Tháng ${months[nextIdx]})`
            : `Đã bỏ lọc Filter Action "${action.name}"`,
        );
      }
    },
    [canFilter, dashboardView, region, selected, toast],
  );

  const update = (fn: () => void) => {
    if (dashboardView && !dashboardView.canFilter) return;
    fn();
    setLoading(true);
    setTimeout(() => setLoading(false), 450);
  };

  const sales = useMemo(() => {
    if (queriedRows !== null) {
      return queriedRows.map((row, i) => ({
        month: String(row.month ?? months[i] ?? `M${i + 1}`),
        value: Number(row.value ?? 0),
        region: String(row.region ?? row.Vung ?? ""),
      }));
    }
    return base.map((v, i) => ({
      month: months[i],
      value: Math.round(v * (region === "Miền Nam" ? 0.72 : region === "Miền Bắc" ? 0.63 : 1)),
      region,
    }));
  }, [queriedRows, region]);

  const totalSales = useMemo(
    () => sales.reduce((acc, row) => acc + (Number.isFinite(row.value) ? row.value : 0), 0),
    [sales],
  );

  const visibleRegions = useMemo(() => {
    const uniq = Array.from(new Set(sales.map((r) => r.region).filter(Boolean)));
    return uniq.length > 0 ? uniq : ["Miền Bắc", "Miền Trung", "Miền Nam"];
  }, [sales]);

  const filterRegionOptions = useMemo(() => {
    if (
      allowedRegionsState &&
      allowedRegionsState.dashboardId === activeDashboardId &&
      allowedRegionsState.regions.length > 0
    ) {
      return allowedRegionsState.regions;
    }
    return visibleRegions;
  }, [allowedRegionsState, activeDashboardId, visibleRegions]);

  const regionChartData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of sales) {
      const reg = row.region && row.region !== "Tất cả vùng" ? row.region : "Miền Bắc";
      totals.set(reg, (totals.get(reg) ?? 0) + (Number.isFinite(row.value) ? row.value : 0));
    }
    return Array.from(totals.entries()).map(([name, value]) => ({ name, value }));
  }, [sales]);

  const productData = useMemo(() => {
    if (queriedRows !== null && queriedRows.length === 0) {
      return [];
    }
    const baseSum = base.reduce((a, b) => a + b, 0);
    const rlsRatio = queriedRows !== null && baseSum > 0 ? totalSales / baseSum : 1;
    const monthFactor = selected != null ? 0.65 + (selected / 12) * 0.55 : 1;
    const regionFactor =
      queriedRows !== null ? 1 : region === "Miền Nam" ? 0.85 : region === "Miền Bắc" ? 0.92 : 1;
    return products.slice(0, top).map((name, i) => ({
      name,
      value: Math.round((210 - i * 14) * rlsRatio * monthFactor * regionFactor),
    }));
  }, [queriedRows, totalSales, top, selected, region]);

  const formatChartTooltip = useCallback(
    (v: unknown, label?: string) => {
      if (customTooltip && customTooltip.showTooltip === false) {
        return ["", ""];
      }
      if (customTooltip?.template) {
        const rendered = customTooltip.template
          .replace(/<Doanh số>/gi, String(v ?? ""))
          .replace(/<Lợi nhuận>/gi, String(Math.round(Number(v ?? 0) * 0.3)))
          .replace(/<Vùng>/gi, region)
          .replace(/<Ngày đặt hàng>/gi, label || (selected != null ? months[selected] : "T12"));
        return [rendered, "Tooltip (UC18)"];
      }
      return [`${v} triệu`, "Doanh số"];
    },
    [customTooltip, region, selected],
  );

  const activeGlobalFilterEntries = useMemo(
    () => Object.entries(globalFilters).filter(([, val]) => Boolean(val) && val !== "ALL"),
    [globalFilters],
  );

  const hasAnyActiveFilter = Boolean(crossFilter) || activeGlobalFilterEntries.length > 0;

  const isRlsInitialPending =
    isDefaultQ4SampleTarget &&
    hasQueryFn &&
    queriedRows === null &&
    rlsInitialLoadedForId !== activeDashboardId;
  const isViewLoading = loadedDashboardId !== activeDashboardId;
  const isCustomWorkbook =
    (Boolean(parsedDef) && !(isDefaultSampleDashboard && parsedDef?.previewType === "FILE")) ||
    !isDefaultSampleDashboard;

  // Build export filters matching ExportServiceImpl (crossFilter + globalFilters + tabular/sample)
  const exportFilters = useMemo<Record<string, unknown> | undefined>(() => {
    const payload: Record<string, unknown> = {};
    if (crossFilter && crossFilter.field && crossFilter.value) {
      payload.crossFilter = { field: crossFilter.field, value: crossFilter.value };
    }
    if (activeGlobalFilterEntries.length > 0) {
      const gfObj: Record<string, string> = {};
      for (const [field, val] of activeGlobalFilterEntries) {
        gfObj[field] = val;
      }
      payload.globalFilters = gfObj;
    }
    if (!hasLiveTiles) {
      if (isCustomWorkbook && parsedDef?.previewType === "TABULAR") {
        if (tabularCategory !== "ALL") {
          payload[parsedDef.labelColumn || "category"] = tabularCategory;
        }
      } else if (isDefaultSampleDashboard) {
        if (region !== "Tất cả vùng") {
          payload.Vung = region;
        }
        if (selected != null) {
          payload.month = months[selected];
        }
      }
    }
    return Object.keys(payload).length > 0 ? payload : undefined;
  }, [
    crossFilter,
    activeGlobalFilterEntries,
    hasLiveTiles,
    isCustomWorkbook,
    parsedDef,
    tabularCategory,
    isDefaultSampleDashboard,
    region,
    selected,
  ]);

  const currentFilters = useMemo<Record<string, unknown>>(() => {
    if (hasLiveTiles) {
      return {
        ...(crossFilter ? { crossFilter } : {}),
        ...(activeGlobalFilterEntries.length > 0
          ? { globalFilters: Object.fromEntries(activeGlobalFilterEntries) }
          : {}),
      };
    }
    return { region };
  }, [hasLiveTiles, crossFilter, activeGlobalFilterEntries, region]);

  const currentParameters = useMemo(() => ({ top }), [top]);

  const wbDisplayName = dashboardView?.workbookName;
  const bannerSubtitle = useMemo(() => {
    if (hasLiveTiles) {
      const parts = [wbDisplayName || "Workbook"];
      parts.push(`${effectiveTiles.length} thành phần`);
      if (effectiveSheets.length > 0) {
        parts.push(`${effectiveSheets.length} sheet`);
      }
      if (effectiveRows.length > 0) {
        parts.push(`${effectiveRows.length.toLocaleString("vi-VN")} dòng dữ liệu`);
      }
      return parts.join(" · ");
    }
    if (!parsedDef) {
      if (!isDefaultSampleDashboard && isViewLoading) {
        return "Đang tải dữ liệu báo cáo...";
      }
      return isDefaultSampleDashboard
        ? "Công ty ABC · Đơn vị: triệu đồng"
        : `${wbDisplayName || "Tài liệu tải lên"} · Dữ liệu riêng của tài liệu`;
    }
    if (parsedDef.previewType === "TABULAR") {
      return `${parsedDef.fileName || wbDisplayName || "Dữ liệu"} · ${parsedDef.totalRows ?? 0} dòng · ${parsedDef.columns?.length ?? 0} cột`;
    }
    if (parsedDef.previewType === "TABLEAU") {
      return `${parsedDef.fileName || "Workbook"} · Tableau (${parsedDef.sheets?.length ?? 0} sheet, ${parsedDef.dashboards?.length ?? 0} dashboard)`;
    }
    const mb =
      parsedDef.sizeBytes != null
        ? ` · ${(parsedDef.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
        : "";
    return `${parsedDef.fileName || wbDisplayName || "Tệp tải lên"}${mb}`;
  }, [
    hasLiveTiles,
    wbDisplayName,
    effectiveTiles.length,
    effectiveSheets.length,
    effectiveRows.length,
    parsedDef,
    isDefaultSampleDashboard,
    isViewLoading,
  ]);

  const studioRoute = `/sheets/new/edit?workbookId=${encodeURIComponent(
    dashboardView?.workbookId || activeDashboardId,
  )}`;

  const renderActiveFilterBar = () => {
    if (!hasAnyActiveFilter) return null;
    return (
      <div
        className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary-tint/50 px-3.5 py-2 text-xs"
        data-testid="active-filter-strip"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <Filter className="size-3.5 text-primary" />
          Bộ lọc đang áp dụng:
        </span>
        {crossFilter && (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-white px-2.5 py-1 font-medium text-primary shadow-xs"
            data-testid="cross-filter-chip"
          >
            <span>
              Đang lọc chéo: {crossFilter.field} = {crossFilter.value}
            </span>
            <button
              type="button"
              aria-label="Xóa lọc chéo"
              disabled={!canFilter}
              onClick={handleClearCrossFilter}
              className="rounded-full p-0.5 hover:bg-primary/10 disabled:opacity-40"
            >
              <X className="size-3" />
            </button>
          </span>
        )}
        {activeGlobalFilterEntries.map(([field, val]) => (
          <span
            key={field}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-1 font-medium text-ink"
          >
            <span>
              {field} = {val}
            </span>
            <button
              type="button"
              aria-label={`Xóa lọc ${field}`}
              disabled={!canFilter}
              onClick={() => handleGlobalFilterChange(field, "ALL")}
              className="rounded-full p-0.5 hover:bg-muted disabled:opacity-40"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <Button
          variant="ghost"
          disabled={!canFilter}
          onClick={handleResetFilters}
          className="ml-auto h-7 px-2 text-xs text-primary hover:bg-primary/10"
        >
          <RotateCcw className="size-3.5" />
          Đặt lại
        </Button>
      </div>
    );
  };

  const renderLiveTilesView = () => (
    <div className="space-y-4">
      {renderActiveFilterBar()}
      {effectiveActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-xs shadow-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <MousePointerClick className="size-3.5 text-primary" />
            Hành động tương tác:
          </span>
          {effectiveActions.map((act) => {
            const isUrl = (act.actionType || act.type || "").toUpperCase() === "URL";
            return (
              <button
                key={act.id}
                type="button"
                disabled={!canInteract}
                onClick={() => executeDashboardAction(act)}
                className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-3 py-1 text-ink transition-colors hover:border-ink disabled:opacity-40"
              >
                {isUrl && <ExternalLink className="size-3" />}
                <span>{act.name}</span>
                <span className="text-[10px] text-muted-foreground">({act.actionType})</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12" data-testid="dashboard-tiles-grid">
        {effectiveTiles.map((tile) => {
          const spanClass = getTileColSpanClass(tile.width ?? tile.w);
          const tileType = String(tile.tileType || tile.type || "SHEET").toUpperCase();

          if (tileType === "KPI") {
            const kpi = computeKpiTileMetric(effectiveRows, tile, globalFilters, crossFilter);
            return (
              <div key={tile.id} className={spanClass} data-testid={`dashboard-tile-${tile.id}`}>
                <Card className="flex h-full flex-col justify-between p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {tile.title || kpi.field || "Chỉ số KPI"}
                      </div>
                      <div
                        className="mt-2 text-3xl font-bold tracking-tight text-ink"
                        data-testid={`kpi-value-${tile.id}`}
                      >
                        {kpi.formatted}
                      </div>
                    </div>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {kpi.aggregation}
                    </span>
                  </div>
                  <div className="mt-3 text-xs text-muted-foreground">
                    {kpi.field ? `${kpi.aggregation}(${kpi.field}) · ` : ""}
                    {kpi.rowCount.toLocaleString("vi-VN")} bản ghi khớp
                  </div>
                </Card>
              </div>
            );
          }

          if (tileType === "TEXT") {
            const cfg = normalizeTileConfig(tile.config);
            const bodyText = String(tile.content ?? cfg.text ?? cfg.content ?? "");
            return (
              <div key={tile.id} className={spanClass} data-testid={`dashboard-tile-${tile.id}`}>
                <Card className="h-full p-5">
                  {tile.title && (
                    <div className="mb-2 text-sm font-semibold text-ink">{tile.title}</div>
                  )}
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {bodyText || "Ghi chú dashboard"}
                  </p>
                </Card>
              </div>
            );
          }

          if (tileType === "FILTER") {
            const cfg = normalizeTileConfig(tile.config);
            const filterField = String(cfg.field ?? cfg.column ?? "");
            const dynamicOptions = extractDistinctFilterValues(effectiveRows, filterField);
            const fallbackOptions = Array.isArray(cfg.options)
              ? cfg.options.map((o) => String(o)).filter(Boolean)
              : [];
            const options = dynamicOptions.length > 0 ? dynamicOptions : fallbackOptions;
            const currentVal = globalFilters[filterField] || "ALL";

            return (
              <div key={tile.id} className={spanClass} data-testid={`dashboard-tile-${tile.id}`}>
                <Card className="h-full p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <SlidersHorizontal className="size-3.5 text-primary" />
                    <span>{tile.title || `Lọc theo ${filterField || "Trường"}`}</span>
                  </div>
                  <Select
                    aria-label={tile.title || `Bộ lọc toàn cục ${filterField}`}
                    className="w-full"
                    disabled={!canFilter || !filterField}
                    value={currentVal}
                    onChange={(e) => handleGlobalFilterChange(filterField, e.target.value)}
                  >
                    <option value="ALL">Tất cả ({options.length})</option>
                    {options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </Select>
                </Card>
              </div>
            );
          }

          // Default: SHEET tile
          const linkedSheet = tile.sheetId ? (sheetById.get(tile.sheetId) ?? null) : null;
          const sheetConfig = linkedSheet
            ? parseSheetConfig(linkedSheet)
            : parseSheetConfig({
                id: tile.sheetId || tile.id,
                name: tile.title || "Biểu đồ",
                config: tile.config,
              });
          const tileTitle = tile.title || linkedSheet?.name || "Biểu đồ";
          const isFilterSource = Boolean(tile.useAsFilter);
          const isActiveSource = crossFilter?.sourceTileId === tile.id;
          const chartHeight = Math.max(240, (tile.height || tile.h || 5) * 52);

          return (
            <div key={tile.id} className={spanClass} data-testid={`dashboard-tile-${tile.id}`}>
              <Card
                className={`flex h-full flex-col p-4 transition-shadow ${
                  isActiveSource ? "ring-2 ring-primary/40" : ""
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-ink">{tileTitle}</div>
                    {isFilterSource && (
                      <div className="text-[11px] text-muted-foreground">
                        Bấm vào cột/miếng để lọc chéo các biểu đồ khác
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isFilterSource && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          isActiveSource
                            ? "border-primary bg-primary text-white"
                            : "border-primary/30 bg-primary-tint text-primary"
                        }`}
                      >
                        <Filter className="size-3" />
                        Dùng làm bộ lọc
                      </span>
                    )}
                    {linkedSheet && (
                      <button
                        type="button"
                        aria-label={`Xem riêng ${tileTitle}`}
                        title={`Mở riêng tab ${linkedSheet.name}`}
                        onClick={() =>
                          setActiveSheetSelection({
                            dashboardId: activeDashboardId,
                            sheetId: linkedSheet.id,
                          })
                        }
                        className="rounded-md border border-border p-1 text-muted-foreground hover:bg-muted hover:text-ink"
                      >
                        <Maximize2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex-1">
                  <SheetChartRenderer
                    rows={effectiveRows}
                    config={sheetConfig}
                    crossFilter={crossFilter?.sourceTileId === tile.id ? null : crossFilter}
                    globalFilters={globalFilters}
                    height={chartHeight}
                    onMarkClick={
                      isFilterSource && canFilter && canInteract
                        ? (field, value) => handleCrossFilterMarkClick(tile.id, field, value)
                        : undefined
                    }
                  />
                </div>
              </Card>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderZoomedSheetView = (sheet: DashboardViewSheetDto) => {
    const config = parseSheetConfig(sheet);
    return (
      <div className="space-y-4" data-testid="zoomed-sheet-view">
        {renderActiveFilterBar()}
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-ink">{sheet.name}</h2>
                <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {config.chartType}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Chế độ xem phóng to từng Sheet · {effectiveRows.length.toLocaleString("vi-VN")} bản
                ghi nguồn
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canDesignInStudio && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    nav(
                      `/sheets/${sheet.id}/edit?workbookId=${encodeURIComponent(
                        dashboardView?.workbookId || activeDashboardId,
                      )}`,
                    )
                  }
                >
                  <Sparkles className="size-4" />
                  Mở trong Studio
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() =>
                  setActiveSheetSelection({ dashboardId: activeDashboardId, sheetId: null })
                }
              >
                <ArrowLeft className="size-4" />
                Quay lại Dashboard tổng quan
              </Button>
            </div>
          </div>
          <SheetChartRenderer
            rows={effectiveRows}
            config={config}
            crossFilter={crossFilter?.sourceTileId === `sheet:${sheet.id}` ? null : crossFilter}
            globalFilters={globalFilters}
            height={460}
            onMarkClick={
              canFilter && canInteract
                ? (field, value) => handleCrossFilterMarkClick(`sheet:${sheet.id}`, field, value)
                : undefined
            }
          />
        </Card>
      </div>
    );
  };

  const renderStudioBanner = () => {
    if (!canDesignInStudio) return null;
    return (
      <Card className="border-primary/20 bg-primary-tint/30 p-4" data-testid="studio-design-cta">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-ink">
              Tài liệu này chưa có Dashboard tùy chỉnh trong Studio
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Kéo thả cột dữ liệu để tạo biểu đồ Sheet và ghép thành Dashboard tương tác lọc chéo.
            </p>
          </div>
          <Button variant="primary" onClick={() => nav(studioRoute)}>
            <Sparkles className="size-4" />
            Thiết kế trong Studio
          </Button>
        </div>
      </Card>
    );
  };

  const content = (
    <div
      ref={viewerContainerRef}
      data-fullscreen={isFullScreen ? "true" : "false"}
      className={isFullScreen ? "fixed inset-0 z-50 overflow-y-auto bg-background p-5" : undefined}
    >
      <PageHeader
        title={
          dashboardView?.name ||
          (!isDefaultSampleDashboard && isViewLoading ? "Đang tải báo cáo..." : "Tổng quan kinh doanh")
        }
        eyebrow={
          dashboardView?.workbookName
            ? `Trang chủ › ${dashboardView.workbookName}`
            : !isDefaultSampleDashboard && isViewLoading
              ? "Trang chủ › Đang tải..."
              : "Trang chủ › Báo cáo bán hàng Q4"
        }
        actions={
          <>
            <Button onClick={() => setCustomViewsOpen(true)} title="Góc nhìn tùy chỉnh">
              <Bookmark className="size-4" />
              {activeCustomView ? `Góc nhìn: ${activeCustomView.name}` : "Góc nhìn tùy chỉnh"}
            </Button>
            <Button onClick={() => setSaveAsOpen(true)} title="Lưu thành workbook riêng">
              <Copy className="size-4" />
              Lưu bản riêng
            </Button>
            <Button
              onClick={handleToggleFavorite}
              disabled={favoriteBusy}
              aria-pressed={isFavorite}
              title={isFavorite ? "Bỏ khỏi Yêu thích" : "Thêm vào Yêu thích"}
            >
              <Star className={`size-4 ${isFavorite ? "fill-amber-400 text-amber-500" : ""}`} />
              {isFavorite ? "Đã yêu thích" : "Yêu thích"}
            </Button>
            <Button
              onClick={refreshDashboardData}
              disabled={refreshing}
              title="Làm mới dữ liệu dashboard"
            >
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Làm mới
            </Button>
            <Button
              onClick={handleToggleFullScreen}
              aria-pressed={isFullScreen}
              title={isFullScreen ? "Thoát toàn màn hình (Esc)" : "Trình chiếu toàn màn hình"}
            >
              {isFullScreen ? (
                <>
                  <Minimize2 className="size-4" />
                  Thoát toàn màn hình
                </>
              ) : (
                <>
                  <Maximize2 className="size-4" />
                  Toàn màn hình
                </>
              )}
            </Button>
            {role !== "viewer" && (
              <Button onClick={() => setAlertsOpen(true)} title="Quản lý cảnh báo KPI">
                <BellRing className="size-4" />
                Cảnh báo KPI
              </Button>
            )}
            {role !== "viewer" && (
              <Button onClick={() => setShare(true)}>
                <Share2 className="size-4" />
                Chia sẻ
              </Button>
            )}
            {!viewError && dashboardView?.canDownload !== false && (
              <Button onClick={() => setExp(true)}>
                <Download className="size-4" />
                Tải xuống
              </Button>
            )}
            {dashboardView?.canComment !== false && (
              <Button onClick={() => setComments(!comments)}>
                <MessageSquare className="size-4" />
                Bình luận
              </Button>
            )}
            {role !== "viewer" && dashboardView?.canWebEdit && (
              <Button
                variant="primary"
                className="hidden md:flex"
                onClick={() => nav(`/explore/${dashboardView?.workbookId || activeDashboardId}`)}
              >
                <Edit3 className="size-4" />
                Chỉnh sửa
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex items-center justify-between rounded-lg bg-ink px-5 py-3 text-white">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <span>
              {dashboardView?.name ||
                (!isDefaultSampleDashboard && isViewLoading
                  ? "Đang tải báo cáo..."
                  : "Tổng quan kinh doanh 2026")}
            </span>
            {activeCustomView && (
              <span className="rounded bg-white/20 px-2 py-0.5 text-xs text-white">
                View: {activeCustomView.name}
              </span>
            )}
            {activeSheet && (
              <span className="rounded bg-primary/80 px-2 py-0.5 text-xs text-white">
                Sheet: {activeSheet.name}
              </span>
            )}
          </div>
          <div className="text-xs text-white/60">{bannerSubtitle}</div>
        </div>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            className="text-white hover:bg-white/10"
            disabled={!canFilter || filterHistory.length === 0}
            onClick={handleUndoFilters}
          >
            <Undo2 className="size-4" />
            Hoàn tác
          </Button>
          <Button
            variant="ghost"
            className="text-white hover:bg-white/10"
            disabled={!canFilter}
            onClick={handleResetFilters}
          >
            <RotateCcw className="size-4" />
            Đặt lại
          </Button>
        </div>
      </div>

      {!isDefaultSampleDashboard && isViewLoading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Đang tải dữ liệu và biểu đồ của tài liệu...
        </Card>
      ) : viewError ? (
        <Card className="p-6">
          <div role="alert" className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Không thể tải dữ liệu biểu đồ của tài liệu
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{viewError}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => nav("/projects")}>
                Quay lại Dự án
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setLoadedDashboardId(null);
                  setReloadNonce((n) => n + 1);
                }}
              >
                Thử lại
              </Button>
            </div>
          </div>
        </Card>
      ) : activeSheet ? (
        renderZoomedSheetView(activeSheet)
      ) : hasLiveTiles ? (
        renderLiveTilesView()
      ) : isCustomWorkbook && parsedDef?.previewType === "TABULAR" ? (
        (() => {
          const allSeries = parsedDef.primarySeries || [];
          const labelCol = parsedDef.labelColumn || "Danh mục";
          const queryLower = tabularSearch.trim().toLowerCase();
          const activeCategoryFilter =
            crossFilter && crossFilter.field === labelCol ? crossFilter.value : tabularCategory;

          const filteredSeries = allSeries.filter((item) => {
            const matchCat = tabularCategory === "ALL" || item.name === tabularCategory;
            const matchQuery = !queryLower || item.name.toLowerCase().includes(queryLower);
            return matchCat && matchQuery;
          });
          const slicedSeries = filteredSeries.slice(0, top);
          const pieSourceSeries = allSeries.filter((item) => {
            const matchCat = activeCategoryFilter === "ALL" || item.name === activeCategoryFilter;
            const matchQuery = !queryLower || item.name.toLowerCase().includes(queryLower);
            return matchCat && matchQuery;
          });
          const filteredRows = (parsedDef.sampleRows || []).filter((row) => {
            const labelVal = parsedDef.labelColumn ? String(row[parsedDef.labelColumn] ?? "") : "";
            const matchCat = activeCategoryFilter === "ALL" || labelVal === activeCategoryFilter;
            const matchQuery =
              !queryLower ||
              Object.values(row).some((v) =>
                String(v ?? "")
                  .toLowerCase()
                  .includes(queryLower),
              );
            return matchCat && matchQuery;
          });

          return (
            <div className="space-y-4">
              {renderStudioBanner()}
              {renderActiveFilterBar()}
              <Card>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Lọc theo {labelCol}
                    </label>
                    <select
                      aria-label="Lọc danh mục"
                      disabled={!canFilter}
                      value={tabularCategory}
                      onChange={(e) => {
                        pushFilterSnapshot();
                        setTabularCategory(e.target.value);
                      }}
                      className="h-9 w-full rounded-lg border bg-white px-2.5 text-sm disabled:opacity-50"
                    >
                      <option value="ALL">Tất cả ({allSeries.length})</option>
                      {allSeries.map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Tìm kiếm trong dữ liệu
                    </label>
                    <input
                      type="text"
                      aria-label="Tìm kiếm dữ liệu workbook"
                      disabled={!canFilter}
                      value={tabularSearch}
                      onChange={(e) => {
                        pushFilterSnapshot();
                        setTabularSearch(e.target.value);
                      }}
                      placeholder="Nhập từ khóa lọc..."
                      className="h-9 w-full rounded-lg border bg-white px-3 text-sm disabled:opacity-50"
                    />
                  </div>
                  <div className="w-40">
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Top N: {top}
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(10, allSeries.length)}
                      value={top}
                      disabled={!canFilter}
                      onChange={(e) => {
                        pushFilterSnapshot();
                        setTop(Number(e.target.value));
                      }}
                      className="w-full accent-primary"
                    />
                  </div>
                  <Button variant="secondary" disabled={!canFilter} onClick={handleResetFilters}>
                    <RotateCcw className="size-4" />
                    Đặt lại
                  </Button>
                </div>
              </Card>

              {slicedSeries.length === 0 ? (
                <Card>
                  <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                    <div className="text-sm font-medium text-ink">
                      Không có dữ liệu cho bộ lọc đã chọn
                    </div>
                    <Button variant="secondary" onClick={handleResetFilters}>
                      <RotateCcw className="size-4" />
                      Đặt lại
                    </Button>
                  </div>
                </Card>
              ) : (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    <ChartCard
                      title={`${parsedDef.metricColumn || "Giá trị"} theo ${labelCol}`}
                      subtitle={`Top ${slicedSeries.length} mục từ ${parsedDef.fileName || "tệp"} · Nhấp vào cột để lọc chéo`}
                      loading={loading}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={slicedSeries}>
                          <CartesianGrid stroke="#E5E7EB" vertical={false} />
                          <XAxis dataKey="name" tick={{ fill: "#6B7280", fontSize: 10 }} />
                          <YAxis tick={{ fill: "#6B7280", fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{
                              background: "#111827",
                              border: 0,
                              borderRadius: 8,
                              color: "#FFFFFF",
                            }}
                            itemStyle={{ color: "#FFFFFF" }}
                            labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                          />
                          <Bar
                            dataKey="value"
                            radius={[3, 3, 0, 0]}
                            onClick={(barData) => {
                              if (!canFilter || !canInteract) return;
                              const payload = (
                                barData as { name?: string; payload?: { name?: string } }
                              )?.payload;
                              const targetName =
                                payload?.name ?? (barData as { name?: string })?.name;
                              if (targetName) {
                                handleCrossFilterMarkClick("tabular-primary", labelCol, targetName);
                              }
                            }}
                          >
                            {slicedSeries.map((entry) => (
                              <Cell
                                key={entry.name}
                                cursor={canFilter && canInteract ? "pointer" : "default"}
                                fill={
                                  crossFilter?.field === labelCol &&
                                  crossFilter.value === entry.name
                                    ? "#C62828"
                                    : crossFilter?.field === labelCol
                                      ? "#D1D5DB"
                                      : "#C62828"
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartCard>
                    <ChartCard
                      title={
                        parsedDef.secondarySeries && parsedDef.secondarySeries.length > 0
                          ? `${parsedDef.metricColumn || "Giá trị"} theo ${parsedDef.secondaryLabelColumn || "Nhóm"}`
                          : `Tỷ trọng theo ${labelCol}`
                      }
                      subtitle={`Dữ liệu trích xuất từ ${parsedDef.fileName || "tệp"}`}
                      loading={loading}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={(parsedDef.secondarySeries &&
                            parsedDef.secondarySeries.length > 0 &&
                            activeCategoryFilter === "ALL" &&
                            !queryLower
                              ? parsedDef.secondarySeries
                              : pieSourceSeries.slice(0, top)
                            ).slice(0, 6)}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={45}
                            outerRadius={72}
                            label={({ name }) => String(name).slice(0, 14)}
                          >
                            {["#111827", "#C62828", "#4B5563", "#9CA3AF", "#6B7280", "#D1D5DB"].map(
                              (c) => (
                                <Cell key={c} fill={c} />
                              ),
                            )}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              background: "#111827",
                              border: 0,
                              borderRadius: 8,
                              color: "#FFFFFF",
                            }}
                            itemStyle={{ color: "#FFFFFF" }}
                            labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </ChartCard>
                  </div>
                  {parsedDef.columns && filteredRows.length > 0 && (
                    <Card>
                      <div className="mb-3 flex items-center justify-between">
                        <div className="font-semibold text-ink">
                          Xem trước dữ liệu ({filteredRows.length} /{" "}
                          {parsedDef.totalRows ?? parsedDef.sampleRows?.length ?? 0} dòng)
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              {parsedDef.columns.slice(0, 10).map((col) => (
                                <th key={col} className="whitespace-nowrap px-2 py-2 font-medium">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {filteredRows.map((row, idx) => (
                              <tr key={idx} className="border-b border-border/50 hover:bg-muted/40">
                                {parsedDef.columns!.slice(0, 10).map((col) => (
                                  <td key={col} className="whitespace-nowrap px-2 py-1.5">
                                    {String(row[col] ?? "")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Card>
                  )}
                </>
              )}
            </div>
          );
        })()
      ) : isCustomWorkbook && parsedDef?.previewType === "TABLEAU" ? (
        <div className="space-y-4">
          {renderStudioBanner()}
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <div className="font-semibold text-ink">
                Dashboards ({parsedDef.dashboards?.length ?? 0})
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {(parsedDef.dashboards || []).length > 0 ? (
                  parsedDef.dashboards!.map((d) => <li key={d}>• {d}</li>)
                ) : (
                  <li>Không có dashboard riêng trong file</li>
                )}
              </ul>
            </Card>
            <Card>
              <div className="font-semibold text-ink">
                Worksheets ({parsedDef.sheets?.length ?? 0})
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {(parsedDef.sheets || []).length > 0 ? (
                  parsedDef.sheets!.map((s) => <li key={s}>• {s}</li>)
                ) : (
                  <li>Không có worksheet</li>
                )}
              </ul>
            </Card>
            <Card>
              <div className="font-semibold text-ink">
                Datasources ({parsedDef.datasources?.length ?? 0})
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {(parsedDef.datasources || []).length > 0 ? (
                  parsedDef.datasources!.map((ds) => <li key={ds}>• {ds}</li>)
                ) : (
                  <li>Không có datasource</li>
                )}
              </ul>
            </Card>
          </div>
        </div>
      ) : isCustomWorkbook ? (
        <div className="space-y-4">
          {renderStudioBanner()}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  {dashboardView?.name || parsedDef?.fileName || "Tài liệu tải lên"}
                </h2>
                {parsedDef?.fileName ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tệp đã lưu: <span className="font-medium text-ink">{parsedDef.fileName}</span>
                    {parsedDef.sizeBytes != null &&
                      ` (${(parsedDef.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tài liệu này chưa có dữ liệu dạng bảng (.xlsx, .csv, .tsv, .json) để tự động
                    sinh biểu đồ.
                  </p>
                )}
                {dashboardView?.description && (
                  <p className="mt-2 text-sm text-muted-foreground">{dashboardView.description}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => nav("/projects")}>
                  Quay lại Dự án
                </Button>
                <Button
                  variant="primary"
                  onClick={() =>
                    nav(`/workbooks/${dashboardView?.workbookId || activeDashboardId}/versions`)
                  }
                >
                  Lịch sử phiên bản & Tải xuống
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[1fr_240px]">
          <div className="space-y-4">
            {/* UC18 Interactive Actions Strip */}
            {effectiveActions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-xs shadow-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <MousePointerClick className="size-3.5 text-primary" />
                  Hành động tương tác (UC18):
                </span>
                {effectiveActions.map((act) => {
                  const isUrl = (act.actionType || act.type || "").toUpperCase() === "URL";
                  const isActive =
                    highlightedActionName === act.name ||
                    ((act.actionType || act.type || "").toUpperCase() === "FILTER" &&
                      selected != null);
                  return (
                    <button
                      key={act.id}
                      type="button"
                      disabled={
                        !canFilter && (act.actionType || act.type || "").toUpperCase() === "FILTER"
                      }
                      onClick={() => executeDashboardAction(act)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        isActive
                          ? "border-primary bg-primary-tint font-medium text-primary"
                          : "bg-muted/40 text-ink hover:border-ink"
                      }`}
                    >
                      {isUrl && <ExternalLink className="size-3" />}
                      <span>{act.name}</span>
                      <span className="text-[10px] text-muted-foreground">({act.actionType})</span>
                    </button>
                  );
                })}
                {selected != null && (
                  <button
                    type="button"
                    disabled={!canFilter}
                    onClick={() => canFilter && setSelected(null)}
                    className="ml-auto text-primary hover:underline disabled:opacity-40"
                  >
                    Đang lọc: {months[selected]} (Xóa lọc)
                  </button>
                )}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <ChartCard
                title="Doanh số theo tháng"
                subtitle={
                  isRlsInitialPending
                    ? "Đang áp dụng phân quyền dữ liệu (RLS)..."
                    : `Tổng: ${totalSales} triệu (${sales.length} bản ghi) · Nhấp vào cột để lọc`
                }
                loading={loading || isRlsInitialPending}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sales}
                    onClick={(e) => {
                      if (!canFilter || (dashboardView && !dashboardView.canInteract)) return;
                      if (e?.activeTooltipIndex != null) {
                        update(() => setSelected(Number(e.activeTooltipIndex)));
                      }
                    }}
                  >
                    <CartesianGrid stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: "#6B7280", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#6B7280", fontSize: 11 }} />
                    {customTooltip?.showTooltip !== false && (
                      <Tooltip
                        contentStyle={{
                          background: "#111827",
                          border: 0,
                          borderRadius: 8,
                          color: "#FFFFFF",
                        }}
                        itemStyle={{ color: "#FFFFFF" }}
                        labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                        formatter={(v) => formatChartTooltip(v)}
                      />
                    )}
                    <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                      {sales.map((_, i) => (
                        <Cell
                          key={i}
                          fill={
                            selected === i || (!selected && i === 11)
                              ? "#C62828"
                              : selected != null
                                ? "#D1D5DB"
                                : "#111827"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard
                title="Doanh số theo vùng"
                subtitle={
                  isRlsInitialPending
                    ? "Đang xác thực phạm vi khu vực được phép xem..."
                    : `Tổng hợp theo khu vực (${visibleRegions.length} vùng được phép xem)`
                }
                loading={loading || isRlsInitialPending}
              >
                <div className="flex h-full flex-col">
                  <div className="min-h-0 flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={regionChartData}
                        margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid stroke="#E5E7EB" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: "#6B7280", fontSize: 11 }} />
                        <YAxis tick={{ fill: "#6B7280", fontSize: 11 }} />
                        {customTooltip?.showTooltip !== false && (
                          <Tooltip
                            contentStyle={{
                              background: "#111827",
                              border: 0,
                              borderRadius: 8,
                              color: "#FFFFFF",
                            }}
                            itemStyle={{ color: "#FFFFFF" }}
                            labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                            formatter={(v) => formatChartTooltip(v)}
                          />
                        )}
                        <Bar
                          dataKey="value"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={regionChartData.length === 1 ? 84 : 56}
                        >
                          {regionChartData.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={REGION_COLORS[entry.name] || "#4B5563"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-1 text-center text-xs text-muted-foreground">
                    {!isRlsInitialPending && visibleRegions.join(" · ")}
                  </div>
                </div>
              </ChartCard>
              <ChartCard title={`Top ${top} sản phẩm`} loading={loading || isRlsInitialPending}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={productData}>
                    <XAxis type="number" hide />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={85}
                      tick={{ fontSize: 10, fill: "#6B7280" }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: 0,
                        borderRadius: 8,
                        color: "#FFFFFF",
                      }}
                      itemStyle={{ color: "#FFFFFF" }}
                      labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                    />
                    <Bar
                      dataKey="value"
                      fill={highlightedActionName ? "#C62828" : "#4B5563"}
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Cơ cấu kênh bán hàng" loading={loading}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: "Cửa hàng 46%", value: 46 },
                        { name: "Online 34%", value: 34 },
                        { name: "Đại lý 20%", value: 20 },
                      ]}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={72}
                      label={({ name }) => name}
                    >
                      {["#111827", "#9CA3AF", "#C62828"].map((x) => (
                        <Cell key={x} fill={x} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "#111827",
                        border: 0,
                        borderRadius: 8,
                        color: "#FFFFFF",
                      }}
                      itemStyle={{ color: "#FFFFFF" }}
                      labelStyle={{ color: "#FFFFFF", fontWeight: 600 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </div>
          <Card className="h-fit">
            <div className="mb-5 flex items-center gap-2 font-semibold">
              <SlidersHorizontal className="size-4" />
              Bộ lọc
            </div>
            <div className="space-y-5">
              <div>
                <Label>Vùng</Label>
                <Select
                  className="w-full"
                  value={region}
                  disabled={dashboardView?.canFilter === false}
                  onChange={(e) => update(() => setRegion(e.target.value))}
                >
                  <option>Tất cả vùng</option>
                  {filterRegionOptions.map((reg) => (
                    <option key={reg}>{reg}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Năm</Label>
                <Input value="2026" readOnly />
              </div>
              <div>
                <div className="flex justify-between">
                  <Label>Top N (tham số)</Label>
                  <span className="font-semibold">{top}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={top}
                  disabled={dashboardView?.canFilter === false}
                  onChange={(e) => update(() => setTop(Number(e.target.value)))}
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>1</span>
                  <span>50</span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  className="w-full"
                  disabled={dashboardView?.canFilter === false}
                  onClick={() => {
                    setRegion("Tất cả vùng");
                    setTop(10);
                    setSelected(null);
                    setActiveCustomView(null);
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
                <Button
                  variant="ghost"
                  className="flex w-full items-center justify-center gap-1.5 text-xs"
                  onClick={() => setCustomViewsOpen(true)}
                >
                  <Layers className="size-3.5" />
                  Lưu / Quản lý View
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {showBottomTabs && !viewError && (
        <WorkbookBottomTabs
          workbookId={dashboardView?.workbookId || activeDashboardId}
          readOnly
          sheets={effectiveSheets.map((s) => ({ id: s.id, name: s.name }))}
          dashboards={bottomTabsDashboards}
          activeTab={
            activeSheet
              ? { kind: "SHEET", id: activeSheet.id }
              : { kind: "DASHBOARD", id: dashboardView?.id || activeDashboardId }
          }
          onSelectTab={(tab) => {
            if (tab.kind === "SHEET" && tab.id) {
              setActiveSheetSelection({ dashboardId: activeDashboardId, sheetId: tab.id });
            } else if (tab.kind === "DASHBOARD") {
              setActiveSheetSelection({ dashboardId: activeDashboardId, sheetId: null });
              const currentDashId = dashboardView?.id || activeDashboardId;
              if (tab.id && tab.id !== currentDashId) {
                nav(`/dashboards/${tab.id}`);
              }
            }
          }}
        />
      )}

      <div className="mt-4 text-xs text-muted-foreground">
        Cập nhật dữ liệu lần cuối (dataAsOf):{" "}
        {dashboardView?.dataAsOf
          ? new Date(dashboardView.dataAsOf).toLocaleString("vi-VN")
          : "31/10/2026 02:00"}
      </div>

      <ShareDialog
        open={share}
        onOpenChange={setShare}
        resourceType={
          dashboardView?.workbookId && dashboardView.id === dashboardView.workbookId
            ? "WORKBOOK"
            : "DASHBOARD"
        }
        resourceId={dashboardView?.id || activeDashboardId}
      />
      <ExportDialog
        open={exp}
        onOpenChange={setExp}
        dashboardId={dashboardView?.id || activeDashboardId}
        filters={exportFilters}
      />
      <CustomViewsModal
        open={customViewsOpen}
        onOpenChange={setCustomViewsOpen}
        dashboardId={activeDashboardId}
        views={customViews}
        activeViewId={activeCustomView?.id || null}
        onSelectView={applyCustomView}
        onRefreshViews={refreshDashboardData}
        currentFilters={currentFilters}
        currentParameters={currentParameters}
      />
      <SaveAsWorkbookModal
        open={saveAsOpen}
        onOpenChange={setSaveAsOpen}
        sourceWorkbookId={dashboardView?.workbookId || "00000000-0000-0000-0000-000000000201"}
        defaultName={`${dashboardView?.workbookName || "Workbook"} (Bản sao)`}
      />
      <KpiAlertsDialog
        open={alertsOpen}
        onOpenChange={setAlertsOpen}
        dashboardId={dashboardView?.id || activeDashboardId}
        dashboardName={dashboardView?.name || "Tổng quan kinh doanh"}
        suggestedFields={alertSuggestedFields}
      />
    </div>
  );

  if (viewError) {
    return (
      <Card className="p-6 text-center">
        <div role="alert" className="text-sm font-medium text-red-600">
          {viewError}
        </div>
        <Button className="mt-4" onClick={() => nav("/projects")}>
          Quay lại Dự án
        </Button>
      </Card>
    );
  }

  return comments ? (
    <SplitScreen
      left={<div className="p-5">{content}</div>}
      right={
        <CommentsPanel
          resourceType="DASHBOARD"
          resourceId={dashboardView?.id || activeDashboardId}
        />
      }
    />
  ) : (
    content
  );
}
