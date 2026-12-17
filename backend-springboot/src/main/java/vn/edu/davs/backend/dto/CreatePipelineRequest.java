package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/**
 * Request payload for creating or updating a Data Pipeline ({@code POST/PUT /api/v1/pipelines}).
 */
public record CreatePipelineRequest(
        @NotBlank(message = "Tên Data Pipeline không được để trống")
        @Size(max = 255, message = "Tên Data Pipeline tối đa 255 ký tự")
        String name,

        String description,

        @NotBlank(message = "sourceType không được để trống (WORKBOOK hoặc MYSQL)")
        String sourceType,

        @NotNull(message = "sourceId không được để trống")
        UUID sourceId,

        String tableName,

        List<PipelineStepConfigDto> steps
) {
}
