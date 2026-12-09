package vn.edu.davs.backend.service.impl;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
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
        boolean inDefaultProject = portalDao.isInDefaultProject(type, resourceId);
        if (!canView(authenticatedActor, type, resourceId, inDefaultProject)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        portalDao.insertFavorite(authenticatedActor.getId(), type, resourceId);
        return new ToggleFavoriteResponse(true);
    }

    @Transactional(readOnly = true)
    @Override
    public List<PortalResourceItemDto> listFavorites(DavsUser actor) {
        DavsUser authenticatedActor = requireActor(actor);
        List<IPortalDao.PortalResourceRow> rows = portalDao.listFavoriteRows(authenticatedActor.getId());
        return filterViewableRows(authenticatedActor, rows, rows.size());
    }

    @Transactional(readOnly = true)
    @Override
    public List<PortalResourceItemDto> listRecents(DavsUser actor, Integer limit) {
        DavsUser authenticatedActor = requireActor(actor);
        int effectiveLimit = DEFAULT_RECENTS_LIMIT;
        if (limit != null) {
            effectiveLimit = Math.max(1, Math.min(limit, MAX_RECENTS_LIMIT));
        }
        List<IPortalDao.PortalResourceRow> rows =
                portalDao.listRecentRows(authenticatedActor.getId(), MAX_RECENTS_LIMIT);
        return filterViewableRows(authenticatedActor, rows, effectiveLimit);
    }

    @Transactional(readOnly = true)
    @Override
    public List<SharedWithMeItemDto> listSharedWithMe(DavsUser actor) {
        DavsUser authenticatedActor = requireActor(actor);
        if (!authenticatedActor.getSiteRole().supports(Capability.VIEW)) {
            return List.of();
        }
        return portalDao.listSharedWithMe(authenticatedActor.getId(), authenticatedActor.getEmail()).stream()
                .filter(item -> isNotDeniedView(authenticatedActor, item))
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

    @Transactional(readOnly = true)
    @Override
    public boolean isFavorite(DavsUser actor, ResourceType resourceType, UUID resourceId) {
        if (actor == null || actor.getId() == null || resourceType == null || resourceId == null) {
            return false;
        }
        if (!SUPPORTED_TYPES.contains(resourceType)) {
            return false;
        }
        return portalDao.existsFavorite(actor.getId(), resourceType, resourceId);
    }

    @Transactional(readOnly = true)
    @Override
    public boolean isInDefaultProject(ResourceType resourceType, UUID resourceId) {
        if (resourceType == null || resourceId == null || !SUPPORTED_TYPES.contains(resourceType)) {
            return false;
        }
        return portalDao.isInDefaultProject(resourceType, resourceId);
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

    private List<PortalResourceItemDto> filterViewableRows(
            DavsUser actor,
            List<IPortalDao.PortalResourceRow> rows,
            int maxItems
    ) {
        if (rows == null || rows.isEmpty() || maxItems <= 0) {
            return List.of();
        }
        List<PortalResourceItemDto> result = new ArrayList<>(Math.min(rows.size(), maxItems));
        int chunkSize = Math.max(1, maxItems);
        for (int start = 0; start < rows.size() && result.size() < maxItems; start += chunkSize) {
            int end = Math.min(rows.size(), start + chunkSize);
            List<IPortalDao.PortalResourceRow> chunk = rows.subList(start, end);
            Map<ResourceRef, Boolean> decisions = evaluateViewForChunk(actor, chunk);
            for (IPortalDao.PortalResourceRow row : chunk) {
                ResourceRef ref = toSupportedRef(row);
                if (ref != null && Boolean.TRUE.equals(decisions.get(ref))) {
                    result.add(row.item());
                    if (result.size() >= maxItems) {
                        break;
                    }
                }
            }
        }
        return result;
    }

    private Map<ResourceRef, Boolean> evaluateViewForChunk(
            DavsUser actor,
            List<IPortalDao.PortalResourceRow> chunk
    ) {
        List<ResourceRef> refs = new ArrayList<>(chunk.size());
        Set<ResourceRef> defaultRefs = new HashSet<>();
        for (IPortalDao.PortalResourceRow row : chunk) {
            ResourceRef ref = toSupportedRef(row);
            if (ref != null) {
                refs.add(ref);
                if (row.inDefaultProject()) {
                    defaultRefs.add(ref);
                }
            }
        }
        if (refs.isEmpty()) {
            return Map.of();
        }
        Map<ResourceRef, Boolean> batchResult = permissionService.evaluateViewBatch(actor, refs, defaultRefs);
        if (batchResult != null && !batchResult.isEmpty()) {
            return batchResult;
        }
        Map<ResourceRef, Boolean> fallback = new LinkedHashMap<>();
        for (ResourceRef ref : refs) {
            fallback.computeIfAbsent(ref, key -> canView(actor, key.type(), key.id(), defaultRefs.contains(key)));
        }
        return fallback;
    }

    private ResourceRef toSupportedRef(IPortalDao.PortalResourceRow row) {
        if (row == null || row.item() == null || row.item().resourceId() == null || row.item().resourceType() == null) {
            return null;
        }
        ResourceType type;
        try {
            type = ResourceType.valueOf(row.item().resourceType().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return null;
        }
        if (!SUPPORTED_TYPES.contains(type)) {
            return null;
        }
        return new ResourceRef(type, row.item().resourceId());
    }

    private boolean canView(DavsUser actor, ResourceType type, UUID resourceId, boolean inDefaultProject) {
        if (actor == null || type == null || resourceId == null || !SUPPORTED_TYPES.contains(type)) {
            return false;
        }
        if (!actor.getSiteRole().supports(Capability.VIEW)) {
            return false;
        }
        ResourceRef ref = new ResourceRef(type, resourceId);
        if (permissionService.can(actor, Capability.VIEW, ref)) {
            return true;
        }
        if (inDefaultProject) {
            return !permissionService.hasExplicitDeny(actor, Capability.VIEW, ref);
        }
        return false;
    }

    private boolean isNotDeniedView(DavsUser actor, SharedWithMeItemDto item) {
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
        return !permissionService.hasExplicitDeny(actor, Capability.VIEW, new ResourceRef(type, item.resourceId()));
    }
}
