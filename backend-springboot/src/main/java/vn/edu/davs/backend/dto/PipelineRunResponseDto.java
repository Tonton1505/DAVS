package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Execution summary and preview dataset returned by {@code POST /api/v1/pipelines/{id}/run}.
 */
public record PipelineRunResponseDto(
        UUID runId,
        UUID pipelineId,
        String status,
        int rawRowCount,
        int cleanRowCount,
        List<PipelineStepMetricDto> stepMetrics,
        UUID cleanWorkbookId,
        String cleanWorkbookName,
        List<SqlColumnSchemaDto> columns,
        List<Map<String, Object>> previewRows,
        List<Map<String, Object>> cleanRows,
        Instant startedAt,
        Instant finishedAt,
        String errorMessage
) {
}
