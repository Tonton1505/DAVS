package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistence contract for Tableau Story Mode ({@code dashboard_stories}, V32).
 */
public interface IStoryDao {

    record StoryRow(
            UUID id,
            String name,
            String description,
            String slidesJson,
            UUID ownerId,
            String ownerName,
            Instant createdAt,
            Instant updatedAt
    ) {
    }

    List<StoryRow> listAll();

    Optional<StoryRow> findById(UUID id);

    StoryRow insert(String name, String description, String slidesJson, UUID ownerId);

    Optional<StoryRow> update(UUID id, String name, String description, String slidesJson);

    int deleteById(UUID id);
}
