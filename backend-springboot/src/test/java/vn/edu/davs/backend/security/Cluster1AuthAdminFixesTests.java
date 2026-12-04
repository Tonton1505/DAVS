package vn.edu.davs.backend.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.validation.ConstraintViolationException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.JdbcAuthRepository;
import vn.edu.davs.backend.dao.JdbcGroupRepository;
import vn.edu.davs.backend.dao.JdbcIntegrationRepository;
import vn.edu.davs.backend.dao.JdbcRowFilterRepository;
import vn.edu.davs.backend.dao.JdbcUserManagementRepository;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.ResourcePermissionDao;
import vn.edu.davs.backend.dto.ConnectedAppDto;
import vn.edu.davs.backend.dto.ConnectedAppTokenRequest;
import vn.edu.davs.backend.dto.GroupDto;
import vn.edu.davs.backend.dto.IntegrationDto;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.SaveRowFilterRequest;
import vn.edu.davs.backend.dto.UpdateConnectedAppRequest;
import vn.edu.davs.backend.dto.UpdateGroupRequest;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.exception.DavsException;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.ConnectedAppService;
import vn.edu.davs.backend.service.GroupService;
import vn.edu.davs.backend.service.IntegrationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ResourcePermissionService;
import vn.edu.davs.backend.service.SecretCryptoService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Unit tests verifying Cluster 1 bug fixes (BUG-C1-01..BUG-C1-20).
 */
class Cluster1AuthAdminFixesTests {

    @Test
    void rlsUpsertBindsSqlTimestampNotInstant() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcRowFilterRepository repo = new JdbcRowFilterRepository(jdbc, new ObjectMapper());
        UUID dsId = UUID.randomUUID();
        UUID subjId = UUID.randomUUID();
        UUID rowId = UUID.randomUUID();

        when(jdbc.queryForObject(anyString(), eq(UUID.class), any(), eq(dsId), eq("USER"), eq(subjId),
                eq("Region"), anyString(), any(Timestamp.class), any(Timestamp.class), any()))
                .thenReturn(rowId);
        when(jdbc.query(anyString(), any(RowMapper.class), eq(dsId))).thenReturn(List.of());

        repo.upsertRowFilter(new SaveRowFilterRequest(dsId, "USER", subjId, "Region", List.of("North")), UUID.randomUUID());

