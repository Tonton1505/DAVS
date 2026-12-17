import client from "../lib/axios/client";
import type { SqlColumnSchemaDto, SqlTableSchemaDto } from "./sql-workspace.service";

export type PipelineSourceType = "WORKBOOK" | "MYSQL";

export interface MySqlConnectionDto {
  id: string;
  name: string;
  host: string;
  port: number;
  databaseName: string;
  username: string;
  status: "ACTIVE" | "ERROR" | "DISABLED" | string;
  lastTestedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMySqlConnectionRequest {
  name: string;
  host: string;
  port?: number;
  databaseName: string;
  username: string;
  password?: string;
  testBeforeSave?: boolean;
}

export interface TestMySqlConnectionRequest {
  connectionId?: string;
  host?: string;
  port?: number;
  databaseName?: string;
  username?: string;
  password?: string;
}

export interface MySqlConnectionTestResponse {
  connected: boolean;
  version: string | null;
  message: string;
  tables: string[];
  schemas: SqlTableSchemaDto[];
}

export type PipelineStepType =
  | "HANDLE_NULLS"
  | "REMOVE_DUPLICATES"
  | "FILTER_OUTLIERS_IQR"
  | "NORMALIZE_DATA";

export type NullHandlingStrategy = "DROP" | "FILL_MEAN" | "FILL_ZERO" | "FILL_EMPTY";

export interface PipelineStepConfig {
  id: string;
  type: PipelineStepType;
  label: string;
  description: string;
  enabled: boolean;
  params: {
    nullStrategy?: NullHandlingStrategy;
    iqrMultiplier?: number;
    trimWhitespace?: boolean;
    standardizeCase?: "NONE" | "LOWER" | "UPPER" | "TITLE";
    roundDecimals?: number;
  };
}

export interface DataPipelineDto {
  id: string;
  name: string;
  description?: string | null;
  sourceType: PipelineSourceType;
  sourceId: string;
  tableName?: string | null;
  steps: PipelineStepConfig[];
  cleanWorkbookId?: string | null;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePipelineRequest {
  name: string;
  description?: string;
  sourceType: PipelineSourceType;
  sourceId: string;
  tableName?: string;
  steps: PipelineStepConfig[];
}

export interface ColumnProfileStat {
  name: string;
  dataType: string;
  nullCount: number;
  distinctCount: number;
  min?: number | null;
  max?: number | null;
  mean?: number | null;
}

export interface RawDatasetProfileDto {
  sourceName: string;
  rawRowCount: number;
  columnCount: number;
  nullCellCount: number;
  duplicateRowCount: number;
  estimatedOutlierCount: number;
  columns: SqlColumnSchemaDto[];
  columnStats: ColumnProfileStat[];
  previewRows: Array<Record<string, unknown>>;
}

export interface PipelineStepMetricDto {
  stepOrder: number;
  stepType: PipelineStepType | "RAW_INPUT" | "CLEAN_OUTPUT";
  label: string;
  enabled: boolean;
  inputRows: number;
  outputRows: number;
  removedRows: number;
  modifiedCells: number;
  durationMs: number;
  summary: string;
}

export interface PipelineRunResponseDto {
  runId: string;
  pipelineId: string;
  status: "SUCCESS" | "FAILED" | "RUNNING";
  rawRowCount: number;
  cleanRowCount: number;
  stepMetrics: PipelineStepMetricDto[];
  cleanWorkbookId?: string | null;
  cleanWorkbookName?: string | null;
  columns: SqlColumnSchemaDto[];
  previewRows: Array<Record<string, unknown>>;
  cleanRows: Array<Record<string, unknown>>;
  startedAt: string;
  finishedAt: string;
  errorMessage?: string | null;
}

export const DEFAULT_PIPELINE_STEPS: readonly PipelineStepConfig[] = [
  {
    id: "step-nulls",
    type: "HANDLE_NULLS",
    label: "Xử lý giá trị thiếu (Null)",
    description: "Loại bỏ hoặc điền giá trị trung bình / 0 cho các ô bị trống hoặc NULL.",
    enabled: true,
    params: { nullStrategy: "FILL_MEAN" },
  },
  {
    id: "step-duplicates",
    type: "REMOVE_DUPLICATES",
    label: "Xóa dòng trùng lặp",
    description: "Phát hiện và giữ lại duy nhất 1 bản ghi cho các dòng giống nhau hoàn toàn.",
    enabled: true,
    params: {},
  },
  {
    id: "step-iqr",
    type: "FILTER_OUTLIERS_IQR",
    label: "Lọc ngoại lai (IQR)",
    description: "Loại bỏ điểm dữ liệu vượt ngưỡng [Q1 - k·IQR, Q3 + k·IQR] trên các cột số.",
    enabled: true,
    params: { iqrMultiplier: 1.5 },
  },
  {
    id: "step-normalize",
    type: "NORMALIZE_DATA",
    label: "Chuẩn hóa chuỗi & số",
    description: "Cắt khoảng trắng thừa, chuẩn hóa chữ hoa/thường và làm tròn số thập phân.",
    enabled: true,
    params: { trimWhitespace: true, standardizeCase: "NONE", roundDecimals: 2 },
  },
] as const;

export const MOCK_MYSQL_CONNECTIONS: MySqlConnectionDto[] = [
  {
    id: "mock-mysql-001",
    name: "MySQL Bán hàng (Demo)",
    host: "127.0.0.1",
    port: 3306,
    databaseName: "davs_sales",
    username: "root",
    status: "ACTIVE",
    lastTestedAt: new Date().toISOString(),
    createdBy: "creator-demo",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export const MOCK_PIPELINES: DataPipelineDto[] = [
  {
    id: "mock-pipe-001",
    name: "Pipeline Làm sạch Doanh thu Q4",
    description: "Chuẩn hóa dữ liệu bán hàng trước khi huấn luyện AI & vẽ biểu đồ Studio",
    sourceType: "WORKBOOK",
    sourceId: "mock-wb-001",
    steps: DEFAULT_PIPELINE_STEPS.map((s) => ({ ...s, params: { ...s.params } })),
    cleanWorkbookId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function isNullishValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    return trimmed === "" || trimmed === "null" || trimmed === "na" || trimmed === "n/a" || trimmed === "nan";
  }
  return typeof val === "number" && Number.isNaN(val);
}

function toNumeric(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function inferColumnType(values: unknown[]): string {
  const nonNull = values.filter((v) => !isNullishValue(v));
  if (nonNull.length === 0) return "STRING";
  const numericCount = nonNull.filter((v) => toNumeric(v) !== null).length;
  if (numericCount / nonNull.length >= 0.8) return "NUMBER";
  const boolCount = nonNull.filter(
    (v) => typeof v === "boolean" || v === "true" || v === "false",
  ).length;
  if (boolCount / nonNull.length >= 0.9) return "BOOLEAN";
  return "STRING";
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function profileDatasetRows(
  sourceName: string,
  rows: Array<Record<string, unknown>>,
  explicitColumns?: SqlColumnSchemaDto[],
): RawDatasetProfileDto {
  const colNames =
    explicitColumns && explicitColumns.length > 0
      ? explicitColumns.map((c) => c.name)
      : Array.from(
          rows.reduce((set, row) => {
            Object.keys(row).forEach((k) => set.add(k));
            return set;
          }, new Set<string>()),
        );

  let nullCellCount = 0;
  const seenKeys = new Set<string>();
  let duplicateRowCount = 0;

  for (const row of rows) {
    const key = colNames.map((c) => String(row[c] ?? "__NULL__")).join("\u0001");
    if (seenKeys.has(key)) {
      duplicateRowCount += 1;
    } else {
      seenKeys.add(key);
    }
    for (const c of colNames) {
      if (isNullishValue(row[c])) {
        nullCellCount += 1;
      }
    }
  }

  const columns: SqlColumnSchemaDto[] = [];
  const columnStats: ColumnProfileStat[] = [];
  const numericBounds: Array<{ col: string; low: number; high: number }> = [];

  for (const colName of colNames) {
    const values = rows.map((r) => r[colName]);
    const existing = explicitColumns?.find((c) => c.name === colName);
    const dataType = existing?.dataType || inferColumnType(values);
    let colNulls = 0;
    const distinctSet = new Set<string>();
    const nums: number[] = [];

    for (const v of values) {
      if (isNullishValue(v)) {
        colNulls += 1;
      } else {
        distinctSet.add(String(v));
        const n = toNumeric(v);
        if (n !== null) nums.push(n);
      }
    }

    columns.push({
      name: colName,
      dataType,
      nullable: existing?.nullable ?? colNulls > 0,
    });

    if (nums.length > 0 && (dataType === "NUMBER" || dataType.toUpperCase().includes("INT") || dataType.toUpperCase().includes("DEC") || dataType.toUpperCase().includes("DOUBLE") || dataType.toUpperCase().includes("FLOAT"))) {
      const sorted = [...nums].sort((a, b) => a - b);
      const mean = nums.reduce((acc, n) => acc + n, 0) / nums.length;
      columnStats.push({
        name: colName,
        dataType,
        nullCount: colNulls,
        distinctCount: distinctSet.size,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean: Number(mean.toFixed(2)),
      });
      if (sorted.length >= 4) {
        const q1 = quantile(sorted, 0.25);
        const q3 = quantile(sorted, 0.75);
        const iqr = q3 - q1;
        if (iqr > 0) {
          numericBounds.push({ col: colName, low: q1 - 1.5 * iqr, high: q3 + 1.5 * iqr });
        }
      }
    } else {
      columnStats.push({
        name: colName,
        dataType,
        nullCount: colNulls,
        distinctCount: distinctSet.size,
      });
    }
  }

  let estimatedOutlierCount = 0;
  if (numericBounds.length > 0) {
    for (const row of rows) {
      const isOutlier = numericBounds.some(({ col, low, high }) => {
        const n = toNumeric(row[col]);
        return n !== null && (n < low || n > high);
      });
      if (isOutlier) estimatedOutlierCount += 1;
    }
  }

  return {
    sourceName,
    rawRowCount: rows.length,
    columnCount: columns.length,
    nullCellCount,
    duplicateRowCount,
    estimatedOutlierCount,
    columns,
    columnStats,
    previewRows: rows.slice(0, 50),
  };
}

export function executePipelineLocally(
  pipelineId: string,
  sourceName: string,
  rawRows: Array<Record<string, unknown>>,
  steps: PipelineStepConfig[],
  explicitColumns?: SqlColumnSchemaDto[],
): PipelineRunResponseDto {
  const startedAt = new Date().toISOString();
  const profile = profileDatasetRows(sourceName, rawRows, explicitColumns);
  const columns = profile.columns;
  const colNames = columns.map((c) => c.name);
  const numericCols = new Set(
    columns
      .filter((c) =>
        /NUM|INT|DEC|FLOAT|DOUBLE|REAL/i.test(c.dataType),
      )
      .map((c) => c.name),
  );

  let currentRows: Array<Record<string, unknown>> = rawRows.map((row) => ({ ...row }));
  const stepMetrics: PipelineStepMetricDto[] = [
    {
      stepOrder: 0,
      stepType: "RAW_INPUT",
      label: "Dữ liệu thô đầu vào",
      enabled: true,
      inputRows: currentRows.length,
      outputRows: currentRows.length,
      removedRows: 0,
      modifiedCells: 0,
      durationMs: 2,
      summary: `${currentRows.length} dòng × ${columns.length} cột (${profile.nullCellCount} ô Null, ${profile.duplicateRowCount} dòng trùng)`,
    },
  ];

  steps.forEach((step, idx) => {
    const stepStart = performance.now();
    const inputCount = currentRows.length;
    let modifiedCells = 0;
    let summary = "Bỏ qua bước này (đang tắt)";

    if (step.enabled) {
      if (step.type === "HANDLE_NULLS") {
        const strategy = step.params.nullStrategy ?? "FILL_MEAN";
        if (strategy === "DROP") {
          currentRows = currentRows.filter((row) =>
            colNames.every((col) => !isNullishValue(row[col])),
          );
          summary = `Đã xóa ${inputCount - currentRows.length} dòng chứa ô Null`;
        } else {
          const colMeans: Record<string, number> = {};
          if (strategy === "FILL_MEAN") {
            for (const col of numericCols) {
              const nums = currentRows
                .map((r) => toNumeric(r[col]))
                .filter((n): n is number => n !== null);
              colMeans[col] =
                nums.length > 0
                  ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2))
                  : 0;
            }
          }
          currentRows = currentRows.map((row) => {
            const next = { ...row };
            for (const col of colNames) {
              if (isNullishValue(next[col])) {
                if (numericCols.has(col)) {
                  next[col] = strategy === "FILL_MEAN" ? (colMeans[col] ?? 0) : 0;
                } else {
                  next[col] = strategy === "FILL_ZERO" ? "0" : "Không xác định";
                }
                modifiedCells += 1;
              }
            }
            return next;
          });
          summary =
            modifiedCells > 0
              ? `Đã điền ${modifiedCells} ô Null (${strategy === "FILL_MEAN" ? "trung bình cột" : strategy === "FILL_ZERO" ? "0" : "chuỗi mặc định"})`
              : "Không phát hiện ô Null nào cần xử lý";
        }
      } else if (step.type === "REMOVE_DUPLICATES") {
        const seen = new Set<string>();
        const deduped: Array<Record<string, unknown>> = [];
        for (const row of currentRows) {
          const key = colNames.map((c) => String(row[c] ?? "__NULL__")).join("\u0001");
          if (!seen.has(key)) {
            seen.add(key);
            deduped.push(row);
          }
        }
        currentRows = deduped;
        const removed = inputCount - currentRows.length;
        summary =
          removed > 0
            ? `Đã loại bỏ ${removed} dòng trùng lặp`
            : "Không có dòng trùng lặp";
      } else if (step.type === "FILTER_OUTLIERS_IQR") {
        const k = step.params.iqrMultiplier ?? 1.5;
        const bounds: Array<{ col: string; low: number; high: number }> = [];
        for (const col of numericCols) {
          const sorted = currentRows
            .map((r) => toNumeric(r[col]))
            .filter((n): n is number => n !== null)
            .sort((a, b) => a - b);
          if (sorted.length >= 4) {
            const q1 = quantile(sorted, 0.25);
            const q3 = quantile(sorted, 0.75);
            const iqr = q3 - q1;
            if (iqr > 0) {
              bounds.push({ col, low: q1 - k * iqr, high: q3 + k * iqr });
            }
          }
        }
        if (bounds.length > 0) {
          currentRows = currentRows.filter((row) =>
            bounds.every(({ col, low, high }) => {
              const n = toNumeric(row[col]);
              return n === null || (n >= low && n <= high);
            }),
          );
        }
        const removed = inputCount - currentRows.length;
        summary =
          removed > 0
            ? `Đã lọc ${removed} dòng ngoại lai (IQR × ${k})`
            : `Không có ngoại lai vượt ngưỡng IQR × ${k}`;
      } else if (step.type === "NORMALIZE_DATA") {
        const trimWhitespace = step.params.trimWhitespace ?? true;
        const standardizeCase = step.params.standardizeCase ?? "NONE";
        const roundDecimals = step.params.roundDecimals ?? 2;
        const factor = Math.pow(10, Math.max(0, Math.min(6, roundDecimals)));

        currentRows = currentRows.map((row) => {
          const next = { ...row };
          for (const col of colNames) {
            const val = next[col];
            if (typeof val === "string") {
              let updated = trimWhitespace ? val.trim().replace(/\s+/g, " ") : val;
              if (standardizeCase === "LOWER") updated = updated.toLowerCase();
              else if (standardizeCase === "UPPER") updated = updated.toUpperCase();
              else if (standardizeCase === "TITLE") {
                updated = updated.replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
              }
              if (updated !== val) {
                next[col] = updated;
                modifiedCells += 1;
              }
            } else if (typeof val === "number" && Number.isFinite(val)) {
              const rounded = Math.round(val * factor) / factor;
              if (rounded !== val) {
                next[col] = rounded;
                modifiedCells += 1;
              }
            }
          }
          return next;
        });
        summary =
          modifiedCells > 0
            ? `Đã chuẩn hóa ${modifiedCells} giá trị chuỗi/số`
            : "Dữ liệu chuỗi & số đã đạt chuẩn";
      }
    }

    const durationMs = Math.max(1, Math.round(performance.now() - stepStart));
    stepMetrics.push({
      stepOrder: idx + 1,
      stepType: step.type,
      label: step.label,
      enabled: step.enabled,
      inputRows: inputCount,
      outputRows: currentRows.length,
      removedRows: Math.max(0, inputCount - currentRows.length),
      modifiedCells,
      durationMs,
      summary,
    });
  });

  const finishedAt = new Date().toISOString();
  return {
    runId: `run-${Date.now()}`,
    pipelineId,
    status: "SUCCESS",
    rawRowCount: rawRows.length,
    cleanRowCount: currentRows.length,
    stepMetrics,
    cleanWorkbookId: null,
    cleanWorkbookName: `${sourceName} (Clean)`,
    columns,
    previewRows: currentRows.slice(0, 100),
    cleanRows: currentRows,
    startedAt,
    finishedAt,
    errorMessage: null,
  };
}

export const pipelineService = {
  async listMySqlConnections(): Promise<MySqlConnectionDto[]> {
    const response = await client.get<MySqlConnectionDto[]>("/v1/mysql-connections");
    return response.data;
  },

  async createMySqlConnection(
    payload: CreateMySqlConnectionRequest,
  ): Promise<MySqlConnectionDto> {
    const response = await client.post<MySqlConnectionDto>("/v1/mysql-connections", payload);
    return response.data;
  },

  async deleteMySqlConnection(id: string): Promise<void> {
    await client.delete(`/v1/mysql-connections/${id}`);
  },

  async testMySqlConnection(
    payload: TestMySqlConnectionRequest,
  ): Promise<MySqlConnectionTestResponse> {
    const response = await client.post<MySqlConnectionTestResponse>(
      "/v1/mysql-connections/test",
      payload,
    );
    return response.data;
  },

  async listPipelines(): Promise<DataPipelineDto[]> {
    try {
      const response = await client.get<DataPipelineDto[]>("/v1/pipelines");
      return response.data;
    } catch {
      return [...MOCK_PIPELINES];
    }
  },

  async createPipeline(payload: CreatePipelineRequest): Promise<DataPipelineDto> {
    try {
      const response = await client.post<DataPipelineDto>("/v1/pipelines", payload);
      return response.data;
    } catch {
      const now = new Date().toISOString();
      return {
        id: `local-pipe-${Date.now()}`,
        name: payload.name,
        description: payload.description ?? null,
        sourceType: payload.sourceType,
        sourceId: payload.sourceId,
        tableName: payload.tableName ?? null,
        steps: payload.steps,
        cleanWorkbookId: null,
        createdAt: now,
        updatedAt: now,
      };
    }
  },

  async runPipelineRemote(
    pipelineId: string,
    payload: {
      sourceType: PipelineSourceType;
      sourceId: string;
      tableName?: string;
      outputDatasetName?: string;
      steps: PipelineStepConfig[];
    },
  ): Promise<PipelineRunResponseDto | null> {
    try {
      const response = await client.post<PipelineRunResponseDto>(
        `/v1/pipelines/${pipelineId}/run`,
        payload,
      );
      return response.data;
    } catch {
      return null;
    }
  },
};
