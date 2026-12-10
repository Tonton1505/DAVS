import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderTree,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { ProjectTreeNodeDto } from "../../services/project.service";

interface ProjectTreeSidebarProps {
  nodes: ProjectTreeNodeDto[];
  activeProjectId?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectProject: (projectId: string | null) => void;
}

export function ProjectTreeSidebar({
  nodes,
  activeProjectId,
  collapsed,
  onToggleCollapsed,
  onSelectProject,
}: ProjectTreeSidebarProps) {
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Record<string, boolean>>({});

  const toggleBranch = (nodeId: string) => {
    setCollapsedNodeIds((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  if (collapsed) {
    return (
      <div
        className="flex shrink-0 flex-col items-center rounded-xl border bg-white p-2 shadow-2xs"
        data-testid="project-tree-sidebar"
        data-collapsed="true"
      >
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Mở rộng cây dự án"
          title="Mở rộng cây dự án"
          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-ink"
        >
          <PanelLeftOpen className="size-4" />
        </button>
      </div>
    );
  }

  const renderNode = (node: ProjectTreeNodeDto, depth = 0) => {
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const isBranchCollapsed = Boolean(collapsedNodeIds[node.id]);
    const isActive = activeProjectId === node.id;

    return (
      <div key={node.id}>
        <div
          className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition-colors ${
            isActive ? "bg-primary-tint font-semibold text-primary" : "text-ink hover:bg-muted/70"
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-label={isBranchCollapsed ? `Mở rộng ${node.name}` : `Thu gọn ${node.name}`}
              onClick={() => toggleBranch(node.id)}
              className="rounded p-0.5 text-muted-foreground hover:bg-black/5 hover:text-ink"
            >
              {isBranchCollapsed ? (
                <ChevronRight className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>
          ) : (
            <span className="inline-block w-4 shrink-0" />
          )}

          <button
            type="button"
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelectProject(node.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            {isActive ? (
              <FolderOpen className="size-4 shrink-0 text-primary" />
            ) : (
              <Folder className="size-4 shrink-0 text-amber-600" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
        </div>

        {hasChildren && !isBranchCollapsed && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="Cây thư mục dự án"
      data-testid="project-tree-sidebar"
      data-collapsed="false"
      className="w-full shrink-0 rounded-xl border bg-white p-3 shadow-2xs lg:w-64"
    >
      <div className="mb-2 flex items-center justify-between border-b border-border/60 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <FolderTree className="size-3.5 text-primary" />
          <span>Cây dự án</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Thu gọn cây dự án"
          title="Thu gọn cây dự án"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-ink"
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      <div className="space-y-0.5">
        <button
          type="button"
          aria-current={!activeProjectId ? "page" : undefined}
          onClick={() => onSelectProject(null)}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
            !activeProjectId
              ? "bg-primary-tint font-semibold text-primary"
              : "text-ink hover:bg-muted/70"
          }`}
        >
          <FolderOpen className="size-4 shrink-0 text-amber-600" />
          <span className="truncate">Tất cả dự án</span>
        </button>

        {nodes.length === 0 ? (
          <div className="px-2.5 py-2 text-xs text-muted-foreground">Chưa có dự án con nào.</div>
        ) : (
          nodes.map((node) => renderNode(node, 0))
        )}
      </div>
    </aside>
  );
}

export default ProjectTreeSidebar;
