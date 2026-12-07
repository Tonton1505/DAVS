import { extractApiError } from "../lib/api/error";

export interface SemanticTypeOption {
  value: "STRING" | "NUMBER" | "DATE" | "DATETIME" | "BOOLEAN" | "GEOGRAPHIC";
  label: string;
  shortLabel: string;
  backendName: string;
}

export const VAL_DAT_17_DATA_TYPES: readonly SemanticTypeOption[] = [
  {
    value: "STRING",
    label: "String (Chuỗi)",
    shortLabel: "String",
    backendName: "String",
  },
  {
    value: "NUMBER",
    label: "Number (Số)",
    shortLabel: "Number",
    backendName: "Number",
  },
  {
    value: "DATE",
    label: "Date (Ngày)",
    shortLabel: "Date",
    backendName: "Date",
  },
  {
    value: "DATETIME",
    label: "Date & Time (Ngày & Giờ)",
    shortLabel: "Date & Time",
    backendName: "Date & Time",
  },
  {
    value: "BOOLEAN",
    label: "Boolean (Logic)",
    shortLabel: "Boolean",
    backendName: "Boolean",
  },
  {
    value: "GEOGRAPHIC",
    label: "Geographic (Địa lý)",
    shortLabel: "Geographic",
    backendName: "Geographic",
  },
] as const;

export type CanonicalDataType = SemanticTypeOption["value"];

export function normalizeCanonicalDataType(rawType?: string | null): CanonicalDataType {
  if (!rawType) return "STRING";
  const upper = rawType.trim().toUpperCase();
  switch (upper) {
    case "NUMBER":
    case "INT":
    case "INTEGER":
    case "LONG":
    case "DOUBLE":
    case "DECIMAL":
    case "FLOAT":
    case "NUMERIC":
      return "NUMBER";
    case "DATE":
      return "DATE";
    case "DATETIME":
    case "DATE & TIME":
    case "TIMESTAMP":
      return "DATETIME";
    case "BOOLEAN":
    case "BOOL":
      return "BOOLEAN";
    case "GEOGRAPHIC":
    case "GEO":
    case "GEOMETRY":
    case "GEOGRAPHY":
      return "GEOGRAPHIC";
    default:
      return "STRING";
  }
}

export function formatBackendDataType(rawType?: string | null): string {
  const canonical = normalizeCanonicalDataType(rawType);
  return VAL_DAT_17_DATA_TYPES.find((t) => t.value === canonical)?.backendName ?? "String";
}

export function inferRoleFromField(
  fieldName: string,
  dataType?: string | null,
): "DIMENSION" | "MEASURE" {
  const lower = fieldName.trim().toLowerCase();
  const isIdentifier =
    lower === "id" ||
    lower.endsWith("_id") ||
    lower.startsWith("ma_") ||
    lower.endsWith("_code") ||
    lower === "code";
  if (isIdentifier) return "DIMENSION";
  return normalizeCanonicalDataType(dataType) === "NUMBER" ? "MEASURE" : "DIMENSION";
}

export function formatApiErrorMessage(
  err: unknown,
  fallbackMessage: string,
): { code?: string; message: string } {
  const parsed = extractApiError(err);
  if (parsed?.code && parsed?.message) {
    return {
      code: parsed.code,
      message: parsed.message.includes(parsed.code)
        ? parsed.message
        : `[${parsed.code}] ${parsed.message}`,
    };
  }
  if (parsed?.message) {
    return { code: parsed.code, message: parsed.message };
  }
  if (err instanceof Error && err.message) {
    return { message: err.message };
  }
  return { message: fallbackMessage };
}
