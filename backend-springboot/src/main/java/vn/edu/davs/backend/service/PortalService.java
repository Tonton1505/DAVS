package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
import vn.edu.davs.backend.dto.ToggleFavoriteRequest;
import vn.edu.davs.backend.dto.ToggleFavoriteResponse;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Portal service managing personal favorites and recent view history (Contract B).
 */
public interface PortalService {

    ToggleFavoriteResponse toggleFavorite(ToggleFavoriteRequest request, DavsUser actor);

    List<PortalResourceItemDto> listFavorites(DavsUser actor);

    List<PortalResourceItemDto> listRecents(DavsUser actor, Integer limit);

    List<SharedWithMeItemDto> listSharedWithMe(DavsUser actor);

    void recordRecentView(DavsUser actor, ResourceType resourceType, UUID resourceId);

    default boolean isFavorite(DavsUser actor, ResourceType resourceType, UUID resourceId) {
        return false;
    }

    default boolean isInDefaultProject(ResourceType resourceType, UUID resourceId) {
        return false;
    }
}
