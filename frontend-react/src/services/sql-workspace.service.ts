import client from "../lib/axios/client";
import type { WorkbookDto } from "./workbook.service";

export type SqlSourceType = "WORKBOOK" | "MYSQL";

export interface SqlColumnSchemaDto {
  name: string;
  dataType: string;
  nullable: boolean;
}

export interface SqlTableSchemaDto {
  tableName: string;
  rowCount: number;
  columns: SqlColumnSchemaDto[];
}

export interface SqlExecuteRequest {
  sourceType: SqlSourceType;
  sourceId: string;
  tableName?: string;
  sql: string;
}

export interface SqlExecuteResponse {
  statementType: "SELECT" | "UPDATE" | "DELETE" | "INSERT" | string;
  columns: SqlColumnSchemaDto[];
  rows: Array<Record<string, unknown>>;
  totalRows: number;
  affectedRows: number;
  executionMs: number;
  updatedSchema: SqlTableSchemaDto[];
  message: string;
}

export interface SqlSaveAsDatasetRequest {
  name: string;
  description?: string;
  projectId?: string;
  sourceType?: SqlSourceType;
  sourceId?: string;
  tableName?: string;
  sql?: string;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  overwrite?: boolean;
}

export interface SqlQueryHistoryDto {
  id: string;
  sourceType: SqlSourceType | string;
  sourceId: string;
  connectionId?: string | null;
  sqlText: string;
  statementType: string;
  rowCount: number;
  affectedRows: number;
  executionMs: number;
  status: "SUCCESS" | "FAILED" | "BLOCKED" | string;
  errorMessage?: string | null;
  executedAt: string;
}

export interface SqlQuickTemplate {
  id: "SELECT" | "GROUP_BY" | "UPDATE" | "DELETE";
  label: string;
  description: string;
  buildSql: (tableName: string, columns: SqlColumnSchemaDto[]) => string;
}

function pickFirstColumn(
  columns: SqlColumnSchemaDto[],
  predicate: (c: SqlColumnSchemaDto) => boolean,
  fallback: string,
): string {
  return columns.find(predicate)?.name ?? columns[0]?.name ?? fallback;
}

export const SQL_QUICK_TEMPLATES: readonly SqlQuickTemplate[] = [
  {
    id: "SELECT",
    label: "SELECT",
    description: "Xem nhanh 50 dòng đầu tiên của bảng",
    buildSql: (table) => `SELECT * FROM ${table} LIMIT 50;`,
  },
  {
    id: "GROUP_BY",
    label: "GROUP BY",
    description: "Tổng hợp số lượng & tổng giá trị theo nhóm",
    buildSql: (table, cols) => {
      const dimCol = pickFirstColumn(
        cols,
        (c) => /STR|CHAR|TEXT/i.test(c.dataType),
        "category",
      );
      const numCol = pickFirstColumn(
        cols,
        (c) => /NUM|INT|DEC|FLOAT|DOUBLE/i.test(c.dataType),
        dimCol,
      );
      if (numCol === dimCol) {
        return `SELECT ${dimCol}, COUNT(*) AS so_luong\nFROM ${table}\nGROUP BY ${dimCol}\nORDER BY so_luong DESC\nLIMIT 50;`;
      }
      return `SELECT ${dimCol}, COUNT(*) AS so_luong, SUM(${numCol}) AS tong_${numCol}\nFROM ${table}\nGROUP BY ${dimCol}\nORDER BY tong_${numCol} DESC\nLIMIT 50;`;
    },
  },
  {
    id: "UPDATE",
    label: "UPDATE",
    description: "Cập nhật giá trị theo điều kiện WHERE an toàn",
    buildSql: (table, cols) => {
      const targetCol = pickFirstColumn(
        cols,
        (c) => /STR|CHAR|TEXT/i.test(c.dataType),
        "status",
      );
      return `UPDATE ${table}\nSET ${targetCol} = 'Chuan_Hoa'\nWHERE ${targetCol} IS NULL;`;
    },
  },
  {
    id: "DELETE",
    label: "DELETE",
    description: "Xóa các dòng nhiễu theo điều kiện WHERE",
    buildSql: (table, cols) => {
      const filterCol = cols[0]?.name ?? "id";
      return `DELETE FROM ${table}\nWHERE ${filterCol} IS NULL;`;
    },
  },
] as const;

export const MOCK_SQL_TABLES: SqlTableSchemaDto[] = [
  {
    tableName: "dataset",
    rowCount: 120,
    columns: [
      { name: "vung", dataType: "STRING", nullable: false },
      { name: "san_pham", dataType: "STRING", nullable: false },
      { name: "doanh_thu", dataType: "NUMBER", nullable: true },
      { name: "so_luong", dataType: "NUMBER", nullable: false },
    ],
  },
];

export const MOCK_SQL_HISTORY: SqlQueryHistoryDto[] = [
  {
    id: "mock-hist-1",
    sourceType: "WORKBOOK",
    sourceId: "mock-wb-001",
    sqlText: "SELECT * FROM dataset LIMIT 50;",
    statementType: "SELECT",
    rowCount: 50,
    affectedRows: 0,
    executionMs: 14,
    status: "SUCCESS",
    executedAt: new Date().toISOString(),
  },
];

export const sqlWorkspaceService = {
  async getSchema(
    sourceType: SqlSourceType,
    sourceId: string,
  ): Promise<SqlTableSchemaDto[]> {
    const response = await client.get<SqlTableSchemaDto[]>("/v1/sql/schema", {
      params: { sourceType, sourceId },
    });
    return response.data;
  },

  async executeSql(request: SqlExecuteRequest): Promise<SqlExecuteResponse> {
    const response = await client.post<SqlExecuteResponse>("/v1/sql/execute", request);
    return response.data;
  },

  async saveAsDataset(request: SqlSaveAsDatasetRequest): Promise<WorkbookDto> {
    const response = await client.post<WorkbookDto>("/v1/sql/save-as-dataset", request);
    return response.data;
  },

  async listHistory(limit = 20): Promise<SqlQueryHistoryDto[]> {
    const response = await client.get<SqlQueryHistoryDto[]>("/v1/sql/history", {
      params: { limit },
    });
    return response.data;
  },
};
