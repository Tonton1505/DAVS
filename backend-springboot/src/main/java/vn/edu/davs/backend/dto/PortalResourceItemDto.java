package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Portal resource item returned by {@code GET /api/v1/favorites} and {@code GET /api/v1/recents} (Contract B).
 */
public record PortalResourceItemDto(
        String resourceType,
        UUID resourceId,
        String name,
        String projectName,
        Instant updatedAt,
        Instant viewedAt
) {
}
