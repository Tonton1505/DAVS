package vn.edu.davs.backend.project;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.ProjectResourceMetadataResolver;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dto.CreateProjectRequest;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.enu.SubjectType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Reproduces BUG-C2-09: creating a child project with permission mode INHERIT is
 * persisted as CUSTOMIZABLE, so the child stops inheriting permissions from its parent (UC05, UC07).
 */
class BugC209InheritPermissionModeReproductionTests {

    private static final String CHILD_NAME = "Bao cao Q1";

    /** In-memory stand-in for the {@code projects} table: id -> stored {@code permission_mode}. */
    private final Map<UUID, String> storedPermissionModes = new HashMap<>();
    private final Map<UUID, UUID> storedParents = new HashMap<>();
    private final Map<UUID, UUID> storedOwners = new HashMap<>();

    private ProjectDao projectDao;
    private ProjectService projectService;

    private UUID parentId;
    private UUID childId;
    private DavsUser creator;

    @BeforeEach
    void setUp() {
        projectDao = mock(ProjectDao.class);
        SettingsService settingsService = mock(SettingsService.class);
        AuditService auditService = mock(AuditService.class);
        when(settingsService.getInt(SettingKey.PROJECT_MAX_DEPTH)).thenReturn(5);

        creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        parentId = UUID.randomUUID();
        childId = UUID.randomUUID();

        // Existing parent project (seed row as stored by V5/V8 migrations)
        storedPermissionModes.put(parentId, "CUSTOMIZABLE");
        storedParents.put(parentId, null);
        storedOwners.put(parentId, creator.getId());

        when(projectDao.computeDepth(parentId)).thenReturn(1);
        when(projectDao.existsSiblingName(parentId, CHILD_NAME)).thenReturn(false);

        // insertProject: persist exactly the permission_mode string ProjectService decides to write
        when(projectDao.insertProject(anyString(), any(), eq(parentId), eq(creator.getId()), anyString()))
                .thenAnswer(inv -> {
                    storedPermissionModes.put(childId, inv.getArgument(4));
                    storedParents.put(childId, inv.getArgument(2));
                    storedOwners.put(childId, inv.getArgument(3));
                    return childId;
                });

        // findById: read back whatever was persisted (no hardcoded result)
        when(projectDao.findById(any(UUID.class))).thenAnswer(inv -> {
            UUID id = inv.getArgument(0);
            if (!storedPermissionModes.containsKey(id)) {
                return Optional.empty();
            }
            return Optional.of(new ProjectDto(
                    id,
                    id.equals(childId) ? CHILD_NAME : "Phong Kinh doanh",
                    null,
                    storedParents.get(id),
                    storedOwners.get(id),
                    storedPermissionModes.get(id),
                    false,
                    id.equals(childId) ? 2 : 1,
                    Instant.now(),
                    Instant.now()
            ));
        });

        projectService = new ProjectService(projectDao, settingsService, auditService);
    }

    @Test
    void bugC2_09_createProjectWithInheritModeMustPersistInherit() {
        // Step: Creator creates a child project and selects "Ke thua" (INHERIT)
        CreateProjectRequest request = new CreateProjectRequest(
                CHILD_NAME, "Du an con", parentId, PermissionMode.INHERIT);

        ProjectDto created = projectService.createProject(request, creator);

        // Capture the permission_mode value actually sent to the database layer
        ArgumentCaptor<String> modeCaptor = ArgumentCaptor.forClass(String.class);
        verify(projectDao).insertProject(
                eq(CHILD_NAME), eq("Du an con"), eq(parentId), eq(creator.getId()), modeCaptor.capture());

        // Expected (SRS UC05/UC07): INHERIT is stored in projects.permission_mode
        assertThat(modeCaptor.getValue())
                .as("projects.permission_mode written for a child created with INHERIT")
                .isEqualTo("INHERIT");
        assertThat(created.permissionMode())
                .as("permissionMode returned to the UI after creation")
                .isEqualTo("INHERIT");
    }

    @Test
    void bugC2_09_childCreatedWithInheritMustReceivePermissionGrantedOnParentLater() {
        // Step 1: Creator creates child project with INHERIT under parent
        projectService.createProject(new CreateProjectRequest(
                CHILD_NAME, "Du an con", parentId, PermissionMode.INHERIT), creator);

        // Step 2: real PermissionService reading project metadata from the persisted rows,
        // mapped through the production ProjectResourceMetadataResolver.mapMode(...)
        List<PermissionRule> permissionRules = new ArrayList<>();
        PermissionRuleStore ruleStore = (resource, userId, groupIds) -> permissionRules.stream()
                .filter(rule -> rule.resourceType() == resource.type() && rule.resourceId().equals(resource.id()))
                .filter(rule -> rule.subjectType() == SubjectType.USER && rule.subjectId().equals(userId))
                .toList();
        GroupMembershipProvider groupProvider = userId -> Set.of();
        ResourceMetadataResolver projectResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.PROJECT;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID id) {
                if (!storedPermissionModes.containsKey(id)) {
                    return Optional.empty();
                }
                return Optional.of(ResourceMetadata.project(
                        id,
                        storedOwners.get(id),
                        storedParents.get(id),
                        ProjectResourceMetadataResolver.mapMode(storedPermissionModes.get(id))
                ));
            }
        };
        PermissionService permissionService = new PermissionService(ruleStore, groupProvider, List.of(projectResolver));

        // Step 3: AFTER the child exists, admin grants VIEW on the PARENT project to an analyst
        DavsUser analyst = DavsUser.of(UUID.randomUUID(), "analyst@davs.local", "Analyst", SiteRole.VIEWER);
        permissionRules.add(PermissionRule.of(
                SubjectType.USER, analyst.getId(), ResourceRef.project(parentId), Capability.VIEW, Effect.ALLOW));

        // Sanity check: the grant itself works on the parent (guards against a mis-built fixture)
        assertThat(permissionService.can(analyst, Capability.VIEW, ResourceRef.project(parentId)))
                .as("analyst can VIEW parent project after the grant")
                .isTrue();

        // Expected: child in INHERIT mode automatically inherits the new parent grant
        assertThat(permissionService.can(analyst, Capability.VIEW, ResourceRef.project(childId)))
                .as("analyst can VIEW child project created with INHERIT (stored mode = %s)",
                        storedPermissionModes.get(childId))
                .isTrue();
    }
}
