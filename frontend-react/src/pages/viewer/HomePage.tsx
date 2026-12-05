import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Database,
  FileSpreadsheet,
  FileText,
  Folder,
  Layers,
  LayoutDashboard,
  Star,
  Upload,
  WandSparkles,
} from "lucide-react";
import { useNavigate } from "react-router";
import { Button, Card, PageHeader, Progress, SkeletonRows } from "../../components/ui";
import { useAuthStore } from "../../stores/auth.store";
import { useWorkbookStore } from "../../stores/workbook.store";
import { useFavoriteStore } from "../../stores/favorite.store";
import { useI18n } from "../../i18n";
import { projectService, type ProjectDto } from "../../services/project.service";
import { formatPermissionMode } from "../../services/permission.service";
import { userService, type LicensePoolDto } from "../../services/user.service";
import { dashboardService } from "../../services/dashboard.service";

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
    return obj && (obj.previewType || obj.fileName || (obj.primarySeries && obj.primarySeries.length > 0))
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
  const favoriteIds = useFavoriteStore((s) => s.favoriteIds);
  const { t } = useI18n();
  const [licenses, setLicenses] = useState<LicensePoolDto[]>([]);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [previews, setPreviews] = useState<Record<string, ParsedPreview | null>>({});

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

  return (
    <>
      <PageHeader
        title={`${t("home.greeting")}${name ? `, ${name}` : ""}`}
        eyebrow="DAVS"
        actions={
          role === "creator" || role === "admin" ? (
            <Button variant="primary" onClick={() => nav("/data-sources/new")}>
              <Database className="size-4" />
              {t("home.connectData")}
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
              const licenseTitle =
                pool.role === "CREATOR"
                  ? t("home.licenseCreator")
                  : pool.role === "EXPLORER"
                    ? t("home.licenseExplorer")
                    : pool.role === "VIEWER"
                      ? t("home.licenseViewer")
                      : ROLE_LABELS[pool.role] ?? pool.role;
              return (
                <Kpi
                  key={pool.role}
                  title={licenseTitle}
                  value={`${pool.used} / ${pool.total}`}
                  p={pct}
                />
              );
            })}
        </div>
      )}
      {(role === "creator" || role === "admin") && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Quick icon={Database} label={t("home.connectData")} onClick={() => nav("/data-sources/new")} />
          <Quick icon={WandSparkles} label={t("home.createSheet")} onClick={() => nav("/sheets/new/edit")} />
          <Quick
            icon={LayoutDashboard}
            label={t("home.designDashboard")}
            onClick={() => nav("/dashboards/new/design")}
          />
          <Quick icon={Upload} label={t("home.uploadWorkbook")} onClick={() => nav("/workbooks/upload")} />
        </div>
      )}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-base font-semibold">{t("common.projects")}</div>
          <Button variant="ghost" onClick={() => nav("/projects")}>
            {t("common.viewAll")} <ArrowRight className="size-4" />
          </Button>
        </div>
        {projectsLoading ? (
          <SkeletonRows />
        ) : projects.length === 0 ? (
          <Card className="text-sm text-muted-foreground">{t("home.noProjects")}</Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.slice(0, 6).map((p) => (
              <button
                key={p.id}
                onClick={() => nav("/projects")}
                className="flex items-start gap-3 rounded-xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-muted-foreground"
              >
                <span className="rounded-lg bg-muted p-3">
                  <Folder className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-ink">{p.name}</div>
                  {p.description && (
                    <div className="mt-1 truncate text-xs text-muted-foreground">{p.description}</div>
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
          <div className="text-base font-semibold">{t("home.recentDashboards")}</div>
          <Button variant="ghost" onClick={() => nav("/projects")}>
            {t("common.viewAll")} <ArrowRight className="size-4" />
          </Button>
        </div>
        {loading ? (
          <SkeletonRows />
        ) : items.length === 0 ? (
          <Card className="text-sm text-muted-foreground">
            {t("home.noDashboards")}
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((x) => {
              const hasLoadedPreview = Object.prototype.hasOwnProperty.call(previews, x.id);
              const preview = previews[x.id] ?? null;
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
                      {(x.favorite || favoriteIds.includes(x.id)) && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                          title={t("common.favorite")}
                        >
                          <Star className="size-3.5 fill-amber-400 text-amber-500" />
                          {t("common.favorite")}
                        </span>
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

  if (preview?.previewType === "TABULAR" && preview.primarySeries && preview.primarySeries.length > 0) {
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

function Quick({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Database;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border bg-white p-4 text-left font-medium hover:bg-muted"
    >
      <span className="rounded-lg bg-muted p-2">
        <Icon className="size-5" />
      </span>
      {label}
    </button>
  );
}
