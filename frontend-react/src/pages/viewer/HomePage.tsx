import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Compass,
  Database,
  FileSpreadsheet,
  FileText,
  Folder,
  Layers,
  LayoutDashboard,
  MousePointerClick,
  Share2,
  Sparkles,
  Star,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router";
import { Badge, Button, Card, PageHeader, Progress, SkeletonRows } from "../../components/ui";
import { useAuthStore } from "../../stores/auth.store";
import { useWorkbookStore } from "../../stores/workbook.store";
import { projectService, type ProjectDto } from "../../services/project.service";
import { formatPermissionMode } from "../../services/permission.service";
import { userService, type LicensePoolDto } from "../../services/user.service";
import { dashboardService } from "../../services/dashboard.service";
import { portalService } from "../../services/portal.service";

const ONBOARDING_STORAGE_KEY = "davs-home-onboarding-collapsed";

function readOnboardingCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

interface ParsedPreview {
  fileName?: string;
  extension?: string;
  sizeBytes?: number;
  previewType?: "TABULAR" | "TABLEAU" | "FILE";
  totalRows?: number;
  columns?: string[];
  labelColumn?: string;
  metricColumn?: string;
  primarySeries?: Array<{ name: string; value: number }>;
  sheets?: string[];
  dashboards?: string[];
  datasources?: string[];
}

function parseDefinitionPreview(raw?: string | null): ParsedPreview | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as ParsedPreview;
    return obj &&
      (obj.previewType || obj.fileName || (obj.primarySeries && obj.primarySeries.length > 0))
      ? obj
      : null;
  } catch {
    return null;
  }
}

