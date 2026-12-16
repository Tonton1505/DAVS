import client from "../lib/axios/client";
import type { ProjectDto } from "./project.service";
import type { WorkbookDto } from "./workbook.service";

export type PortalResourceType = "WORKBOOK" | "DASHBOARD" | "PROJECT";

export interface FavoriteToggleResponse {
  favorited: boolean;
}

export interface PortalContentEntryDto {
  resourceType: PortalResourceType | string;
  resourceId: string;
  name: string;
  projectName?: string | null;
  updatedAt?: string | null;
  viewedAt?: string | null;
}

export interface SharedWithMeItemDto {
  resourceType: PortalResourceType | "VIEW" | string;
  resourceId: string;
  name: string;
  projectName?: string | null;
  sharedBy?: string | null;
  permissionLevel?: "VIEW" | "INTERACT" | "EDIT" | string | null;
  message?: string | null;
  sharedAt?: string | null;
}

export interface RecycleBinItemDto {
  resourceType: "PROJECT" | "WORKBOOK" | string;
  id: string;
  name: string;
  parentProjectName?: string | null;
  deletedAt?: string | null;
  ownerName?: string | null;
}

/**
 * Resolves the canonical frontend viewer route for a portal item.
 * Note: Both WORKBOOK and DASHBOARD map to `/dashboards/${resourceId}` because
 * `GET /api/v1/dashboards/{id}/view` (`DashboardServiceImpl.getDashboardView`)
 * resolves both dashboard IDs and workbook IDs seamlessly (matching HomePage & ProjectsPage).
 */
export function getPortalResourceRoute(resourceType: string, resourceId: string): string {
  const upper = resourceType.trim().toUpperCase();
  if (upper === "PROJECT") {
    return `/projects/${resourceId}`;
  }
  if (upper === "DATASOURCE" || upper === "DATA_SOURCE") {
    return `/datasources/${resourceId}/model`;
  }
  return `/dashboards/${resourceId}`;
}

export function formatPortalResourceLabel(resourceType?: string | null): string {
  const upper = (resourceType ?? "").trim().toUpperCase();
  switch (upper) {
    case "PROJECT":
      return "Dự án";
    case "WORKBOOK":
      return "Workbook";
    case "DASHBOARD":
      return "Dashboard";
    case "VIEW":
      return "Chế độ xem";
    default:
      return resourceType || "Tài nguyên";
  }
}

export function formatPortalTimestamp(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("vi-VN");
}

export const portalService = {
  async toggleFavorite(
    resourceType: PortalResourceType,
    resourceId: string,
  ): Promise<FavoriteToggleResponse> {
    const res = await client.post<FavoriteToggleResponse>("/v1/favorites/toggle", {
      resourceType,
      resourceId,
    });
    return res.data;
  },

  async listFavorites(): Promise<PortalContentEntryDto[]> {
    const res = await client.get<PortalContentEntryDto[]>("/v1/favorites");
    return Array.isArray(res.data) ? res.data : [];
  },

  async listRecents(): Promise<PortalContentEntryDto[]> {
    const res = await client.get<PortalContentEntryDto[]>("/v1/recents");
    return Array.isArray(res.data) ? res.data : [];
  },

  async listSharedWithMe(): Promise<SharedWithMeItemDto[]> {
    const res = await client.get<SharedWithMeItemDto[]>("/v1/shared-with-me");
    return Array.isArray(res.data) ? res.data : [];
  },

  async listRecycleBin(): Promise<RecycleBinItemDto[]> {
    const res = await client.get<RecycleBinItemDto[]>("/v1/recycle-bin");
    return Array.isArray(res.data) ? res.data : [];
  },

  async restoreWorkbook(id: string): Promise<WorkbookDto> {
    const res = await client.post<WorkbookDto>(`/v1/workbooks/${id}/restore`);
    return res.data;
  },

  async restoreProject(id: string): Promise<ProjectDto> {
    const res = await client.post<ProjectDto>(`/v1/projects/${id}/restore`);
    return res.data;
  },

  async permanentDeleteRecycleBinItem(resourceType: string, id: string): Promise<void> {
    await client.delete(`/v1/recycle-bin/${resourceType.trim().toUpperCase()}/${id}`);
  },
};
