package vn.edu.davs.backend.dao;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
import vn.edu.davs.backend.enu.ResourceType;

/**
 * Persistence contract for Portal personal favorites and recent views (Contract B).
 */
public interface IPortalDao {

    boolean existsFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    void insertFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    void deleteFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    boolean resourceExists(ResourceType resourceType, UUID resourceId);

    default boolean isInDefaultProject(ResourceType resourceType, UUID resourceId) {
        return false;
    }

    List<PortalResourceItemDto> listFavorites(UUID userId);

    default List<PortalResourceRow> listFavoriteRows(UUID userId) {
        return listFavorites(userId).stream()
                .map(item -> new PortalResourceRow(item, isItemInDefaultProject(item)))
                .toList();
    }

    void upsertRecentView(UUID userId, ResourceType resourceType, UUID resourceId);

    List<PortalResourceItemDto> listRecents(UUID userId, int limit);

    default List<PortalResourceRow> listRecentRows(UUID userId, int limit) {
        return listRecents(userId, limit).stream()
                .map(item -> new PortalResourceRow(item, isItemInDefaultProject(item)))
                .toList();
    }

    default List<SharedWithMeItemDto> listSharedWithMe(UUID userId, String userEmail) {
        return List.of();
    }

    private boolean isItemInDefaultProject(PortalResourceItemDto item) {
        if (item == null || item.resourceType() == null || item.resourceId() == null) {
            return false;
        }
        try {
            ResourceType type = ResourceType.valueOf(item.resourceType().trim().toUpperCase(Locale.ROOT));
            return isInDefaultProject(type, item.resourceId());
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    record PortalResourceRow(PortalResourceItemDto item, boolean inDefaultProject) {
    }
}
