package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Resource shared with the authenticated user returned by {@code GET /api/v1/shared-with-me}.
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