        verify(jdbc).queryForObject(anyString(), eq(UUID.class), any(), eq(dsId), eq("USER"), eq(subjId),
                eq("Region"), anyString(), any(Timestamp.class), any(Timestamp.class), any());
    }

    @Test
    void connectedAppValidatesProjectNormalizesDomainsAndResolvesAppToken() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        PermissionService perm = mock(PermissionService.class);
        AuditService audit = mock(AuditService.class);
        ConnectedAppService service = new ConnectedAppService(jdbc, perm, audit, new ObjectMapper());
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        UUID appId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        when(jdbc.queryForObject(anyString(), any(RowMapper.class), eq(appId))).thenReturn(new ConnectedAppDto(
                appId, "Portal", "DIRECT_TRUST", "ENABLED", "davs_1", null,
                List.of("Portal.CongTy.vn"), null, null, "ALL", null, null, null, null
        ));
        when(jdbc.queryForObject(contains("FROM projects"), eq(Integer.class), eq(projectId))).thenReturn(1);

        service.updateConnectedApp(appId, new UpdateConnectedAppRequest(
                "ENABLED", List.of("Portal.CongTy.vn"), null, projectId, "PROJECT"
        ), admin);

        verify(jdbc).update(contains("project_id = ?, permission_scope = ?"),
                eq("ENABLED"), eq("[\"portal.congty.vn\"]"), any(), eq(projectId), eq("PROJECT"), eq(appId));

        String rawSecret = "sec_secret";
        String secretHash = Base64.getEncoder().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(rawSecret.getBytes(StandardCharsets.UTF_8)));
        when(jdbc.queryForMap(anyString(), eq("davs_1"))).thenReturn(Map.of(
                "id", appId,
                "trust_type", "DIRECT_TRUST",
                "status", "ENABLED",
                "client_secret_hash", secretHash,
                "allowed_domains", "[\"Portal.CongTy.vn\"]",
                "run_as_user_id", admin.getId()
        ));

        var tokenRes = service.generateToken(new ConnectedAppTokenRequest("davs_1", rawSecret, "portal.congty.vn"));
        assertThat(tokenRes.accessToken()).startsWith("davs_jwt_");
        verify(jdbc).update(contains("INSERT INTO connected_app_tokens"),
                eq(appId), anyString(), eq(admin.getId()), eq("portal.congty.vn"), any(Timestamp.class));

        when(jdbc.query(contains("FROM connected_app_tokens"), any(RowMapper.class), anyString()))
                .thenReturn(List.of(admin));
        assertThat(service.resolveUserFromAppToken(tokenRes.accessToken())).contains(admin);
    }

    @Test
    void integrationCallbackRejectsNullExpectedOauthState() {
        JdbcIntegrationRepository repo = mock(JdbcIntegrationRepository.class);
        SecretCryptoService crypto = mock(SecretCryptoService.class);
        AuditService audit = mock(AuditService.class);
        IntegrationService service = new IntegrationService(repo, crypto, audit);
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        when(repo.findByPlatform("SLACK")).thenReturn(Optional.of(new IntegrationDto(
                "SLACK", "Slack", "desc", "DISCONNECTED", "chat:write", null, false, null, null, null, null)));
        when(repo.findOauthState("SLACK")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.handleCallback("SLACK", "code-123", "any-state", null, null, null, admin))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_INT_01);
    }

    @Test
    void lastActivityFilterFailsClosedOnDeletedRoleMismatchAndPendingUser() throws Exception {
        SettingsService settings = mock(SettingsService.class);
        UserActivityService activity = mock(UserActivityService.class);
        SecurityErrorResponseWriter writer = mock(SecurityErrorResponseWriter.class);
        SecurityProperties props = new SecurityProperties();
        LastActivityFilter filter = new LastActivityFilter(settings, activity, writer, props);
        FilterChain chain = mock(FilterChain.class);

        UUID uid = UUID.randomUUID();
        DavsUser adminPrincipal = DavsUser.of(uid, "u@davs.local", "User", SiteRole.SITE_ADMIN);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(adminPrincipal, null, adminPrincipal.getAuthorities()));

        try {
            // Soft-deleted / missing snapshot -> fail closed with ERR_AUTH_05
            when(activity.findSessionSnapshot(uid)).thenReturn(Optional.empty());
            filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/projects"), new MockHttpServletResponse(), chain);
            verify(writer).writeError(any(), any(), eq(ErrorCode.ERR_AUTH_05));
            verify(chain, never()).doFilter(any(), any());

            // Role demoted since JWT issuance -> reject ERR_AUTH_05
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(adminPrincipal, null, adminPrincipal.getAuthorities()));
            when(activity.findSessionSnapshot(uid)).thenReturn(Optional.of(
                    new UserActivityService.UserSessionSnapshot(Instant.now(), "ACTIVE", SiteRole.VIEWER, false)));
            filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/projects"), new MockHttpServletResponse(), chain);
            verify(writer, org.mockito.Mockito.times(2)).writeError(any(), any(), eq(ErrorCode.ERR_AUTH_05));

            // PENDING user blocked on business endpoint
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(adminPrincipal, null, adminPrincipal.getAuthorities()));
            when(activity.findSessionSnapshot(uid)).thenReturn(Optional.of(
                    new UserActivityService.UserSessionSnapshot(Instant.now(), "PENDING", SiteRole.SITE_ADMIN, false)));
            filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/projects"), new MockHttpServletResponse(), chain);
            verify(writer).writeError(any(), any(), eq(ErrorCode.ERR_AUTH_04));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void viewerCannotEnumerateSubjectsOrQueryOtherUsersEffectivePermissions() {
        ResourcePermissionDao permDao = mock(ResourcePermissionDao.class);
        ProjectDao projectDao = mock(ProjectDao.class);
        PermissionService permService = mock(PermissionService.class);
        AuditService audit = mock(AuditService.class);
        ResourcePermissionService service = new ResourcePermissionService(permDao, projectDao, permService, audit, List.of());

        UUID projectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);

        when(projectDao.findById(projectId)).thenReturn(Optional.of(new ProjectDto(
                projectId, "P", null, null, ownerId, "CUSTOM", false, 1, Instant.now(), Instant.now())));
        when(permService.can(viewer, Capability.VIEW, ResourceRef.project(projectId))).thenReturn(true);
        when(permService.can(viewer, Capability.CHANGE_PERMISSIONS, ResourceRef.project(projectId))).thenReturn(false);

        assertThatThrownBy(() -> service.listSubjects("project", projectId, viewer))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        assertThatThrownBy(() -> service.getEffectivePermissions("project", projectId, otherUserId, viewer))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);
    }

    @Test
    void settingsServiceDoesNotPolluteCacheWhenBatchHasValidationError() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        SettingsService settings = new SettingsService(jdbc, new SecurityProperties());
        when(jdbc.query(anyString(), any(RowMapper.class), eq(SettingKey.PROJECT_MAX_DEPTH.getKey())))
                .thenReturn(List.of("5"));

        assertThatThrownBy(() -> settings.updateSettings(Map.of(
                SettingKey.PROJECT_MAX_DEPTH.getKey(), "8",
                "unknown.setting.key", "123"
        ), UUID.randomUUID())).isInstanceOf(ConstraintViolationException.class);

        assertThat(settings.getInt(SettingKey.PROJECT_MAX_DEPTH)).isEqualTo(5);
        verify(jdbc, never()).update(anyString(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void expiredLockoutResetsFailedCountBeforeIncrementing() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcAuthRepository repo = new JdbcAuthRepository(jdbc);
        Instant now = Instant.now();

        when(jdbc.query(contains("FROM login_attempts"), any(RowMapper.class), eq("user@davs.local"), eq("127.0.0.1")))
                .thenReturn(List.of(new JdbcAuthRepository.LoginAttemptState(5, now.minusSeconds(60))));

        var updated = repo.recordFailure("user@davs.local", "127.0.0.1", 5, 15, now);
        assertThat(updated.failedCount()).isEqualTo(1);
        assertThat(updated.lockedUntil()).isNull();
    }

    @Test
    void groupUpdateClearsMinRoleWhenFlagged() {
        JdbcGroupRepository groupRepo = mock(JdbcGroupRepository.class);
        JdbcUserManagementRepository userRepo = mock(JdbcUserManagementRepository.class);
        AuditService audit = mock(AuditService.class);
        GroupService groupService = new GroupService(groupRepo, userRepo, audit);
        UUID groupId = UUID.randomUUID();
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        GroupDto existing = new GroupDto(groupId, "Sales", "Old", SiteRole.EXPLORER, false, 0, Instant.now(), Instant.now());
        when(groupRepo.findById(groupId)).thenReturn(Optional.of(existing));
        when(groupRepo.existsNameCaseInsensitive("Sales", groupId)).thenReturn(false);
        when(groupRepo.listGroupMembers(groupId)).thenReturn(List.of());

        groupService.updateGroup(groupId, new UpdateGroupRequest("Sales", "", null, true), admin);
        verify(groupRepo).updateGroup(groupId, "Sales", null, null);
    }

    @Test
    void lockedParentProjectDeniesChangePermissionsEvenOnChildProject() {
        PermissionRuleStore ruleStore = (resource, userId, groupIds) -> List.of();
        GroupMembershipProvider groupProvider = userId -> Set.of();
        UUID parentId = UUID.randomUUID();
        UUID childId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        DavsUser owner = DavsUser.of(ownerId, "owner@davs.local", "Owner", SiteRole.CREATOR);

        ResourceMetadataResolver resolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.PROJECT;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID id) {
                if (id.equals(parentId)) {
                    return Optional.of(ResourceMetadata.project(parentId, ownerId, null, PermissionMode.LOCKED));
                }
                if (id.equals(childId)) {
                    return Optional.of(ResourceMetadata.project(childId, ownerId, parentId, PermissionMode.INHERIT));
                }
                return Optional.empty();
            }
        };

        PermissionService permService = new PermissionService(ruleStore, groupProvider, List.of(resolver));
        assertThat(permService.can(owner, Capability.CHANGE_PERMISSIONS, ResourceRef.project(childId))).isFalse();
    }

    @Test
    void rlsFindFiltersForUserNormalizesFieldNameCase() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcRowFilterRepository repo = new JdbcRowFilterRepository(jdbc, new ObjectMapper());
        UUID dsId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();

        doAnswer(inv -> {
            RowCallbackHandler handler = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getString("field_name")).thenReturn("Region", "region");
            when(rs.getString("allowed_values")).thenReturn("[\"North\"]", "[\"South\"]");
            handler.processRow(rs);
            handler.processRow(rs);
            return null;
        }).when(jdbc).query(anyString(), any(RowCallbackHandler.class), eq(dsId), eq(userId), eq(userId));

        Map<String, List<String>> filters = repo.findFiltersForUser(dsId, userId);
        assertThat(filters).containsOnlyKeys("region");
        assertThat(filters.get("region")).containsExactly("North", "South");
    }
}
