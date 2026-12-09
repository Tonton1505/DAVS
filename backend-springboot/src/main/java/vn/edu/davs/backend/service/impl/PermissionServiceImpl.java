package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.enu.SiteRole;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import vn.edu.davs.backend.service.PermissionService;

@Service
public class PermissionServiceImpl implements PermissionService {


    private static final int MAX_PARENT_DEPTH = 5;


    private final PermissionRuleStore ruleStore;

    private final GroupMembershipProvider groupMembershipProvider;

    private final Map<ResourceType, ResourceMetadataResolver> resolvers = new ConcurrentHashMap<>();


    @Autowired
    public PermissionServiceImpl(
            PermissionRuleStore ruleStore,
            GroupMembershipProvider groupMembershipProvider,
            List<ResourceMetadataResolver> resolverBeans
    ) {
        this.ruleStore = ruleStore;
        this.groupMembershipProvider = groupMembershipProvider;
        if (resolverBeans != null) {
            resolverBeans.forEach(this::registerResolver);
        }
    }


    /**
     * Allows domain modules or tests to register a {@link ResourceMetadataResolver} dynamically.
     */
    @Override
    public void registerResolver(ResourceMetadataResolver resolver) {
        if (resolver != null && resolver.supports() != null) {
            resolvers.put(resolver.supports(), resolver);
        }
    }


