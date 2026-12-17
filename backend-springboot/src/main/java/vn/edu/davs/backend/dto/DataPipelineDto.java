package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Saved Data Pipeline representation returned by {@code /api/v1/pipelines} (Stage 4).
 */
public record DataPipelineDto(
        UUID id,
        String name,
        String description,
        String sourceType,
        UUID sourceId,
        String tableName,
        List<PipelineStepConfigDto> steps,
        UUID cleanWorkbookId,
        UUID ownerId,
        Instant createdAt,
        Instant updatedAt
) {
}
