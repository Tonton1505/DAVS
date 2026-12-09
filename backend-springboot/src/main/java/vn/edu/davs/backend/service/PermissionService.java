package vn.edu.davs.backend.service;

import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.enu.SiteRole;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Central RBAC + resource-level policy evaluation engine (T-006, context.md section 6).
 *
 * <p>Evaluation order:
 * <ol>
 *   <li>SiteRole capability ceiling (e.g. VIEWER never gets WEB_EDIT per BUS-PRJ-08)</li>
 *   <li>Parent project LOCKED constraints (DIS-PRJ-03 &amp; BUS-PRJ-09)</li>
 *   <li>Resource ownership (unless locked by parent project)</li>
 *   <li>Explicit DENY rules (user + groups) — DENY always beats ALLOW</li>
 *   <li>Explicit ALLOW rules (user + groups) or SITE_ADMIN role</li>
 *   <li>Default deny</li>
 * </ol>
 */
public interface PermissionService {


    /**
     * Allows domain modules or tests to register a {@link ResourceMetadataResolver} dynamically.
     */
    void registerResolver(ResourceMetadataResolver resolver);


    /**
     * Asserts that {@code user} holds {@code capability} on {@code resource}; otherwise throws
     * {@link DavsException} with {@link ErrorCode#ERR_PRJ_03} (HTTP 403).
     */
    void require(DavsUser user, Capability capability, ResourceRef resource);


    /**
     * Asserts that {@code user} has at least {@code minimumRole}; otherwise throws
     * {@link DavsException} with {@link ErrorCode#ERR_PRJ_03} (HTTP 403).
     */
    void requireRole(DavsUser user, SiteRole minimumRole);


    /**
     * Evaluates whether {@code user} has {@code capability} on {@code resource}.
     */
    boolean can(DavsUser user, Capability capability, ResourceRef resource);


    /**
     * Returns {@code true} if an explicit {@code DENY} rule exists for {@code user} (or any of their groups)
     * on {@code resource} or its effective inherited/locked parent scope.
     */
    default boolean hasExplicitDeny(DavsUser user, Capability capability, ResourceRef resource) {
        return false;
    }


    /**
     * Evaluates {@link Capability#VIEW} in batch for multiple resources, allowing items in
     * {@code defaultProjectResources} unless an explicit {@code DENY} rule applies.
     */
    default Map<ResourceRef, Boolean> evaluateViewBatch(
            DavsUser user,
            List<ResourceRef> resources,
            Set<ResourceRef> defaultProjectResources
    ) {
        if (user == null || resources == null || resources.isEmpty()) {
            return Map.of();
        }
        Map<ResourceRef, Boolean> result = new LinkedHashMap<>();
        for (ResourceRef ref : resources) {
            if (ref == null || result.containsKey(ref)) {
                continue;
            }
            boolean allowed = can(user, Capability.VIEW, ref);
            if (!allowed && defaultProjectResources != null && defaultProjectResources.contains(ref)) {
                allowed = !hasExplicitDeny(user, Capability.VIEW, ref);
            }
            result.put(ref, allowed);
        }
        return result;
    }


    /**
     * Computes the full effective set of {@link Capability} values granted to {@code user} on {@code resource}.
     */
    Set<Capability> effective(DavsUser user, ResourceRef resource);
}
