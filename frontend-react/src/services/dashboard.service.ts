import client from "../lib/axios/client";
import type { DashboardActionDto } from "./viz.service";

export interface DashboardDto {
  id: string;
  workbookId: string;
  name: string;
  description: string | null;
  definition: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardViewTileDto {
  id: string;
  tileType: "SHEET" | "KPI" | "TEXT" | "FILTER" | string;
  type?: string;
  sheetId?: string | null;
  title?: string | null;
  content?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  w?: number;
  h?: number;
  useAsFilter?: boolean;
  config?: Record<string, unknown> | null;
}

export interface DashboardViewSheetDto {
  id: string;
  name: string;
  chartType?: string;
  config?: Record<string, unknown> | string | null;
  definition?: Record<string, unknown> | string | null;
}

export interface DashboardViewDto {
  id: string;
  workbookId: string;
  workbookName: string;
  name: string;
  description: string | null;
  definition: string | null;
  dataAsOf: string;
  canView: boolean;
  canInteract: boolean;
  canFilter: boolean;
  canDownload: boolean;
  canComment: boolean;
  canWebEdit: boolean;
  appliedFilters?: Record<string, unknown>;
  // Contract B extended fields (backward-compatible)
  isFavorite?: boolean;
  tiles?: DashboardViewTileDto[];
  sheets?: DashboardViewSheetDto[];
  actions?: DashboardActionDto[];
}

export interface QueryRequest {
  dashboardId: string;
  chartId?: string | null;
  filters?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  limit?: number | null;
}

export interface QueryResultDto {
  dashboardId: string;
  chartId: string | null;
  appliedFilters: Record<string, unknown>;
  totalRows: number;
  data: Record<string, unknown>[];
  dataAsOf: string;
}

export interface CreateDashboardRequest {
  workbookId: string;
  name: string;
  description?: string | null;
  definition?: string | null;
}

export const dashboardService = {
  getById: async (id: string) => {
    const res = await client.get<DashboardDto>(`/v1/dashboards/${id}`);
    return res.data;
  },

  getView: async (id: string) => {
    const res = await client.get<DashboardViewDto>(`/v1/dashboards/${id}/view`);
    return res.data;
  },

  create: async (data: CreateDashboardRequest) => {
    const res = await client.post<DashboardDto>("/v1/dashboards", data);
    return res.data;
  },

  query: async (data: QueryRequest) => {
    const res = await client.post<QueryResultDto>("/v1/dashboards/query", data);
    return res.data;
  },
};
