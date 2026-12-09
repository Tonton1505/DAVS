package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Soft-deleted resource item returned by {@code GET /api/v1/recycle-bin} (Contract B).
 */
public record RecycleBinItemDto(
        String resourceType,
        UUID id,
        String name,
        String parentProjectName,
        Instant deletedAt,
        String ownerName
) {
}
