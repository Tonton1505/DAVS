package vn.edu.davs.backend.dto;

import java.util.List;
import java.util.UUID;

/**
 * Optional override payload for {@code POST /api/v1/pipelines/{id}/run}.
 */
public record PipelineRunRequest(
        String sourceType,
        UUID sourceId,
        String tableName,
        String outputDatasetName,
        List<PipelineStepConfigDto> steps
) {
}
