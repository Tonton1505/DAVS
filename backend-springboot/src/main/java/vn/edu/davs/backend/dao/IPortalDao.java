package vn.edu.davs.backend.dao;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.enu.ResourceType;

/**
 * Persistence contract for Portal personal favorites and recent views (Contract B).
 */
public interface IPortalDao {

    boolean existsFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    void insertFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    void deleteFavorite(UUID userId, ResourceType resourceType, UUID resourceId);

    boolean resourceExists(ResourceType resourceType, UUID resourceId);

    List<PortalResourceItemDto> listFavorites(UUID userId);

    void upsertRecentView(UUID userId, ResourceType resourceType, UUID resourceId);

    List<PortalResourceItemDto> listRecents(UUID userId, int limit);
}
