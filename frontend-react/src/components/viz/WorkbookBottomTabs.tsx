import { BarChart3, Database, LayoutDashboard, Plus } from "lucide-react";
import { cn } from "../ui";

export interface WorkbookBottomTabsProps {
  workbookId: string;
  activeTab: { kind: "DATASOURCE" | "SHEET" | "DASHBOARD"; id?: string };
  sheets: Array<{ id: string; name: string }>;
  dashboards: Array<{ id: string; name: string }>;
  readOnly?: boolean;
  onSelectTab: (tab: { kind: "DATASOURCE" | "SHEET" | "DASHBOARD"; id?: string }) => void;
  onCreateSheet?: () => void;
  onCreateDashboard?: () => void;
}

export function WorkbookBottomTabs({
  workbookId,
  activeTab,
  sheets,
  dashboards,
  readOnly = false,
  onSelectTab,
  onCreateSheet,
  onCreateDashboard,
}: WorkbookBottomTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={`Thanh tab Workbook ${workbookId}`}
      className="mt-5 flex flex-wrap items-center gap-1 overflow-x-auto rounded-xl border bg-white px-2.5 py-2 shadow-xs"
    >
      {!readOnly && (
        <button
          type="button"
          role="tab"
          aria-selected={activeTab.kind === "DATASOURCE"}
          onClick={() => onSelectTab({ kind: "DATASOURCE" })}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
            activeTab.kind === "DATASOURCE"
              ? "bg-primary-tint text-primary font-semibold"
              : "text-muted-foreground hover:bg-muted hover:text-ink",
          )}
        >
          <Database className="size-3.5" />
          <span>Nguồn dữ liệu</span>
        </button>
      )}

      {dashboards.map((dash) => {
        const isActive = activeTab.kind === "DASHBOARD" && activeTab.id === dash.id;
        return (
          <button
            key={`dash-${dash.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectTab({ kind: "DASHBOARD", id: dash.id })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              isActive
                ? "border border-primary-border bg-primary-tint font-semibold text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-ink",
            )}
          >
            <LayoutDashboard className="size-3.5" />
            <span className="max-w-[180px] truncate">{dash.name}</span>
          </button>
        );
      })}

      {sheets.map((sheet) => {
        const isActive = activeTab.kind === "SHEET" && activeTab.id === sheet.id;
        return (
          <button
            key={`sheet-${sheet.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectTab({ kind: "SHEET", id: sheet.id })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              isActive
                ? "border border-primary-border bg-primary-tint font-semibold text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-ink",
            )}
          >
            <BarChart3 className="size-3.5" />
            <span className="max-w-[180px] truncate">{sheet.name}</span>
          </button>
        );
      })}

      {!readOnly && onCreateSheet && (
        <button
          type="button"
          onClick={onCreateSheet}
          className="inline-flex items-center gap-1 rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary"
        >
          <Plus className="size-3.5" />
          <span>Sheet</span>
        </button>
      )}

      {!readOnly && onCreateDashboard && (
        <button
          type="button"
          onClick={onCreateDashboard}
          className="inline-flex items-center gap-1 rounded-lg border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary"
        >
          <Plus className="size-3.5" />
          <span>Dashboard</span>
        </button>
      )}
    </div>
  );
}

export default WorkbookBottomTabs;
