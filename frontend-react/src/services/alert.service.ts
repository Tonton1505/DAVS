import client from "../lib/axios/client";

export type KpiAlertOperator = "GT" | "GTE" | "LT" | "LTE" | "EQ";

export interface KpiAlertDto {
  id: string;
  dashboardId: string;
  sheetId: string | null;
  fieldName: string;
  operator: KpiAlertOperator | string;
  thresholdValue: number;
  isActive: boolean;
  lastTriggeredAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface CreateKpiAlertRequest {
  dashboardId: string;
  sheetId?: string | null;
  fieldName: string;
  operator: KpiAlertOperator;
  thresholdValue: number;
}

export interface KpiAlertEvaluationResultDto {
  alertId: string;
  dashboardId: string;
  fieldName: string;
  operator: KpiAlertOperator | string;
  thresholdValue: number;
  actualValue: number | null;
  triggered: boolean;
  message: string;
  evaluatedAt: string;
}

export const alertService = {
  async list(): Promise<KpiAlertDto[]> {
    const res = await client.get<KpiAlertDto[]>("/v1/alerts");
    return Array.isArray(res.data) ? res.data : [];
  },

  async create(payload: CreateKpiAlertRequest): Promise<KpiAlertDto> {
    const res = await client.post<KpiAlertDto>("/v1/alerts", payload);
    return res.data;
  },

  async remove(id: string): Promise<void> {
    await client.delete(`/v1/alerts/${encodeURIComponent(id)}`);
  },

  async evaluate(dashboardId?: string): Promise<KpiAlertEvaluationResultDto[]> {
    const res = await client.post<KpiAlertEvaluationResultDto[]>(
      "/v1/alerts/evaluate",
      null,
      dashboardId ? { params: { dashboardId } } : undefined,
    );
    return Array.isArray(res.data) ? res.data : [];
  },
};
