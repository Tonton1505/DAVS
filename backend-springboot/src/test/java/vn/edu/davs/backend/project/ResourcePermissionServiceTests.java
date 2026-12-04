package vn.edu.davs.backend.project;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.ResourcePermissionDao;
import vn.edu.davs.backend.dao.WorkbookDao;
import vn.edu.davs.backend.dto.ContentListResponse;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.ResourcePermissionsResponse;
import vn.edu.davs.backend.dto.UpdateResourcePermissionsRequest;
import vn.edu.davs.backend.dto.UpdateResourcePermissionsResponse;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.enu.SubjectType;
import vn.edu.davs.backend.exception.DavsException;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.ResourcePermissionService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Unit tests for UC07 permission bug fixes (BUG-PERM-01..04).
 */
class ResourcePermissionServiceTests {

    private ResourcePermissionDao permissionRepository;
    private ProjectDao projectRepository;
    private PermissionService permissionService;
    private AuditService auditService;
    private ResourceMetadataResolver projectResolver;
    private ResourceMetadataResolver workbookResolver;
    private ResourcePermissionService resourcePermissionService;

    private UUID ownerId;
    private DavsUser owner;
    private DavsUser viewer;

    @BeforeEach
    void setUp() {
        permissionRepository = mock(ResourcePermissionDao.class);
        projectRepository = mock(ProjectDao.class);
        permissionService = mock(PermissionService.class);
        auditService = mock(AuditService.class);
        projectResolver = mock(ResourceMetadataResolver.class);
        workbookResolver = mock(ResourceMetadataResolver.class);

        when(projectResolver.supports()).thenReturn(ResourceType.PROJECT);
        when(workbookResolver.supports()).thenReturn(ResourceType.WORKBOOK);

        resourcePermissionService = new ResourcePermissionService(
                permissionRepository,
                projectRepository,
                permissionService,
                auditService,
                List.of(projectResolver, workbookResolver)
        );

        ownerId = UUID.randomUUID();
        owner = DavsUser.of(ownerId, "owner@davs.local", "Owner User", SiteRole.CREATOR);
        viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer User", SiteRole.VIEWER);
    }

    @Test
    void unauthorizedActorOnLockedChildGets403ErrPrj03InsteadOf409() {
        UUID parentId = UUID.randomUUID();
        UUID childId = UUID.randomUUID();

        ProjectDto childProject = new ProjectDto(
                childId,
                "Child Project",
                null,
                parentId,
                ownerId,
                "INHERIT",
                false,
                2,
                Instant.now(),
                Instant.now()
        );
        when(projectRepository.findById(childId)).thenReturn(Optional.of(childProject));
        when(projectResolver.resolve(childId)).thenReturn(Optional.of(new ResourceMetadata(
                ResourceRef.project(childId),
                ownerId,
                ResourceRef.project(parentId),
                PermissionMode.INHERIT
        )));
        when(projectResolver.resolve(parentId)).thenReturn(Optional.of(new ResourceMetadata(
                ResourceRef.project(parentId),
                ownerId,
                null,
                PermissionMode.LOCKED
        )));
        when(permissionService.can(viewer, Capability.CHANGE_PERMISSIONS, ResourceRef.project(childId)))
                .thenReturn(false);

        UpdateResourcePermissionsRequest req = new UpdateResourcePermissionsRequest(List.of());

        // BUG-PERM-04: Unauthorized viewer must receive 403 ERR_PRJ_03, not 409 Conflict
        assertThatThrownBy(() -> resourcePermissionService.updatePermissions("project", childId, req, viewer))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        // Authorized owner still receives 409 Conflict (DIS-PRJ-03)
        assertThatThrownBy(() -> resourcePermissionService.updatePermissions("project", childId, req, owner))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);

