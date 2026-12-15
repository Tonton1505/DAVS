package vn.edu.davs.backend.dto;

import java.util.List;

/**
 * Response body for {@code POST /api/v1/mysql-connections/test} (Stage 4).
 */
public record MySqlConnectionTestResponse(
        boolean connected,
        String version,
        String message,
        List<String> tables,
        List<SqlTableSchemaDto> schemas
) {
    public MySqlConnectionTestResponse {
        tables = tables == null ? List.of() : List.copyOf(tables);
        schemas = schemas == null ? List.of() : List.copyOf(schemas);
    }
}
