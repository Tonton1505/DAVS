import { BarChart3, Database, LayoutDashboard, Plus } from "lucide-react";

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

export default function WorkbookBottomTabs({
  workbookId,
  activeTab,
  sheets,
  dashboards,
  readOnly = false,
  onSelectTab,
  onCreateSheet,
  onCreateDashboard,
}: WorkbookBottomTabsProps) {
  const isDatasourceActive = activeTab.kind === "DATASOURCE";

  return (
    <nav
      aria-label="Thanh chuyển tab Workbook"
      data-workbook-id={workbookId}
      className="sticky bottom-0 z-20 flex items-center gap-1 overflow-x-auto border-t bg-slate-50 px-4 py-1.5 text-xs shadow-sm"
    >
      <div role="tablist" aria-label="Danh sách tab Workbook" className="flex items-center gap-1">
        {/* Datasource Tab (hidden in Viewer readOnly mode) */}
      {!readOnly && (
        <>
          <button
            type="button"
            role="tab"
            aria-selected={isDatasourceActive}
            aria-current={isDatasourceActive ? "page" : undefined}
            onClick={() => onSelectTab({ kind: "DATASOURCE" })}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-t border-b-2 px-3 py-1.5 font-medium transition-colors ${
              isDatasourceActive
                ? "border-primary bg-white text-primary shadow-sm"
                : "border-transparent text-muted-foreground hover:bg-white/70 hover:text-ink"
            }`}
          >
            <Database className="size-3.5 shrink-0" />
            <span>Nguồn dữ liệu</span>
          </button>

          <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        </>
      )}

      {/* Sheet Tabs */}
      {sheets.map((sheet) => {
        const isActive = activeTab.kind === "SHEET" && activeTab.id === sheet.id;
        return (
          <button
            key={`sheet-${sheet.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelectTab({ kind: "SHEET", id: sheet.id })}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-t border-b-2 px-3 py-1.5 font-medium transition-colors ${
              isActive
                ? "border-primary bg-white text-primary shadow-sm"
                : "border-transparent text-muted-foreground hover:bg-white/70 hover:text-ink"
            }`}
          >
            <BarChart3 className="size-3.5 shrink-0" />
            <span className="max-w-[160px] truncate">{sheet.name}</span>
          </button>
        );
      })}

      {/* Dashboard Tabs */}
      {dashboards.map((dashboard) => {
        const isActive = activeTab.kind === "DASHBOARD" && activeTab.id === dashboard.id;
        return (
          <button
            key={`dashboard-${dashboard.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelectTab({ kind: "DASHBOARD", id: dashboard.id })}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-t border-b-2 px-3 py-1.5 font-medium transition-colors ${
              isActive
                ? "border-primary bg-white text-primary shadow-sm"
                : "border-transparent text-muted-foreground hover:bg-white/70 hover:text-ink"
            }`}
          >
            <LayoutDashboard className="size-3.5 shrink-0" />
            <span className="max-w-[160px] truncate">{dashboard.name}</span>
          </button>
        );
      })}

      {/* Create actions (hidden in readOnly mode) */}
      </div>
      {!readOnly && (
        <>
          <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          <button
            type="button"
            onClick={onCreateSheet}
            disabled={!onCreateSheet}
            title="Tạo Sheet mới"
            className="inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-white hover:text-primary disabled:opacity-40"
          >
            <Plus className="size-3.5" />
            <span>+ Sheet</span>
          </button>
          <button
            type="button"
            onClick={onCreateDashboard}
            disabled={!onCreateDashboard}
            title="Tạo Dashboard mới"
            className="inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-white hover:text-primary disabled:opacity-40"
          >
            <Plus className="size-3.5" />
            <span>+ Dashboard</span>
          </button>
        </>
      )}
    </nav>
  );
}
