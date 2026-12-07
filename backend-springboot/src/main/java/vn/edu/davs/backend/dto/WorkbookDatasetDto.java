package vn.edu.davs.backend.dto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tabular dataset response for a workbook (Contract A — {@code GET /api/v1/workbooks/{id}/dataset}).
 */
public record WorkbookDatasetDto(
        UUID workbookId,
        String name,
        String fileName,
        int totalRows,
        int returnedRows,
        List<ColumnSchemaDto> columnSchemas,
        List<Map<String, Object>> rows
) {

    public WorkbookDatasetDto {
        columnSchemas = columnSchemas != null ? List.copyOf(columnSchemas) : List.of();
        rows = rows != null ? List.copyOf(rows) : List.of();
    }

    /**
     * Inferred schema metadata for a dataset column.
     */
    public record ColumnSchemaDto(String name, String dataType, String role) {
    }
}
