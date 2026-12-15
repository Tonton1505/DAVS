package vn.edu.davs.backend.dto;

import java.util.List;

/**
 * Table metadata returned by MySQL connection tests and {@code /api/v1/sql/schema} (Stage 4).
 */
public record SqlTableSchemaDto(
        String tableName,
        long rowCount,
        List<SqlColumnSchemaDto> columns
) {
    public SqlTableSchemaDto {
        columns = columns == null ? List.of() : List.copyOf(columns);
    }
}
