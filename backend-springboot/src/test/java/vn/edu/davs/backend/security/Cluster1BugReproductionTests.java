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
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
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
import vn.edu.davs.backend.dao.JdbcIntegrationRepository;
import vn.edu.davs.backend.dao.JdbcRowFilterRepository;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.ResourcePermissionDao;
import vn.edu.davs.backend.dto.IntegrationDto;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.SaveRowFilterRequest;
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
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.IntegrationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ResourcePermissionService;
import vn.edu.davs.backend.service.SecretCryptoService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Portable regression/reproduction tests for Cluster 1 bugs (Auth, Admin, Permissions).
 * Compiles against both pre-fix commit {@code ab887db} (fails, reproducing each bug)
 * and post-fix commit {@code 2d44e8b} (passes).
 */
class Cluster1BugReproductionTests {

    @Test
    void bugC1_02_rlsUpsertShouldBindSqlTimestampInsteadOfInstant() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcRowFilterRepository repo = new JdbcRowFilterRepository(jdbc, new ObjectMapper());
        UUID dsId = UUID.randomUUID();
        UUID subjId = UUID.randomUUID();
        UUID rowId = UUID.randomUUID();

        when(jdbc.queryForObject(
                anyString(),
                eq(UUID.class),
                any(),
                eq(dsId),
                eq("USER"),
                eq(subjId),
                eq("Region"),
                anyString(),
                any(),
                any(),
                any()
        )).thenReturn(rowId);
        when(jdbc.query(anyString(), any(RowMapper.class), eq(dsId))).thenReturn(List.of());

        repo.upsertRowFilter(
                new SaveRowFilterRequest(dsId, "USER", subjId, "Region", List.of("North")),
                UUID.randomUUID()
        );

        ArgumentCaptor<Object> createdAtCaptor = ArgumentCaptor.forClass(Object.class);
        ArgumentCaptor<Object> updatedAtCaptor = ArgumentCaptor.forClass(Object.class);
        verify(jdbc).queryForObject(
                anyString(),
                eq(UUID.class),
                any(),
                eq(dsId),
                eq("USER"),
                eq(subjId),
                eq("Region"),
                anyString(),
                createdAtCaptor.capture(),
                updatedAtCaptor.capture(),
                any()
        );
        assertThat(createdAtCaptor.getValue()).isInstanceOf(Timestamp.class);
        assertThat(updatedAtCaptor.getValue()).isInstanceOf(Timestamp.class);
    }

    @Test
    void bugC1_06_oauthCallbackMustRejectForgedStateWhenNoExpectedStateStored() {
        JdbcIntegrationRepository repo = mock(JdbcIntegrationRepository.class);
        SecretCryptoService crypto = mock(SecretCryptoService.class);
        AuditService audit = mock(AuditService.class);
        IntegrationService service = new IntegrationService(repo, crypto, audit);
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        when(repo.findByPlatform("SLACK")).thenReturn(Optional.of(new IntegrationDto(
                "SLACK", "Slack", "desc", "DISCONNECTED", "chat:write", null, false, null, null, null, null
        )));
        when(repo.findOauthState("SLACK")).thenReturn(Optional.empty());
        when(crypto.encrypt(anyString())).thenReturn("encrypted-token");

        assertThatThrownBy(() -> service.handleCallback("SLACK", "forged-code", "forged-state", null, null, null, admin))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_INT_01);
    }

    @Test
    void bugC1_08_lastActivityFilterMustFailClosedForSoftDeletedUser() throws Exception {
        SettingsService settings = mock(SettingsService.class);
        UserActivityService activity = mock(UserActivityService.class);
        SecurityErrorResponseWriter writer = mock(SecurityErrorResponseWriter.class);
        LastActivityFilter filter = new LastActivityFilter(settings, activity, writer);
        FilterChain chain = mock(FilterChain.class);

        UUID uid = UUID.randomUUID();
        DavsUser principal = DavsUser.of(uid, "u@davs.local", "User", SiteRole.SITE_ADMIN);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities())
        );

        try {
            when(activity.findSessionSnapshot(uid)).thenReturn(Optional.empty());

            filter.doFilter(new MockHttpServletRequest("GET", "/api/v1/projects"), new MockHttpServletResponse(), chain);

            verify(writer).writeError(any(), any(), eq(ErrorCode.ERR_AUTH_05));
            verify(chain, never()).doFilter(any(), any());
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void bugC1_11_viewerMustNotEnumerateSubjectsOrQueryOtherUserEffectivePermissions() {
        ResourcePermissionDao permDao = mock(ResourcePermissionDao.class);
        ProjectDao projectDao = mock(ProjectDao.class);
        PermissionService permService = mock(PermissionService.class);
        AuditService audit = mock(AuditService.class);
        ResourcePermissionService service =
                new ResourcePermissionService(permDao, projectDao, permService, audit, List.of());

        UUID projectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);

        when(projectDao.findById(projectId)).thenReturn(Optional.of(new ProjectDto(
                projectId, "P", null, null, ownerId, "CUSTOM", false, 1, Instant.now(), Instant.now()
        )));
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
    void bugC1_12_invalidBatchSettingMustNotPolluteInMemoryCache() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        SettingsService settings = new SettingsService(jdbc, new SecurityProperties());
        when(jdbc.query(anyString(), any(RowMapper.class), eq(SettingKey.PROJECT_MAX_DEPTH.getKey())))
                .thenReturn(List.of("5"));

        Map<String, String> payload = new LinkedHashMap<>();
        payload.put(SettingKey.PROJECT_MAX_DEPTH.getKey(), "8");
        payload.put("unknown.setting.key", "123");

        assertThatThrownBy(() -> settings.updateSettings(payload, UUID.randomUUID()))
                .isInstanceOf(ConstraintViolationException.class);

        assertThat(settings.getInt(SettingKey.PROJECT_MAX_DEPTH)).isEqualTo(5);
        verify(jdbc, never()).update(anyString(), Mockito.<Object[]>any());
    }

    @Test
    void bugC1_13_expiredLockoutMustResetFailedCountInsteadOfRelockingImmediately() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcAuthRepository repo = new JdbcAuthRepository(jdbc);
        Instant now = Instant.now();

        when(jdbc.query(contains("FROM login_attempts"), any(RowMapper.class), eq("user@davs.local"), eq("127.0.0.1")))
                .thenReturn(List.of(new JdbcAuthRepository.LoginAttemptState(5, now.minusSeconds(60))));

        JdbcAuthRepository.LoginAttemptState updated = repo.recordFailure("user@davs.local", "127.0.0.1", 5, 15, now);
        assertThat(updated.failedCount()).isEqualTo(1);
        assertThat(updated.lockedUntil()).isNull();
    }

    @Test
    void bugC1_15_rlsRowFiltersMustNormalizeFieldNameCase() throws Exception {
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

    @Test
    void bugC1_20_lockedParentProjectMustDenyChangePermissionsOnChildProject() {
        PermissionRuleStore ruleStore = (resource, userId, groupIds) -> List.of(
                PermissionRule.of(
                        SubjectType.USER,
                        userId,
                        resource,
                        Capability.CHANGE_PERMISSIONS,
                        Effect.ALLOW
                )
        );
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
}