        verify(permissionRepository, never()).replaceRules(any(), any(), any(), any());
    }

    @Test
    void groupAllowRuleExceedingMemberRoleCeilingEmitsBusPrj08Warning() {
        UUID projectId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID viewerMemberId = UUID.randomUUID();

        ProjectDto project = new ProjectDto(
                projectId,
                "Sales Project",
                null,
                null,
                ownerId,
                "CUSTOM",
                false,
                1,
                Instant.now(),
                Instant.now()
        );
        when(projectRepository.findById(projectId)).thenReturn(Optional.of(project));
        when(projectResolver.resolve(projectId)).thenReturn(Optional.of(new ResourceMetadata(
                ResourceRef.project(projectId),
                ownerId,
                null,
                PermissionMode.CUSTOM
        )));
        when(permissionRepository.existsActiveGroup(groupId)).thenReturn(true);
        when(permissionRepository.findGroupName(groupId)).thenReturn(Optional.of("All Users"));
        when(permissionRepository.findActiveGroupMembers(groupId)).thenReturn(List.of(
                new ResourcePermissionDao.UserSubjectRow(
                        viewerMemberId,
                        "viewer@davs.local",
                        "Viewer User",
                        SiteRole.VIEWER
                ),
                new ResourcePermissionDao.UserSubjectRow(
                        ownerId,
                        "owner@davs.local",
                        "Owner User",
                        SiteRole.CREATOR
                )
        ));
        when(permissionRepository.findRulesByResource(ResourceType.PROJECT, projectId)).thenReturn(List.of());

        UpdateResourcePermissionsRequest req = new UpdateResourcePermissionsRequest(List.of(
                new UpdateResourcePermissionsRequest.RuleInput(
                        SubjectType.GROUP,
                        groupId,
                        Capability.WEB_EDIT,
                        Effect.ALLOW
                )
        ));

        UpdateResourcePermissionsResponse resp = resourcePermissionService.updatePermissions(
                "project",
                projectId,
                req,
                owner
        );

        assertThat(resp.warnings())
                .hasSize(1)
                .first()
                .asString()
                .contains("WEB_EDIT")
                .contains("All Users")
                .contains("VIEWER")
                .contains("BUS-PRJ-08");
        verify(permissionRepository).replaceRules(eq(ResourceType.PROJECT), eq(projectId), any(), eq(ownerId));
    }

    @Test
    void resolveWorkbookPermissionsReturnsRealWorkbookName() {
        UUID projectId = UUID.randomUUID();
        UUID workbookId = UUID.randomUUID();

        when(workbookResolver.resolve(workbookId)).thenReturn(Optional.of(new ResourceMetadata(
                ResourceRef.workbook(workbookId),
                ownerId,
                ResourceRef.project(projectId),
                PermissionMode.INHERIT
        )));
        when(projectResolver.resolve(projectId)).thenReturn(Optional.of(new ResourceMetadata(
                ResourceRef.project(projectId),
                ownerId,
                null,
                PermissionMode.CUSTOM
        )));
        when(permissionRepository.findResourceName(ResourceType.WORKBOOK, workbookId))
                .thenReturn(Optional.of("Báo cáo Doanh thu 2026"));
        when(permissionService.can(owner, Capability.CHANGE_PERMISSIONS, ResourceRef.workbook(workbookId)))
                .thenReturn(true);
        when(permissionRepository.findRulesByResource(ResourceType.WORKBOOK, workbookId))
                .thenReturn(List.of());

        ResourcePermissionsResponse resp = resourcePermissionService.getPermissions("workbook", workbookId, owner);

        assertThat(resp.resourceName()).isEqualTo("Báo cáo Doanh thu 2026");
        assertThat(resp.canEdit()).isTrue();
    }

    @Test
    void workbookAllowedActionsIncludesChangePermissionsForOwner() {
        SettingsService settingsService = mock(SettingsService.class);
        WorkbookDao workbookDao = mock(WorkbookDao.class);
        when(settingsService.getInt(SettingKey.PROJECT_MAX_DEPTH)).thenReturn(5);

        ProjectService projectService = new ProjectService(
                projectRepository,
                settingsService,
                auditService,
                permissionService,
                workbookDao
        );

        UUID projectId = UUID.randomUUID();
        UUID workbookId = UUID.randomUUID();
        ProjectDto project = new ProjectDto(
                projectId,
                "Analytics",
                null,
                null,
                ownerId,
                "CUSTOM",
                false,
                1,
                Instant.now(),
                Instant.now()
        );
        WorkbookDao.WorkbookRow wb = new WorkbookDao.WorkbookRow(
                workbookId,
                projectId,
                "Analytics",
                "Revenue Q4",
                "Quarterly workbook",
                1,
                ownerId,
                "Owner User",
                "IMPORTED",
                false,
                1024L,
                "revenue.xlsx",
                Instant.now(),
                Instant.now()
        );

        when(projectRepository.findById(projectId)).thenReturn(Optional.of(project));
        when(projectRepository.listActiveProjects()).thenReturn(List.of(project));
        when(workbookDao.listByProject(projectId)).thenReturn(List.of(wb));

        ContentListResponse content = projectService.getContent(projectId, null, "updatedAt", owner);

        assertThat(content.items()).hasSize(1);
        assertThat(content.items().get(0).resourceType()).isEqualTo("WORKBOOK");
        assertThat(content.items().get(0).allowedActions()).contains("CHANGE_PERMISSIONS");
    }
}