    /**
     * Asserts that {@code user} holds {@code capability} on {@code resource}; otherwise throws
     * {@link DavsException} with {@link ErrorCode#ERR_PRJ_03} (HTTP 403).
     */
    @Override
    public void require(DavsUser user, Capability capability, ResourceRef resource) {
        if (!can(user, capability, resource)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
    }


    /**
     * Asserts that {@code user} has at least {@code minimumRole}; otherwise throws
     * {@link DavsException} with {@link ErrorCode#ERR_PRJ_03} (HTTP 403).
     */
    @Override
    public void requireRole(DavsUser user, SiteRole minimumRole) {
        if (user == null || minimumRole == null || !user.getSiteRole().isAtLeast(minimumRole)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
    }


    /**
     * Evaluates whether {@code user} has {@code capability} on {@code resource}.
     */
    @Override
    public boolean can(DavsUser user, Capability capability, ResourceRef resource) {
        if (user == null || capability == null || resource == null) {
            return false;
        }
        if (!user.getSiteRole().supports(capability)) {
            return false;
        }
        EvaluationContext ctx = buildContext(user, resource);
        return evaluateCapability(user, capability, resource, ctx);
    }


    @Override
    public boolean hasExplicitDeny(DavsUser user, Capability capability, ResourceRef resource) {
        if (user == null || capability == null || resource == null) {
            return false;
        }
        EvaluationContext ctx = buildContext(user, resource);
        return hasExplicitDeny(ctx, capability);
    }


    @Override
    public Map<ResourceRef, Boolean> evaluateViewBatch(
            DavsUser user,
            List<ResourceRef> resources,
            Set<ResourceRef> defaultProjectResources
    ) {
        if (user == null || resources == null || resources.isEmpty()) {
            return Map.of();
        }
        Map<ResourceRef, Boolean> result = new LinkedHashMap<>();
        if (!user.getSiteRole().supports(Capability.VIEW)) {
            for (ResourceRef ref : resources) {
                if (ref != null) {
                    result.putIfAbsent(ref, false);
                }
            }
            return result;
        }

        Set<UUID> groupIds = groupMembershipProvider.findGroupIdsForUser(user.getId());
        Map<ResourceRef, Optional<ResourceMetadata>> metadataCache = new HashMap<>();
        Map<ResourceRef, List<PermissionRule>> rulesCache = new HashMap<>();

        for (ResourceRef ref : resources) {
            if (ref == null || result.containsKey(ref)) {
                continue;
            }
            EvaluationContext ctx = buildContext(user, ref, groupIds, metadataCache, rulesCache);
            boolean allowed = evaluateCapability(user, Capability.VIEW, ref, ctx);
            if (!allowed && defaultProjectResources != null && defaultProjectResources.contains(ref)) {
                allowed = !hasExplicitDeny(ctx, Capability.VIEW);
            }
            result.put(ref, allowed);
        }
        return result;
    }


    /**
     * Computes the full effective set of {@link Capability} values granted to {@code user} on {@code resource}.
     */
    @Override
    public Set<Capability> effective(DavsUser user, ResourceRef resource) {
        if (user == null || resource == null) {
            return Set.of();
        }
        EvaluationContext ctx = buildContext(user, resource);
        EnumSet<Capability> granted = EnumSet.noneOf(Capability.class);
        for (Capability capability : Capability.values()) {
            if (user.getSiteRole().supports(capability)
                    && evaluateCapability(user, capability, resource, ctx)) {
                granted.add(capability);
            }
        }
        return Collections.unmodifiableSet(granted);
    }


    private boolean evaluateCapability(
            DavsUser user,
            Capability capability,
            ResourceRef resource,
            EvaluationContext ctx
    ) {
        // DIS-PRJ-03: Child resources inside a LOCKED project cannot have their own permissions changed
        if (ctx.lockedByParentProject
                && resource.type() != ResourceType.PROJECT
                && capability == Capability.CHANGE_PERMISSIONS) {
            return false;
        }

        // BUS-PRJ-09: Owner has full capabilities within SiteRole unless locked by parent project
        if (!ctx.lockedByParentProject && ctx.isOwner) {
            return true;
        }

        List<PermissionRule> matchingRules = ctx.rulesByCapability.getOrDefault(capability, List.of());
        boolean hasDeny = false;
        boolean hasAllow = false;
        for (PermissionRule rule : matchingRules) {
            if (rule.effect() == Effect.DENY) {
                hasDeny = true;
                break;
            }
            if (rule.effect() == Effect.ALLOW) {
                hasAllow = true;
            }
        }

        // BUS-PRJ-07 / BUS-GRP-03: DENY always overrides ALLOW and admin default
        if (hasDeny) {
            return false;
        }
        if (hasAllow) {
            return true;
        }
        return user.getSiteRole() == SiteRole.SITE_ADMIN;
    }


    private boolean hasExplicitDeny(EvaluationContext ctx, Capability capability) {
        return ctx.rulesByCapability.getOrDefault(capability, List.of()).stream()
                .anyMatch(rule -> rule.effect() == Effect.DENY);
    }


    private EvaluationContext buildContext(DavsUser user, ResourceRef resource) {
        return buildContext(user, resource, null, null, null);
    }


    private EvaluationContext buildContext(
            DavsUser user,
            ResourceRef resource,
            Set<UUID> cachedGroupIds,
            Map<ResourceRef, Optional<ResourceMetadata>> metadataCache,
            Map<ResourceRef, List<PermissionRule>> rulesCache
    ) {
        ResourceMetadata targetMeta = resolveMetadataCached(resource, metadataCache).orElse(null);
        boolean isOwner = targetMeta != null && user.getId().equals(targetMeta.ownerId());

        List<ResourceRef> effectiveScope = new ArrayList<>();
        boolean lockedByParentProject = false;
        ResourceRef lockingProject = null;

        // Walk parent chain to detect LOCKED enclosing project and INHERIT chain
        List<ResourceRef> inheritChain = new ArrayList<>();
        inheritChain.add(resource);

        Set<ResourceRef> visited = new HashSet<>();
        visited.add(resource);

        ResourceMetadata current = targetMeta;
        boolean continueInheriting = targetMeta == null || targetMeta.permissionMode() == PermissionMode.INHERIT;

        for (int depth = 0; depth < MAX_PARENT_DEPTH && current != null && current.parent() != null; depth++) {
            ResourceRef parentRef = current.parent();
            if (!visited.add(parentRef)) {
                break;
            }
            ResourceMetadata parentMeta = resolveMetadataCached(parentRef, metadataCache).orElse(null);
            if (parentRef.type() == ResourceType.PROJECT
                    && parentMeta != null
                    && parentMeta.permissionMode() == PermissionMode.LOCKED) {
                lockedByParentProject = true;
                lockingProject = parentRef;
            }
            if (continueInheriting) {
                inheritChain.add(parentRef);
                continueInheriting = parentMeta == null || parentMeta.permissionMode() == PermissionMode.INHERIT;
            }
            current = parentMeta;
        }

        if (lockedByParentProject && lockingProject != null) {
            effectiveScope.add(lockingProject);
        } else {
            effectiveScope.addAll(inheritChain);
        }

        Set<UUID> groupIds = cachedGroupIds != null
                ? cachedGroupIds
                : groupMembershipProvider.findGroupIdsForUser(user.getId());
        Map<Capability, List<PermissionRule>> rulesByCapability = new EnumMap<>(Capability.class);
        for (ResourceRef scopeResource : effectiveScope) {
            List<PermissionRule> rules = findMatchingRulesCached(scopeResource, user.getId(), groupIds, rulesCache);
            for (PermissionRule rule : rules) {
                rulesByCapability
                        .computeIfAbsent(rule.capability(), ignored -> new ArrayList<>())
                        .add(rule);
            }
        }

        return new EvaluationContext(isOwner, lockedByParentProject, rulesByCapability);
    }


    private Optional<ResourceMetadata> resolveMetadataCached(
            ResourceRef resource,
            Map<ResourceRef, Optional<ResourceMetadata>> metadataCache
    ) {
        if (metadataCache != null) {
            return metadataCache.computeIfAbsent(resource, this::resolveMetadata);
        }
        return resolveMetadata(resource);
    }


    private List<PermissionRule> findMatchingRulesCached(
            ResourceRef scopeResource,
            UUID userId,
            Set<UUID> groupIds,
            Map<ResourceRef, List<PermissionRule>> rulesCache
    ) {
        if (rulesCache != null) {
            return rulesCache.computeIfAbsent(
                    scopeResource,
                    key -> ruleStore.findMatchingRules(key, userId, groupIds)
            );
        }
        return ruleStore.findMatchingRules(scopeResource, userId, groupIds);
    }


    private Optional<ResourceMetadata> resolveMetadata(ResourceRef resource) {
        ResourceMetadataResolver resolver = resolvers.get(resource.type());
        if (resolver == null) {
            return Optional.empty();
        }
        return resolver.resolve(resource.id());
    }


    private record EvaluationContext(
            boolean isOwner,
            boolean lockedByParentProject,
            Map<Capability, List<PermissionRule>> rulesByCapability
    ) {
    }
}
