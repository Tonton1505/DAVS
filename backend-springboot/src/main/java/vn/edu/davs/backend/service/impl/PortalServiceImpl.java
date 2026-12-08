package vn.edu.davs.backend.service.impl;

import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.ToggleFavoriteRequest;
import vn.edu.davs.backend.dto.ToggleFavoriteResponse;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;

@RequiredArgsConstructor
@Service
public class PortalServiceImpl implements PortalService {

    private static final int DEFAULT_RECENTS_LIMIT = 20;
    private static final int MAX_RECENTS_LIMIT = 100;
    private static final Set<ResourceType> SUPPORTED_TYPES = EnumSet.of(
            ResourceType.PROJECT,
            ResourceType.WORKBOOK,
            ResourceType.DASHBOARD
    );

    private final IPortalDao portalDao;
    private final PermissionService permissionService;

    @Transactional
    @Override
    public ToggleFavoriteResponse toggleFavorite(ToggleFavoriteRequest request, DavsUser actor) {
        DavsUser authenticatedActor = requireActor(actor);
        if (request == null || request.resourceId() == null) {
            throw DavsException.withMessage(ErrorCode.ERR_PRJ_02, "Thông tin tài nguyên không hợp lệ.", List.of());
        }
        ResourceType type = parseResourceType(request.resourceType());
        UUID resourceId = request.resourceId();

        if (portalDao.existsFavorite(authenticatedActor.getId(), type, resourceId)) {
            portalDao.deleteFavorite(authenticatedActor.getId(), type, resourceId);
            return new ToggleFavoriteResponse(false);
        }

        if (!portalDao.resourceExists(type, resourceId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài nguyên yêu cầu.");
        }
        permissionService.require(authenticatedActor, Capability.VIEW, new ResourceRef(type, resourceId));
        portalDao.insertFavorite(authenticatedActor.getId(), type, resourceId);
        return new ToggleFavoriteResponse(true);
    }

    @Transactional(readOnly = true)
    @Override
    public List<PortalResourceItemDto> listFavorites(DavsUser actor) {
        DavsUser authenticatedActor = requireActor(actor);
        return portalDao.listFavorites(authenticatedActor.getId()).stream()
                .filter(item -> canView(authenticatedActor, item))
                .toList();
    }

    @Transactional(readOnly = true)
    @Override
    public List<PortalResourceItemDto> listRecents(DavsUser actor, Integer limit) {
        DavsUser authenticatedActor = requireActor(actor);
        int effectiveLimit = DEFAULT_RECENTS_LIMIT;
        if (limit != null) {
            effectiveLimit = Math.max(1, Math.min(limit, MAX_RECENTS_LIMIT));
        }
        return portalDao.listRecents(authenticatedActor.getId(), MAX_RECENTS_LIMIT).stream()
                .filter(item -> canView(authenticatedActor, item))
                .limit(effectiveLimit)
                .toList();
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Override
    public void recordRecentView(DavsUser actor, ResourceType resourceType, UUID resourceId) {
        if (actor == null || actor.getId() == null || resourceType == null || resourceId == null) {
            return;
        }
        if (!SUPPORTED_TYPES.contains(resourceType)) {
            return;
        }
        portalDao.upsertRecentView(actor.getId(), resourceType, resourceId);
    }

    private DavsUser requireActor(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        return actor;
    }

    private ResourceType parseResourceType(String raw) {
        if (raw == null || raw.isBlank()) {
            throw invalidResourceTypeException();
        }
        try {
            ResourceType parsed = ResourceType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
            if (!SUPPORTED_TYPES.contains(parsed)) {
                throw invalidResourceTypeException();
            }
            return parsed;
        } catch (IllegalArgumentException ex) {
            throw invalidResourceTypeException();
        }
    }

    private DavsException invalidResourceTypeException() {
        return DavsException.withMessage(
                ErrorCode.ERR_PRJ_02,
                "Loại tài nguyên không hợp lệ. Chỉ hỗ trợ PROJECT, WORKBOOK hoặc DASHBOARD.",
                List.of()
        );
    }

    private boolean canView(DavsUser actor, PortalResourceItemDto item) {
        if (item == null || item.resourceId() == null || item.resourceType() == null) {
            return false;
        }
        ResourceType type;
        try {
            type = ResourceType.valueOf(item.resourceType().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return false;
        }
        if (!SUPPORTED_TYPES.contains(type)) {
            return false;
        }
        return permissionService.can(actor, Capability.VIEW, new ResourceRef(type, item.resourceId()));
    }
}
