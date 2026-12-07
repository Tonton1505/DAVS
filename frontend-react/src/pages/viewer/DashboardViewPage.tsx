import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Layers,
  MessageSquare,
  MousePointerClick,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Star,
  Undo2,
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
import { useAuthStore } from "../../stores/auth.store";
import ExportDialog from "./dialogs/ExportDialog";
import ShareDialog from "./dialogs/ShareDialog";
import CommentsPanel from "./dialogs/CommentsPanel";
import CustomViewsModal from "./dialogs/CustomViewsModal";
import SaveAsWorkbookModal from "./dialogs/SaveAsWorkbookModal";
import { dashboardService, type DashboardViewDto } from "../../services/dashboard.service";
import { customViewService, type CustomViewDto } from "../../services/custom-view.service";
import {
  DEFAULT_WORKBOOK_ID,
  vizService,
  type DashboardActionDto,
  type TooltipConfigDto,
} from "../../services/viz.service";
import { TOOLTIP_STORAGE_PREFIX } from "../creator/ActionsDrawer";
import { useUIStore } from "../../stores/ui.store";
import { useFavoriteStore } from "../../stores/favorite.store";
import { useI18n } from "../../i18n";
import { extractApiError } from "../../lib/api/error";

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

export default function DashboardViewPage() {
  const { id } = useParams<{ id: string }>();
  const activeDashboardId = id || DEFAULT_DASHBOARD_ID;

  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const toast = useUIStore((s) => s.toast);
  const favoriteIds = useFavoriteStore((s) => s.favoriteIds);
  const toggleFavorite = useFavoriteStore((s) => s.toggleFavorite);
  const { t } = useI18n();

  const [dashboardView, setDashboardView] = useState<DashboardViewDto | null>(null);
  const [queriedRows, setQueriedRows] = useState<Record<string, unknown>[] | null>(null);
  const [dashboardActions, setDashboardActions] = useState<DashboardActionDto[]>([]);
  const [highlightedActionName, setHighlightedActionName] = useState<string | null>(null);
  const [loadedDashboardId, setLoadedDashboardId] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [customViews, setCustomViews] = useState<CustomViewDto[]>([]);
  const [activeCustomView, setActiveCustomView] = useState<CustomViewDto | null>(null);

  const [region, setRegion] = useState("Tất cả vùng");
  const [top, setTop] = useState(10);
  const [selected, setSelected] = useState<number | null>(null);
  const [tabularCategory, setTabularCategory] = useState("ALL");
  const [tabularSearch, setTabularSearch] = useState("");
  const [filterHistory, setFilterHistory] = useState<
    Array<{
      region: string;
      top: number;
      selected: number | null;
      tabularCategory: string;
      tabularSearch: string;
    }>
  >([]);
  const [loading, setLoading] = useState(false);

  const pushFilterSnapshot = useCallback(() => {
    setFilterHistory((prev) => [
      ...prev.slice(-19),
      { region, top, selected, tabularCategory, tabularSearch },
    ]);
  }, [region, top, selected, tabularCategory, tabularSearch]);

  const canFilter = dashboardView?.canFilter !== false;

  const handleResetFilters = useCallback(() => {
    if (!canFilter) return;
    pushFilterSnapshot();
    setSelected(null);
    setRegion("Tất cả vùng");
    setTop(10);
    setTabularCategory("ALL");
    setTabularSearch("");
    setActiveCustomView(null);
  }, [canFilter, pushFilterSnapshot]);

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
      return prev.slice(0, -1);
    });
  }, [canFilter]);

  // Modals & Panels
  const [share, setShare] = useState(false);
  const [exp, setExp] = useState(false);
  const [comments, setComments] = useState(false);
  const [customViewsOpen, setCustomViewsOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);

  const applyCustomView = useCallback((cv: CustomViewDto) => {
    setActiveCustomView(cv);
    if (cv.filters && cv.filters.region) {
      setRegion(String(cv.filters.region));
    }
    if (cv.parameters && cv.parameters.top) {
      setTop(Number(cv.parameters.top));
    }
    setLoading(true);
    setTimeout(() => setLoading(false), 300);
  }, []);

  const refreshDashboardData = useCallback(async () => {
    try {
      const view = await dashboardService.getView(activeDashboardId);
      setDashboardView(view);
    } catch {
      // ignore
    }
    try {
      const views = await customViewService.list(activeDashboardId);
      setCustomViews(views);
    } catch {
      // ignore
    }
  }, [activeDashboardId]);

  useEffect(() => {
    let ignore = false;

    dashboardService
      .getView(activeDashboardId)
      .then((view) => {
        if (!ignore) {
          setDashboardView(view);
          setViewError(null);
          setLoadedDashboardId(activeDashboardId);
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

  // Query RLS-filtered data from /api/v1/dashboards/query (BUS-VIZ-15, NFR-SEC-04)
  useEffect(() => {
    if (activeDashboardId !== DEFAULT_DASHBOARD_ID) return;
    if (typeof dashboardService.query !== "function") return;
    let ignore = false;
    dashboardService
      .query({
        dashboardId: activeDashboardId,
        filters: { region },
        parameters: { topProducts: top, top },
      })
      .then((res) => {
        if (!ignore && res && Array.isArray(res.data)) {
          setQueriedRows(res.data);
        }
      })
      .catch(() => {
        // Keep previous or fallback data if offline/mocked without query result
      });
    return () => {
      ignore = true;
    };
  }, [activeDashboardId, region, top, reloadNonce]);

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

  // Load UC18 configured interactive actions for Dashboard View
  useEffect(() => {
    let ignore = false;
    const wbId = dashboardView?.workbookId || DEFAULT_WORKBOOK_ID;

    if (typeof vizService.getDashboards === "function") {
      vizService
        .getDashboards(wbId)
        .then((list) => {
          if (ignore || !Array.isArray(list) || list.length === 0) return;
          const match =
            list.find((d) => d.id === activeDashboardId) ??
            [...list].sort(
              (a, b) =>
                new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
            )[0];
          if (match && Array.isArray(match.actions)) {
            setDashboardActions(match.actions);
          }
        })
        .catch(() => {
          // ignore if offline or mocked
        });
    }

    return () => {
      ignore = true;
    };
  }, [activeDashboardId, dashboardView?.workbookId]);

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
    return uniq.length > 0 ? uniq : ["Miền Bắc", "Miền Trung", "Miền Nam", "Tây Nguyên"];
  }, [sales]);

  const productData = useMemo(() => {
    if (queriedRows !== null && queriedRows.length === 0) {
      return [];
    }
    const baseSum = base.reduce((a, b) => a + b, 0);
    const rlsRatio = queriedRows !== null && baseSum > 0 ? totalSales / baseSum : 1;
    const monthFactor = selected != null ? 0.65 + (selected / 12) * 0.55 : 1;
    const regionFactor =
      queriedRows !== null
        ? 1
        : region === "Miền Nam"
          ? 0.85
          : region === "Miền Bắc"
            ? 0.92
            : 1;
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

  const currentFilters = useMemo(() => ({ region }), [region]);
  const currentParameters = useMemo(() => ({ top }), [top]);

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

  const isDefaultSampleDashboard = activeDashboardId === DEFAULT_DASHBOARD_ID;
  const isViewLoading = loadedDashboardId !== activeDashboardId;
  const isCustomWorkbook = Boolean(parsedDef) || !isDefaultSampleDashboard;
  const wbDisplayName = dashboardView?.workbookName;
  const bannerSubtitle = useMemo(() => {
    if (!parsedDef) {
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
  }, [parsedDef, wbDisplayName, isDefaultSampleDashboard]);

  const isFavorited =
    favoriteIds.includes(activeDashboardId) ||
    (Boolean(dashboardView?.workbookId) &&
      favoriteIds.includes(dashboardView!.workbookId));

  const handleToggleFavorite = () => {
    const nextState = toggleFavorite([activeDashboardId, dashboardView?.workbookId]);
    toast(
      nextState
        ? `Đã thêm "${dashboardView?.name || "tài liệu"}" vào mục Yêu thích`
        : `Đã bỏ "${dashboardView?.name || "tài liệu"}" khỏi mục Yêu thích`,
    );
  };

  const content = (
    <>
      <PageHeader
        title={dashboardView?.name || "Tổng quan kinh doanh"}
        eyebrow={`Trang chủ › ${dashboardView?.workbookName || "Báo cáo bán hàng Q4"}`}
        actions={
          <>
            <Button onClick={() => setCustomViewsOpen(true)} title="Góc nhìn tùy chỉnh">
              <Bookmark className="size-4" />
              {activeCustomView ? `View: ${activeCustomView.name}` : "Custom Views"}
            </Button>
            <Button onClick={() => setSaveAsOpen(true)} title={t("dashboard.saveAs")}>
              <Copy className="size-4" />
              {t("dashboard.saveAs")}
            </Button>
            <Button
              aria-pressed={isFavorited}
              className={
                isFavorited
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : undefined
              }
              onClick={handleToggleFavorite}
            >
              <Star
                className={
                  isFavorited ? "size-4 fill-amber-400 text-amber-500" : "size-4"
                }
              />
              {isFavorited ? t("common.favorited") : t("common.favorite")}
            </Button>
            {role !== "viewer" && (
              <Button onClick={() => setShare(true)}>
                <Share2 className="size-4" />
                {t("dashboard.share")}
              </Button>
            )}
            {!viewError && dashboardView?.canDownload !== false && (
              <Button onClick={() => setExp(true)}>
                <Download className="size-4" />
                {t("dashboard.download")}
              </Button>
            )}
            {dashboardView?.canComment !== false && (
              <Button onClick={() => setComments(!comments)}>
                <MessageSquare className="size-4" />
                {t("dashboard.comments")}
              </Button>
            )}
            {role !== "viewer" && dashboardView?.canWebEdit && (
              <Button
                variant="primary"
                className="hidden md:flex"
                onClick={() =>
                  nav(`/explore/${dashboardView?.workbookId || activeDashboardId}`)
                }
              >
                <Edit3 className="size-4" />
                {t("dashboard.edit")}
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 flex items-center justify-between rounded-lg bg-ink px-5 py-3 text-white">
        <div>
          <div className="font-semibold flex items-center gap-2">
            <span>{dashboardView?.name || "Tổng quan kinh doanh 2026"}</span>
            {isFavorited && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/20 px-2.5 py-0.5 text-xs font-medium text-amber-200">
                <Star className="size-3.5 fill-amber-400 text-amber-400" />
                Yêu thích
              </span>
            )}
            {activeCustomView && (
              <span className="rounded bg-white/20 px-2 py-0.5 text-xs text-white">
                View: {activeCustomView.name}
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
            {t("dashboard.undo")}
          </Button>
          <Button
            variant="ghost"
            className="text-white hover:bg-white/10"
            disabled={!canFilter}
            onClick={handleResetFilters}
          >
            <RotateCcw className="size-4" />
            {t("dashboard.reset")}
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
      ) : isCustomWorkbook && parsedDef?.previewType === "TABULAR" ? (
        (() => {
          const canFilter = dashboardView?.canFilter ?? true;
          const allSeries = parsedDef.primarySeries || [];
          const queryLower = tabularSearch.trim().toLowerCase();
          const filteredSeries = allSeries.filter((item) => {
            const matchCat = tabularCategory === "ALL" || item.name === tabularCategory;
            const matchQuery = !queryLower || item.name.toLowerCase().includes(queryLower);
            return matchCat && matchQuery;
          });
          const slicedSeries = filteredSeries.slice(0, top);
          const filteredRows = (parsedDef.sampleRows || []).filter((row) => {
            const labelVal = parsedDef.labelColumn ? String(row[parsedDef.labelColumn] ?? "") : "";
            const matchCat = tabularCategory === "ALL" || labelVal === tabularCategory;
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
              <Card>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Lọc theo {parsedDef.labelColumn || "Danh mục"}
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
                      title={`${parsedDef.metricColumn || "Giá trị"} theo ${parsedDef.labelColumn || "Danh mục"}`}
                      subtitle={`Top ${slicedSeries.length} mục từ ${parsedDef.fileName || "tệp"}`}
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
                              color: "white",
                            }}
                          />
                          <Bar dataKey="value" fill="#C62828" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartCard>
                    <ChartCard
                      title={
                        parsedDef.secondarySeries && parsedDef.secondarySeries.length > 0
                          ? `${parsedDef.metricColumn || "Giá trị"} theo ${parsedDef.secondaryLabelColumn || "Nhóm"}`
                          : `Tỷ trọng theo ${parsedDef.labelColumn || "Danh mục"}`
                      }
                      subtitle={`Dữ liệu trích xuất từ ${parsedDef.fileName || "tệp"}`}
                      loading={loading}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={(parsedDef.secondarySeries &&
                            parsedDef.secondarySeries.length > 0 &&
                            tabularCategory === "ALL" &&
                            !queryLower
                              ? parsedDef.secondarySeries
                              : slicedSeries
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
                              color: "white",
                            }}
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
                                <th key={col} className="px-2 py-2 font-medium whitespace-nowrap">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {filteredRows.map((row, idx) => (
                              <tr key={idx} className="border-b border-border/50 hover:bg-muted/40">
                                {parsedDef.columns!.slice(0, 10).map((col) => (
                                  <td key={col} className="px-2 py-1.5 whitespace-nowrap">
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
      ) : isCustomWorkbook ? (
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
                  Tài liệu này chưa có dữ liệu dạng bảng (.xlsx, .csv, .tsv, .json) để tự động sinh
                  biểu đồ.
                </p>
              )}
              {dashboardView?.description && (
                <p className="mt-2 text-sm text-muted-foreground">{dashboardView.description}</p>
              )}
            </div>
            <div className="flex gap-2">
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
      ) : (
      <div className="grid gap-4 xl:grid-cols-[1fr_240px]">
        <div className="space-y-4">
          {/* UC18 Interactive Actions Strip */}
          {dashboardActions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-xs shadow-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <MousePointerClick className="size-3.5 text-primary" />
                Hành động tương tác (UC18):
              </span>
              {dashboardActions.map((act) => {
                const isUrl = (act.actionType || act.type || "").toUpperCase() === "URL";
                const isActive =
                  highlightedActionName === act.name ||
                  ((act.actionType || act.type || "").toUpperCase() === "FILTER" && selected != null);
                return (
                  <button
                    key={act.id}
                    type="button"
                    disabled={
                      !canFilter &&
                      (act.actionType || act.type || "").toUpperCase() === "FILTER"
                    }
                    onClick={() => executeDashboardAction(act)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      isActive
                        ? "border-primary bg-primary-tint text-primary font-medium"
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
            subtitle={`Tổng: ${totalSales} triệu (${sales.length} bản ghi) · Nhấp vào cột để lọc`}
            loading={loading}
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
                      color: "white",
                    }}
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
            subtitle="Phân bố tương đối theo khu vực"
            loading={loading}
          >
            <div className="relative flex h-full items-center justify-center">
              <svg
                viewBox="0 0 300 180"
                className="h-full w-full"
                role="img"
                aria-label="Bản đồ doanh số theo vùng"
              >
                <path
                  d="M132 8l35 24-12 35 19 28-22 31-4 44-35-16 5-35-22-25 20-34-8-31z"
                  fill="#111827"
                />
                <path d="M168 33l45 18 12 36-36 17-17-30z" fill="#9CA3AF" />
                <path d="M113 121l-44 12-26 33 72 6z" fill="#D1D5DB" />
                <circle cx="150" cy="94" r="7" fill="#C62828" />
              </svg>
              <div className="absolute bottom-0 text-xs text-muted-foreground">
                {visibleRegions.join(" · ")}
              </div>
            </div>
          </ChartCard>
          <ChartCard title={`Top ${top} sản phẩm`} loading={loading}>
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
                    color: "white",
                  }}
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
                    color: "white",
                  }}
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
                <option>Miền Bắc</option>
                <option>Miền Trung</option>
                <option>Miền Nam</option>
                <option>Tây Nguyên</option>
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
                className="w-full flex items-center justify-center gap-1.5 text-xs"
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
      <div className="mt-4 text-xs text-muted-foreground">
        Cập nhật dữ liệu lần cuối (dataAsOf):{" "}
        {dashboardView?.dataAsOf
          ? new Date(dashboardView.dataAsOf).toLocaleString("vi-VN")
          : "31/10/2026 02:00"}
      </div>

      <ShareDialog open={share} onOpenChange={setShare} />
      <ExportDialog
        open={exp}
        onOpenChange={setExp}
        dashboardId={dashboardView?.id || activeDashboardId}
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
    </>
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
