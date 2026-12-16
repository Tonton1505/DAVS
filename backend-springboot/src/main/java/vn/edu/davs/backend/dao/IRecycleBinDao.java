package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import vn.edu.davs.backend.dto.RecycleBinItemDto;

/**
 * Persistence contract for listing and permanently deleting soft-deleted projects and workbooks in the Recycle Bin (Contract B).
 */
public interface IRecycleBinDao {

    List<RecycleBinRow> listDeletedItems(UUID ownerIdOrNull);

    Optional<RecycleBinRow> findDeletedItem(String resourceType, UUID id);

    boolean permanentDelete(String resourceType, UUID id);

    record RecycleBinRow(
            String resourceType,
            UUID id,
            String name,
            String parentProjectName,
            Instant deletedAt,
            UUID ownerId,
            String ownerName
    ) {
        public RecycleBinItemDto toDto() {
            return new RecycleBinItemDto(resourceType, id, name, parentProjectName, deletedAt, ownerName);
        }
    }
}
