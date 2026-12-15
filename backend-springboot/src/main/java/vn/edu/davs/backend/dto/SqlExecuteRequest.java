package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * Request body for {@code POST /api/v1/sql/execute} (Stage 4 SQL Query Workspace).
 */
public record SqlExecuteRequest(
        @NotBlank(message = "Loại nguồn dữ liệu không được để trống (WORKBOOK hoặc MYSQL)")
        String sourceType,
        @NotNull(message = "Mã nguồn dữ liệu không được để trống")
        UUID sourceId,
        String tableName,
        @NotBlank(message = "Câu lệnh SQL không được để trống")
        String sql
) {
}
