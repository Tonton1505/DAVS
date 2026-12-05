import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Copy,
  GripVertical,
  Image as ImageIcon,
  Layers,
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
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import { Button, Input, Label, PageHeader, Select, Textarea } from "../../components/ui";
import ActionsDrawer from "./ActionsDrawer";
import { useUIStore } from "../../stores/ui.store";
import { extractApiError } from "../../lib/axios/client";
import {
  DEFAULT_WORKBOOK_ID,
  vizService,
  type DashboardActionDto,
  type DashboardDto,
  type DashboardTileDto,
} from "../../services/viz.service";

interface AvailableSheetItem {
  id: string;
  name: string;
}

interface DashboardSnapshot {
  dashboardName: string;
  description: string;
  sizeMode: string;
  tiles: DashboardTileDto[];
  actions: DashboardActionDto[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FALLBACK_AVAILABLE_SHEETS: AvailableSheetItem[] = [
  { id: "Doanh số theo tháng", name: "Doanh số theo tháng" },
  { id: "Doanh số theo vùng", name: "Doanh số theo vùng" },
  { id: "Top sản phẩm", name: "Top sản phẩm" },
  { id: "Cơ cấu kênh", name: "Cơ cấu kênh" },
  { id: "Hiệu suất bán hàng theo nhân viên", name: "Hiệu suất bán hàng theo nhân viên" },
];

const DEFAULT_DESCRIPTION =
  "Nguồn: Hệ thống phân tích bán hàng DAVS, cập nhật định kỳ lúc 02:00";

const DEFAULT_TILES: DashboardTileDto[] = [
  {
    id: "tile-1",
    tileType: "SHEET",
    sheetId: "Doanh số theo tháng",
    title: "Doanh số theo tháng",
    x: 0,
    y: 0,
    width: 6,
    height: 4,
  },
  {
    id: "tile-2",
    tileType: "SHEET",
    sheetId: "Doanh số theo vùng",
    title: "Doanh số theo vùng",
    x: 6,
    y: 0,
    width: 6,
    height: 4,
  },
  {
    id: "tile-3",
    tileType: "SHEET",
    sheetId: "Top sản phẩm",
    title: "Top sản phẩm",
    x: 0,
    y: 4,
    width: 6,
    height: 4,
  },
  {
    id: "tile-4",
    tileType: "SHEET",
    sheetId: "Cơ cấu kênh",
    title: "Cơ cấu kênh",
    x: 6,
    y: 4,
    width: 6,
    height: 4,
  },
];

const DEFAULT_ACTIONS: DashboardActionDto[] = [
  {
    id: "act-1",
    name: "Lọc theo vùng",
    actionType: "FILTER",
    triggerEvent: "SELECT",
    sourceSheetId: "Doanh số theo tháng",
    targetSheetId: "Top sản phẩm",
    config: { highlight: true },
  },
];

const MAX_HISTORY = 50;

export default function DashboardDesignerPage() {
  const nav = useNavigate();
  const { id: routeId } = useParams<{ id?: string }>();
  const toast = useUIStore((s) => s.toast);

  const isNewRoute = routeId === "new";
  const initialWorkbookId =
    routeId && routeId !== "new" && routeId !== "wb-default" && UUID_REGEX.test(routeId)
      ? routeId
      : DEFAULT_WORKBOOK_ID;

  const [activeWorkbookId, setActiveWorkbookId] = useState<string>(initialWorkbookId);
  const [savedDashboardId, setSavedDashboardId] = useState<string | null>(null);
  const [savedDashboards, setSavedDashboards] = useState<DashboardDto[]>([]);
  const [availableSheets, setAvailableSheets] = useState<AvailableSheetItem[]>(
    FALLBACK_AVAILABLE_SHEETS,
  );

  const [dashboardName, setDashboardName] = useState("Tổng quan kinh doanh");
  const [description, setDescription] = useState(DEFAULT_DESCRIPTION);
  const [sizeMode, setSizeMode] = useState("AUTOMATIC");
  const [device, setDevice] = useState<"desktop" | "tablet" | "phone">("desktop");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"actions" | "tooltip">("actions");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Tiles on 12-column grid
  const [tiles, setTiles] = useState<DashboardTileDto[]>(DEFAULT_TILES);
  // Actions for UC18
  const [actions, setActions] = useState<DashboardActionDto[]>(DEFAULT_ACTIONS);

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
    setPast([]);
    setFuture([]);
    setSaveError(null);
  }, []);

