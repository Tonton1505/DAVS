package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tableau Story presentation DTO returned by {@code /api/v1/stories} (Stage 4).
 */
public record StoryDto(
        UUID id,
        String name,
        String description,
        List<Map<String, Object>> slides,
        UUID ownerId,
        String ownerName,
        Instant createdAt,
        Instant updatedAt
) {
}
