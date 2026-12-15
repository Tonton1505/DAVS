package vn.edu.davs.backend.dto;

import java.util.List;
import java.util.Map;

/**
 * Response body for {@code POST /api/v1/sql/execute} (Stage 4 SQL Query Workspace).
 */
public record SqlExecuteResponse(
        String statementType,
        List<SqlColumnSchemaDto> columns,
        List<Map<String, Object>> rows,
        int totalRows,
        int affectedRows,
        long executionMs,
        List<SqlTableSchemaDto> updatedSchema,
        String message
) {
    public SqlExecuteResponse {
        columns = columns == null ? List.of() : List.copyOf(columns);
        rows = rows == null ? List.of() : List.copyOf(rows);
        updatedSchema = updatedSchema == null ? List.of() : List.copyOf(updatedSchema);
    }
}