function formatFileSize(bytes?: number): string {
  if (bytes == null || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

const ROLE_LABELS: Record<LicensePoolDto["role"], string> = {
  SITE_ADMIN: "Giấy phép Site Admin",
  CREATOR: "Giấy phép Creator",
  EXPLORER: "Giấy phép Explorer",
  VIEWER: "Giấy phép Viewer",
};

export default function HomePage() {
  const nav = useNavigate();
  const { role, name } = useAuthStore();
  const { items, loading, load } = useWorkbookStore();
  const [licenses, setLicenses] = useState<LicensePoolDto[]>([]);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [previews, setPreviews] = useState<Record<string, ParsedPreview | null>>({});
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
  const [onboardingCollapsed, setOnboardingCollapsed] = useState<boolean>(readOnboardingCollapsed);

  const canAuthor = role === "creator" || role === "admin";

  const toggleOnboarding = () => {
    setOnboardingCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(ONBOARDING_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    load();
    let cancelled = false;

    projectService
      .list()
      .then((data) => {
        if (!cancelled) setProjects(data);
      })
      .catch(() => {
        if (!cancelled) setProjects([]);
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });

    if (typeof portalService?.listFavorites === "function") {
      portalService
        .listFavorites()
        .then((favs) => {
          if (!cancelled) {
            setFavoriteIds(new Set(favs.map((f) => f.resourceId)));
          }
        })
        .catch(() => {
          if (!cancelled) setFavoriteIds(new Set());
        });
    }

    if (role === "admin") {
      userService
        .listLicenses()
        .then((data) => {
          if (!cancelled) setLicenses(data);
        })
        .catch(() => {
          if (!cancelled) setLicenses([]);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [load, role]);

  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;
    const targets = items.slice(0, 12);

    Promise.allSettled(
      targets.map(async (item) => {
        const view = await dashboardService.getView(item.id);
        return { id: item.id, preview: parseDefinitionPreview(view.definition) };
      }),
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, ParsedPreview | null> = {};
      results.forEach((res, idx) => {
        const targetId = targets[idx].id;
        next[targetId] = res.status === "fulfilled" ? res.value.preview : null;
      });
      setPreviews((prev) => ({ ...prev, ...next }));
    });

    return () => {
      cancelled = true;
    };
  }, [items]);

  const firstDashboardRoute = items.length > 0 ? `/dashboards/${items[0].id}` : "/recents";

  return (
    <>
      <PageHeader
        title={`Xin chào${name ? `, ${name}` : ""}`}
        eyebrow="DAVS"
        actions={
          canAuthor ? (
            <Button variant="primary" onClick={() => nav("/data-sources/new")}>
              <Database className="size-4" />
              Kết nối dữ liệu
            </Button>
          ) : undefined
        }
      />

      {role === "admin" && licenses.length > 0 && (
        <div className="mb-6 grid gap-4 md:grid-cols-3">
          {licenses
            .filter((l) => l.role !== "SITE_ADMIN")
            .map((pool) => {
              const pct = pool.total > 0 ? Math.round((pool.used / pool.total) * 100) : 0;
              return (
                <Kpi
                  key={pool.role}
                  title={ROLE_LABELS[pool.role] ?? pool.role}
                  value={`${pool.used} / ${pool.total}`}
                  p={pct}
                />
              );
            })}
        </div>
      )}

      {/* Tableau-style 4-step Onboarding Quickstart Strip (tailored for Author vs Viewer/Explorer) */}
      <section aria-label="Bắt đầu nhanh với DAVS (4 bước)" className="mb-6">
        <div className="rounded-xl border bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                <Sparkles className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Bắt đầu nhanh với DAVS (4 bước)
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {canAuthor
                    ? "Đi theo 4 bước chuẩn Tableau Cloud để biến file dữ liệu thành Dashboard sống chỉ trong vài phút."
                    : "4 bước nhanh giúp bạn khám phá, lọc chéo tương tác, lưu Yêu thích và xuất báo cáo ngay."}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant={onboardingCollapsed ? "secondary" : "ghost"}
              aria-expanded={!onboardingCollapsed}
              onClick={toggleOnboarding}
              className="h-9 px-3 text-xs"
            >
              {onboardingCollapsed ? (
                <>
                  <ChevronDown className="size-4" />
                  <span>Mở lại</span>
                </>
              ) : (
                <>
                  <ChevronUp className="size-4" />
                  <span>Thu gọn</span>
                </>
              )}
            </Button>
          </div>

          {!onboardingCollapsed &&
            (canAuthor ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {/* Author Step 1 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 1</Badge>
                      <Upload className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">Tải dữ liệu lên</div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Nhập file Excel/CSV hoặc kết nối trực tiếp vào CSDL thật.
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => nav("/workbooks/upload")}
                      className="h-8 px-3 text-xs"
                    >
                      Tải lên Workbook
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/data-sources/new")}
                      className="h-8 px-2.5 text-xs"
                    >
                      Kết nối DB
                    </Button>
                  </div>
                </div>

                {/* Author Step 2 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 2</Badge>
                      <BarChart3 className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">
                      Kéo thả tạo biểu đồ (Sheet)
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Chọn file vừa tải, kéo cột chữ & cột số để vẽ 7 loại biểu đồ động.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/sheets/new/edit")}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Tạo Sheet biểu đồ</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Author Step 3 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 3</Badge>
                      <LayoutDashboard className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">
                      Ghép thành Dashboard sống
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Kéo các Sheet vào lưới 12 cột, thêm thẻ KPI và bật lọc chéo tức thì.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/dashboards/new/design")}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Thiết kế Dashboard</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Author Step 4 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 4</Badge>
                      <Share2 className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">
                      Chia sẻ & Xuất báo cáo
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Mở Khám phá / Dự án để phân quyền, chia sẻ và xuất PDF, Excel, PNG.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/projects")}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Mở Khám phá / Dự án</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {/* Viewer / Explorer Step 1 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 1</Badge>
                      <Compass className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">Khám phá Dự án</div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Duyệt danh sách Dự án và Workbook bạn được cấp quyền xem trong tổ chức.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => nav("/projects")}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Mở Khám phá / Dự án</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Viewer / Explorer Step 2 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 2</Badge>
                      <MousePointerClick className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">Xem & Lọc chéo</div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Mở Dashboard và bấm trực tiếp vào từng cột hoặc miếng biểu đồ để lọc chéo.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav(firstDashboardRoute)}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Xem Dashboard gần đây</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Viewer / Explorer Step 3 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 3</Badge>
                      <Bookmark className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">
                      Yêu thích & Bộ sưu tập
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Gắn sao báo cáo quan trọng hoặc gom vào Bộ sưu tập cá nhân để mở lại nhanh.
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/favorites")}
                      className="h-8 flex-1 px-2.5 text-xs"
                    >
                      Yêu thích
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/collections")}
                      className="h-8 flex-1 px-2.5 text-xs"
                    >
                      Bộ sưu tập
                    </Button>
                  </div>
                </div>

                {/* Viewer / Explorer Step 4 */}
                <div className="flex flex-col justify-between rounded-xl border bg-muted/25 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="dark">Bước 4</Badge>
                      <Share2 className="size-4 text-primary" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">
                      Xuất báo cáo & Chia sẻ
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Xem nhanh nội dung được đồng nghiệp gửi và tải PDF, Excel, CSV, PNG.
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => nav("/shared-with-me")}
                      className="h-8 w-full justify-between px-3 text-xs"
                    >
                      <span>Mở Chia sẻ với tôi</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-base font-semibold">Dự án</div>
          <Button variant="ghost" onClick={() => nav("/projects")}>
            Xem tất cả <ArrowRight className="size-4" />
          </Button>
        </div>
        {projectsLoading ? (
          <SkeletonRows />
        ) : projects.length === 0 ? (
          <Card className="text-sm text-muted-foreground">Chưa có dự án nào.</Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.slice(0, 6).map((p) => (
              <button
                key={p.id}
                onClick={() => nav(`/projects/${p.id}`)}
                className="flex items-start gap-3 rounded-xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-muted-foreground"
              >
                <span className="rounded-lg bg-muted p-3">
                  <Folder className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-ink">{p.name}</div>
                  {p.description && (
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {p.description}
                    </div>
                  )}
                  <div className="mt-2 inline-block rounded bg-muted px-2 py-0.5 text-[10px]">
                    {formatPermissionMode(p.permissionMode)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-base font-semibold">Dashboard gần đây</div>
          <Button variant="ghost" onClick={() => nav("/recents")}>
            Xem tất cả <ArrowRight className="size-4" />
          </Button>
        </div>
        {loading ? (
          <SkeletonRows />
        ) : items.length === 0 ? (
          <Card className="text-sm text-muted-foreground">
            Chưa có dashboard nào được xuất bản.
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((x) => {
              const hasLoadedPreview = Object.prototype.hasOwnProperty.call(previews, x.id);
              const preview = previews[x.id] ?? null;
              const isFavorite = favoriteIds.has(x.id) || Boolean(x.favorite);
              return (
                <button
                  key={x.id}
                  onClick={() => nav(`/dashboards/${x.id}`)}
                  className="overflow-hidden rounded-xl border bg-white text-left transition hover:-translate-y-0.5 hover:border-muted-foreground"
                >
                  <WorkbookPreviewThumb preview={preview} loading={!hasLoadedPreview} />
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="truncate">{x.name}</span>
                      {isFavorite && (
                        <Star
                          aria-label="Đã yêu thích"
                          className="size-4 shrink-0 fill-amber-400 text-amber-500"
                        />
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {x.project} · {x.updated}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

function WorkbookPreviewThumb({
  preview,
  loading,
}: {
  preview: ParsedPreview | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex h-32 items-center justify-center bg-muted/60 p-4 text-xs text-muted-foreground">
        Đang tải xem trước...
      </div>
    );
  }

  if (
    preview?.previewType === "TABULAR" &&
    preview.primarySeries &&
    preview.primarySeries.length > 0
  ) {
    const series = preview.primarySeries.slice(0, 7);
    const maxVal = Math.max(...series.map((s) => Math.abs(s.value)), 1);
    const maxIdx = series.reduce(
      (best, cur, idx) => (Math.abs(cur.value) > Math.abs(series[best].value) ? idx : best),
      0,
    );
    const ext = (preview.extension || "DATA").toUpperCase();

    return (
      <div className="relative flex h-32 flex-col justify-between bg-muted/70 px-4 pt-3 pb-3">
        <div className="flex items-center justify-between text-[10px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-ink shadow-xs">
            <FileSpreadsheet className="size-3 text-primary" />
            {ext}
          </span>
          <span className="truncate">
            {preview.totalRows ?? series.length} dòng · {preview.columns?.length ?? 0} cột
          </span>
        </div>
        <div className="mt-2 flex h-16 items-end gap-1.5">
          {series.map((pt, i) => {
            const pct = Math.max(12, Math.round((Math.abs(pt.value) / maxVal) * 100));
            return (
              <span
                key={`${pt.name}-${i}`}
                title={`${pt.name}: ${pt.value}`}
                className={`flex-1 rounded-t-xs transition-all ${i === maxIdx ? "bg-primary" : "bg-ink"}`}
                style={{ height: `${pct}%` }}
              />
            );
          })}
        </div>
      </div>
    );
  }

  if (preview?.previewType === "TABLEAU") {
    const sheets = preview.sheets ?? [];
    const dashboards = preview.dashboards ?? [];
    const datasources = preview.datasources ?? [];
    return (
      <div className="flex h-32 flex-col justify-between bg-muted/70 p-4">
        <div className="flex items-center justify-between text-[10px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-ink shadow-xs">
            <Layers className="size-3 text-primary" />
            {(preview.extension || "TWB").toUpperCase()}
          </span>
          <span>
            {dashboards.length} dashboard · {sheets.length} sheet
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 overflow-hidden">
          {(dashboards.length > 0 ? dashboards : sheets).slice(0, 3).map((label) => (
            <span
              key={label}
              className="max-w-full truncate rounded bg-white px-2 py-0.5 text-[11px] text-ink shadow-xs"
            >
              {label}
            </span>
          ))}
          {dashboards.length === 0 && sheets.length === 0 && (
            <span className="text-xs text-muted-foreground">
              {datasources.length} nguồn dữ liệu Tableau
            </span>
          )}
        </div>
      </div>
    );
  }

  if (preview?.fileName) {
    const ext = (preview.extension || preview.fileName.split(".").pop() || "FILE").toUpperCase();
    const size = formatFileSize(preview.sizeBytes);
    return (
      <div className="flex h-32 flex-col justify-between bg-muted/70 p-4">
        <div className="flex items-center justify-between text-[10px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-ink shadow-xs">
            <FileText className="size-3 text-primary" />
            {ext}
          </span>
          {size && <span>{size}</span>}
        </div>
        <div className="truncate text-xs text-muted-foreground">{preview.fileName}</div>
      </div>
    );
  }

  return (
    <div className="flex h-32 flex-col items-center justify-center gap-1.5 bg-muted/50 p-4 text-xs text-muted-foreground">
      <BarChart3 className="size-5 opacity-60" />
      <span>Xem chi tiết báo cáo</span>
    </div>
  );
}

function Kpi({ title, value, p }: { title: string; value: string; p: number }) {
  return (
    <Card>
      <div className="text-xs text-muted-foreground">{title}</div>
      <div className="my-3 text-[28px] font-semibold text-ink">{value}</div>
      <Progress value={p} />
    </Card>
  );
}
