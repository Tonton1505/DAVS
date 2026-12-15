package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Request body for {@code POST /api/v1/sql/save-as-dataset} (Stage 4 SQL Query Workspace).
 * Accepts either a SQL query target ({@code sourceType}, {@code sourceId}, {@code sql}) or
 * explicit tabular {@code columns} and {@code rows} to persist as a clean Workbook dataset.
 */
public record SqlSaveAsDatasetRequest(
        @NotBlank(message = "Tên dữ liệu sạch không được để trống")
        @Size(max = 255, message = "Tên dữ liệu sạch không vượt quá 255 ký tự")
        String name,
        String description,
        UUID projectId,
        String sourceType,
        UUID sourceId,
        String tableName,
        String sql,
        List<String> columns,
        List<Map<String, Object>> rows,
        Boolean overwrite
) {
    public SqlSaveAsDatasetRequest {
        columns = columns == null ? List.of() : List.copyOf(columns);
        rows = rows == null ? List.of() : List.copyOf(rows);
    }
}
