import type { DatasourceDto } from "../../services/datasource.service";
import type { ContentItemDto, ProjectTreeNodeDto } from "../../services/project.service";
import type { WorkbookDatasetDto } from "../../services/workbook.service";

export type ExploreContentTypeFilter = "ALL" | "PROJECT" | "WORKBOOK" | "DATASOURCE";
export type ExploreSortOption = "updatedAt" | "name_asc" | "name_desc";

export interface ExploreItem {
  id: string;
  resourceType: "PROJECT" | "WORKBOOK" | "DATASOURCE";
  name: string;
  description: string | null;
  projectId: string | null;
  ownerId: string | null;
  ownerName: string;
  permissionMode: string;
  isDefault: boolean;
  currentVersion: number;
  childCount: number;
  allowedActions: string[];
  updatedAt: string;
  // Optional DataSource metadata
  connectorType?: string;
  mode?: "LIVE" | "EXTRACT";
  rowCount?: number;
  certified?: boolean;
}

export interface MiniChartBar {
  label: string;
  value: number;
  ratio: number;
}

export interface MiniChartPreview {
  dimension: string;
  measure: string;
  totalRows: number;
  bars: MiniChartBar[];
}

export function mapContentItemToExplore(item: ContentItemDto): ExploreItem {
  return {
    id: item.id,
    resourceType: item.resourceType,
    name: item.name,
    description: item.description,
    projectId: item.projectId,
    ownerId: item.ownerId,
    ownerName: item.ownerName,
    permissionMode: item.permissionMode,
    isDefault: item.isDefault,
    currentVersion: item.currentVersion,
    childCount: item.childCount,
    allowedActions: Array.isArray(item.allowedActions) ? item.allowedActions : [],
    updatedAt: item.updatedAt,
  };
}

export function mapDatasourceToExplore(ds: DatasourceDto): ExploreItem {
  return {
    id: ds.id,
    resourceType: "DATASOURCE",
    name: ds.name,
    description: ds.description,
    projectId: ds.projectId,
    ownerId: ds.ownerId,
    ownerName: ds.connectorType || "Nguồn dữ liệu",
    permissionMode: "INHERIT",
    isDefault: false,
    currentVersion: 1,
    childCount: 0,
    allowedActions: ["VIEW"],
    updatedAt: ds.updatedAt || ds.createdAt || "",
    connectorType: ds.connectorType,
    mode: ds.mode,
    rowCount: ds.rowCount,
    certified: ds.certified,
  };
}

export function filterAndSortExploreItems(
  items: ExploreItem[],
  options: {
    typeFilter: ExploreContentTypeFilter;
    query: string;
    sort: ExploreSortOption;
  },
): ExploreItem[] {
  const queryLower = options.query.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (options.typeFilter !== "ALL" && item.resourceType !== options.typeFilter) {
      return false;
    }
    if (queryLower) {
      const nameMatch = item.name.toLowerCase().includes(queryLower);
      const descMatch = (item.description ?? "").toLowerCase().includes(queryLower);
      const ownerMatch = (item.ownerName ?? "").toLowerCase().includes(queryLower);
      if (!nameMatch && !descMatch && !ownerMatch) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sort === "name_asc") {
      return a.name.localeCompare(b.name, "vi", { sensitivity: "base" });
    }
    if (options.sort === "name_desc") {
      return b.name.localeCompare(a.name, "vi", { sensitivity: "base" });
    }
    const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    const safeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeB = Number.isNaN(timeB) ? 0 : timeB;
    if (safeB !== safeA) return safeB - safeA;
    return a.name.localeCompare(b.name, "vi", { sensitivity: "base" });
  });
}

export function flattenProjectTree(
  nodes: ProjectTreeNodeDto[],
  depth = 0,
): Array<{ id: string; name: string; depth: number; isDefault: boolean }> {
  let result: Array<{ id: string; name: string; depth: number; isDefault: boolean }> = [];
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth, isDefault: node.isDefault });
    if (node.children && node.children.length > 0) {
      result = result.concat(flattenProjectTree(node.children, depth + 1));
    }
  }
  return result;
}

export function collectDescendantIds(nodes: ProjectTreeNodeDto[], targetId: string): Set<string> {
  const result = new Set<string>();
  const gather = (list: ProjectTreeNodeDto[]) => {
    for (const n of list) {
      result.add(n.id);
      if (n.children && n.children.length > 0) {
        gather(n.children);
      }
    }
  };
  const walk = (list: ProjectTreeNodeDto[]): boolean => {
    for (const n of list) {
      if (n.id === targetId) {
        result.add(n.id);
        if (n.children && n.children.length > 0) {
          gather(n.children);
        }
        return true;
      }
      if (n.children && n.children.length > 0 && walk(n.children)) {
        return true;
      }
    }
    return false;
  };
  walk(nodes);
  return result;
}

function parseNumericValue(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function buildMiniChartPreview(
  dataset?: WorkbookDatasetDto | null,
): MiniChartPreview | null {
  if (!dataset || !Array.isArray(dataset.rows) || dataset.rows.length === 0) {
    return null;
  }
  const schemas = Array.isArray(dataset.columnSchemas) ? dataset.columnSchemas : [];
  const firstRow = dataset.rows[0] ?? {};
  const rowKeys = Object.keys(firstRow);
  if (rowKeys.length === 0) return null;

  const dimCol =
    schemas.find((c) => c.role === "DIMENSION")?.name ??
    rowKeys.find((k) => parseNumericValue(firstRow[k]) === null) ??
    rowKeys[0];

  const measureCol =
    schemas.find((c) => c.role === "MEASURE")?.name ??
    rowKeys.find((k) => k !== dimCol && parseNumericValue(firstRow[k]) !== null) ??
    "";

  const totals = new Map<string, number>();
  for (const row of dataset.rows) {
    const label = String(row[dimCol] ?? "").trim() || "(Trống)";
    const val = measureCol ? (parseNumericValue(row[measureCol]) ?? 0) : 1;
    totals.set(label, (totals.get(label) ?? 0) + val);
  }

  const sorted = Array.from(totals.entries())
    .map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 6);

  if (sorted.length === 0) return null;

  const maxAbs = Math.max(...sorted.map((s) => Math.abs(s.value)), 1);
  return {
    dimension: dimCol,
    measure: measureCol || "Số dòng",
    totalRows: dataset.totalRows || dataset.rows.length,
    bars: sorted.map((s) => ({
      label: s.label,
      value: s.value,
      ratio: Math.max(0.12, Math.min(1, Math.abs(s.value) / maxAbs)),
    })),
  };
}

export const workbookThumbnailCache = new Map<string, MiniChartPreview>();

export function clearWorkbookThumbnailCache(): void {
  workbookThumbnailCache.clear();
}

export function formatExploreDate(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