  // Load real workbook sheets (VAL-VIZ-14) and persisted dashboard on mount / route change
  useEffect(() => {
    let cancelled = false;

    const loadInitialData = async () => {
      let resolvedWbId =
        routeId && routeId !== "new" && routeId !== "wb-default" && UUID_REGEX.test(routeId)
          ? routeId
          : DEFAULT_WORKBOOK_ID;

      // 1. If routeId is a UUID, check if it's an existing saved dashboard ID first
      if (routeId && UUID_REGEX.test(routeId) && typeof vizService.getDashboard === "function") {
        try {
          const existing = await vizService.getDashboard(DEFAULT_WORKBOOK_ID, routeId);
          if (!cancelled && existing) {
            applyDashboardToState(existing);
            resolvedWbId = existing.workbookId || DEFAULT_WORKBOOK_ID;
          }
        } catch {
          // routeId may be a workbookId rather than a dashboardId; continue below
        }
      }

      // 2. Load saved dashboards list for the workbook
      if (typeof vizService.getDashboards === "function") {
        try {
          const list = await vizService.getDashboards(resolvedWbId);
          if (!cancelled && Array.isArray(list)) {
            setSavedDashboards(list);
            if (!isNewRoute && list.length > 0 && !(routeId && UUID_REGEX.test(routeId))) {
              const latest = [...list].sort(
                (a, b) =>
                  new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
              )[0];
              if (latest) {
                applyDashboardToState(latest);
              }
            }
          }
        } catch {
          // Keep default state if offline or mocked
        }
      }

      // 3. Load real sheets in the same workbook (VAL-VIZ-14)
      if (typeof vizService.getSheets === "function") {
        try {
          const sheets = await vizService.getSheets(resolvedWbId);
          if (!cancelled && Array.isArray(sheets) && sheets.length > 0) {
            setAvailableSheets(sheets.map((s) => ({ id: s.id, name: s.name })));
          }
        } catch {
          // Keep fallback sheets if API unavailable
        }
      }
    };

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [routeId, isNewRoute, applyDashboardToState]);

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

  // BUS-VIZ-08: Warning when dashboard has more than 10 objects
  const overTenObjects = tiles.length > 10;

  const handleAddSheetTile = (sheet: AvailableSheetItem | string) => {
    const sheetObj: AvailableSheetItem =
      typeof sheet === "string" ? { id: sheet, name: sheet } : sheet;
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
    };
    setTiles((prev) => [...prev, newTile]);
    toast(`Đã thêm sheet "${sheetObj.name}" vào dashboard`);
  };

  const handleAddObjectTile = (type: string, title: string) => {
    pushHistory();
    tileCounterRef.current += 1;
    const newTile: DashboardTileDto = {
      id: `tile-${tileCounterRef.current}`,
      tileType: type,
      title,
      content: type === "TEXT" ? "Nhập ghi chú hoặc phân tích tại đây..." : undefined,
      x: 0,
      y: Math.floor(tiles.length / 2) * 4,
      width: type === "FILTER" ? 12 : 6,
      height: 2,
    };
    setTiles((prev) => [...prev, newTile]);
    toast(`Đã thêm đối tượng "${title}"`);
  };

