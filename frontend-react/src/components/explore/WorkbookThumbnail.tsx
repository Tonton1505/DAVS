import { useEffect, useState } from "react";
import { BarChart3, FileSpreadsheet } from "lucide-react";
import { workbookService } from "../../services/workbook.service";
import {
  buildMiniChartPreview,
  workbookThumbnailCache,
  type MiniChartPreview,
} from "../../pages/creator/explore-utils";

interface WorkbookThumbnailProps {
  workbookId: string;
  name: string;
  version: number;
  onClick?: () => void;
}

const BAR_COLORS = ["#C62828", "#1D4ED8", "#0F766E", "#D97706", "#4B5563", "#7C3AED"];

export function WorkbookThumbnail({ workbookId, name, version, onClick }: WorkbookThumbnailProps) {
  const [preview, setPreview] = useState<MiniChartPreview | null>(
    () => workbookThumbnailCache.get(workbookId) ?? null,
  );

  useEffect(() => {
    if (workbookThumbnailCache.has(workbookId)) return;
    if (typeof workbookService.getDataset !== "function") return;
    let ignore = false;
    Promise.resolve(workbookService.getDataset(workbookId, { preview: true }))
      .then((dataset) => {
        if (ignore) return;
        const built = buildMiniChartPreview(dataset);
        if (built && built.bars.length > 0) {
          workbookThumbnailCache.set(workbookId, built);
          setPreview(built);
        }
      })
      .catch(() => {
        // Non-fatal: keep crisp fallback card preview without triggering extra renders
      });
    return () => {
      ignore = true;
    };
  }, [workbookId]);

  const activePreview = workbookThumbnailCache.get(workbookId) ?? preview;

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`workbook-thumbnail-${workbookId}`}
      data-has-real-chart={activePreview ? "true" : "false"}
      aria-label={`Mở Dashboard ${name}`}
      className="group/thumb relative block h-32 w-full overflow-hidden rounded-lg border border-border/70 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-3 text-left transition-colors hover:border-primary/40"
    >
      {activePreview ? (
        <div className="flex h-full flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 truncate font-medium text-ink">
              <BarChart3 className="size-3 shrink-0 text-primary" />
              <span className="truncate">
                {activePreview.measure} theo {activePreview.dimension}
              </span>
            </span>
            <span className="shrink-0 rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground shadow-2xs">
              {activePreview.totalRows.toLocaleString("vi-VN")} dòng
            </span>
          </div>

          <div className="flex flex-1 items-end gap-1.5 pt-2">
            {activePreview.bars.map((bar, idx) => (
              <div
                key={`${bar.label}-${idx}`}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1 min-w-0"
                title={`${bar.label}: ${bar.value.toLocaleString("vi-VN")}`}
              >
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-sm transition-opacity group-hover/thumb:opacity-90"
                    style={{
                      height: `${Math.round(bar.ratio * 100)}%`,
                      backgroundColor: BAR_COLORS[idx % BAR_COLORS.length],
                    }}
                  />
                </div>
                <span className="w-full truncate text-center text-[9px] text-muted-foreground">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
          <div className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
            <FileSpreadsheet className="size-5" />
          </div>
          <div className="text-[11px] font-medium text-muted-foreground">
            Workbook · Phiên bản v{version}
          </div>
        </div>
      )}
    </button>
  );
}

export default WorkbookThumbnail;
