package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Response item for {@code GET /api/v1/shared-with-me} (NN-GD1-01, UC22).
 */
public record SharedWithMeItemDto(
        String resourceType,
        UUID resourceId,
        String name,
        String projectName,
        String sharedBy,
        String permissionLevel,
        String message,
        Instant sharedAt
) {
}