  const handleDeleteTile = (id: string) => {
    pushHistory();
    setTiles((prev) => prev.filter((t) => t.id !== id));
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

  const handleWidthChange = (tileId: string, delta: number) => {
    pushHistory();
    setTiles((prev) =>
      prev.map((t) => {
        if (t.id !== tileId) return t;
        const nextW = Math.max(2, Math.min(12, t.width + delta));
        return { ...t, width: nextW };
      }),
    );
  };

  const handleTileContentChange = (tileId: string, content: string) => {
    pushHistory();
    setTiles((prev) => prev.map((t) => (t.id === tileId ? { ...t, content } : t)));
  };

  const handleActionsChange = (nextActions: DashboardActionDto[]) => {
    pushHistory();
    setActions(nextActions);
  };

  const handleStartNewDashboard = () => {
    pushHistory();
    setSavedDashboardId(null);
    setDashboardName("");
    setDescription(DEFAULT_DESCRIPTION);
    setSizeMode("AUTOMATIC");
    setTiles([]);
    setActions([]);
    setSaveError(null);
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
      if (isNewRoute && saved.id) {
        nav(`/dashboards/${saved.id}/design`, { replace: true });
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
    <div className="-m-6">
      {/* Top Header */}
      <div className="border-b bg-white px-6 py-3">
        <PageHeader
          title={`Thiết kế · ${dashboardName || "Dashboard mới"}`}
          eyebrow="Dashboard Designer › Visual Analytics Studio (UC17 & UC18)"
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

      <div className="grid min-h-[calc(100vh-8rem)] grid-cols-[230px_1fr_280px] max-lg:hidden">
        {/* Left Sidebar: Available Sheets & Objects Palette */}
        <aside className="border-r bg-white p-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
              Sheets khả dụng
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {availableSheets.map((s) => (
              <div
                key={s.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("sheet", JSON.stringify(s));
                }}
                className="group relative cursor-grab rounded-lg border bg-white p-2.5 shadow-sm hover:border-ink hover:shadow transition-all"
              >
                <div className="mb-2 flex h-12 items-end gap-1 rounded bg-muted/60 p-2">
                  {[35, 60, 45, 80, 65].map((h, i) => (
                    <span key={i} className="flex-1 bg-ink/80 rounded-t-sm" style={{ height: `${h}%` }} />
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <GripVertical className="size-3 text-muted-foreground shrink-0" />
                    <span className="font-medium truncate">{s.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddSheetTile(s)}
                    className="p-1 hover:text-primary"
                    title="Thêm vào Dashboard"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <span className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
              Đối tượng hỗ trợ
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[
              { type: "TEXT", label: "Văn bản", icon: Type },
              { type: "IMAGE", label: "Hình ảnh", icon: ImageIcon },
              { type: "FILTER", label: "Bộ lọc", icon: SlidersHorizontal },
              { type: "PARAMETER", label: "Tham số", icon: Layers },
            ].map((obj) => {
              const Icon = obj.icon;
              return (
                <button
                  key={obj.type}
                  type="button"
                  onClick={() => handleAddObjectTile(obj.type, obj.label)}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-lg border bg-white p-3 text-xs hover:border-ink hover:bg-muted/40 transition-all shadow-sm"
                >
                  <Icon className="size-4 text-muted-foreground" />
                  <span>{obj.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Central Workspace: 12-Column Grid Canvas */}
        <main
          className="dot-grid flex flex-col items-center overflow-auto bg-muted/40 p-6"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const raw = e.dataTransfer.getData("sheet");
            if (!raw) return;
            try {
              const parsed = JSON.parse(raw) as AvailableSheetItem;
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
          {/* Save error alert (e.g. ERR-VIZ-05 duplicate name, VAL-VIZ-12) */}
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
            className={`min-h-[640px] rounded-xl border bg-white p-6 shadow-sm transition-all duration-300 ${
              device === "phone"
                ? "w-[380px]"
                : device === "tablet"
                  ? "w-[768px]"
                  : "w-full max-w-5xl"
            }`}
          >
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  {dashboardName || "Dashboard chưa đặt tên"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Lưới 12 cột · {tiles.length} đối tượng · Chế độ {device}
                </p>
                {description.trim() && (
                  <p className="mt-1 text-[11px] text-muted-foreground italic">
                    {description}
                  </p>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                Kéo thả các cạnh hoặc bấm nút +/- để căn chỉnh độ rộng cột
              </div>
            </div>

            {/* 12-Column Grid Container */}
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

                return (
                  <div
                    key={tile.id}
                    style={{
                      gridColumn:
                        device === "desktop"
                          ? `span ${tile.width} / span ${tile.width}`
                          : undefined,
                    }}
                    className={`group relative rounded-lg border bg-white p-4 shadow-sm transition-all hover:border-ink ${colSpan}`}
                  >
                    {/* Tile Header */}
                    <div className="flex items-center justify-between border-b pb-2">
                      <div className="font-semibold text-xs truncate max-w-[180px]">
                        {tile.title}
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-[10px] text-muted-foreground mr-1">
                          {tile.width}/12 cột
                        </span>
                        <button
                          type="button"
                          onClick={() => handleWidthChange(tile.id, -1)}
                          disabled={tile.width <= 2}
                          className="rounded px-1.5 py-0.5 text-xs bg-muted hover:bg-border disabled:opacity-30"
                          title="Giảm độ rộng"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWidthChange(tile.id, 1)}
                          disabled={tile.width >= 12}
                          className="rounded px-1.5 py-0.5 text-xs bg-muted hover:bg-border disabled:opacity-30"
                          title="Tăng độ rộng"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateTile(tile)}
                          className="p-1 hover:text-primary"
                          title="Nhân bản"
                        >
                          <Copy className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTile(tile.id)}
                          className="p-1 hover:text-primary"
                          title="Xóa"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Tile Body Preview */}
                    <div className="mt-3">
                      {tile.tileType === "SHEET" ? (
                        <div className="flex h-36 items-end gap-1.5 rounded bg-muted/40 p-3">
                          {[30, 48, 62, 75, 58, 92, 85, 96].map((h, idx) => (
                            <span
                              key={idx}
                              className={`flex-1 rounded-t-sm ${
                                idx === 5 ? "bg-primary" : "bg-ink/80"
                              }`}
                              style={{ height: `${h}%` }}
                            />
                          ))}
                        </div>
                      ) : tile.tileType === "TEXT" ? (
                        <Textarea
                          className="h-28 text-xs font-sans"
                          value={tile.content ?? ""}
                          onChange={(e) => handleTileContentChange(tile.id, e.target.value)}
                          placeholder="Nhập văn bản mô tả..."
                        />
                      ) : tile.tileType === "FILTER" ? (
                        <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                          <Label>Bộ lọc nhanh: Vùng kinh doanh</Label>
                          <Select className="mt-1 w-full text-xs">
                            <option>Tất cả vùng</option>
                            <option>Miền Bắc</option>
                            <option>Miền Trung</option>
                            <option>Miền Nam</option>
                          </Select>
                        </div>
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
          </div>
        </main>

        {/* Right Sidebar: Dashboard Properties & Device Preview */}
        <aside className="border-l bg-white p-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm">Thuộc tính Dashboard</div>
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
              <Label required>Tên dashboard (BUS-VIZ-05)</Label>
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
                          ? "border-primary bg-primary-tint text-primary font-semibold"
                          : "hover:bg-muted text-muted-foreground"
                      }`}
                    >
                      <Icon className="size-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t pt-4 space-y-2">
              <Button
                className="w-full text-xs"
                onClick={() => {
                  setDrawerTab("actions");
                  setDrawerOpen(true);
                }}
              >
                <MousePointerClick className="size-4" />
                Cấu hình tương tác (UC18)
              </Button>
              <Button
                className="w-full text-xs"
                onClick={() => {
                  setDrawerTab("tooltip");
                  setDrawerOpen(true);
                }}
              >
                <Type className="size-4" />
                Chỉnh sửa Tooltip (UC18)
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <div className="m-6 rounded-xl border border-primary-border bg-primary-tint p-6 text-center lg:hidden">
        Vui lòng dùng máy tính để chỉnh sửa và thiết kế dashboard
      </div>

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
        availableSheets={availableSheets}
        actions={actions}
        onActionsChange={handleActionsChange}
        workbookId={activeWorkbookId}
        dashboardId={savedDashboardId}
        initialTab={drawerTab}
      />
    </div>
  );
}
