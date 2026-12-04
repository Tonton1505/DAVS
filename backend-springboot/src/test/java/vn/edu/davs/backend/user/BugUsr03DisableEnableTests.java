package vn.edu.davs.backend.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.davs.backend.config.SecurityConfig;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.controller.UserManagementController;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.JdbcAuthRepository;
import vn.edu.davs.backend.dao.JdbcUserCreationRepository;
import vn.edu.davs.backend.dao.JdbcUserManagementRepository;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dto.LoginRequest;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.exception.DavsException;
import vn.edu.davs.backend.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.security.AuthRateLimitFilter;
import vn.edu.davs.backend.security.DavsAccessDeniedHandler;
import vn.edu.davs.backend.security.DavsAuthenticationEntryPoint;
import vn.edu.davs.backend.security.JwtAuthenticationFilter;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.security.LastActivityFilter;
import vn.edu.davs.backend.security.SecurityErrorResponseWriter;
import vn.edu.davs.backend.security.UserActivityService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.AuthService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.UserManagementService;

/**
 * Reproduces and verifies BUG-USR-03 (/disable & /enable endpoints, session revocation,
 * idempotency, 404/403 authorization, and login lockout clearing).
 */
@WebMvcTest(controllers = UserManagementController.class)
@Import({
        SecurityConfig.class,
        GlobalExceptionHandler.class,
        JwtService.class,
        JwtAuthenticationFilter.class,
        LastActivityFilter.class,
        AuthRateLimitFilter.class,
        DavsAuthenticationEntryPoint.class,
        DavsAccessDeniedHandler.class,
        SecurityErrorResponseWriter.class,
        PermissionService.class,
        UserManagementService.class,
        BugUsr03DisableEnableTests.StubConfig.class
})
class BugUsr03DisableEnableTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID VIEWER_ID = UUID.fromString("0a5507b5-29d8-4986-af29-1ba21c4f30e8");
    private static final String VIEWER_EMAIL = "viewer.e2e@davs.local";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private SecurityProperties securityProperties;

    @Autowired
    private JdbcUserManagementRepository userRepo;

    @Autowired
    private Map<UUID, String> statusByUserId;

    private String adminToken;
    private String viewerOldToken;
    private String viewerPasswordHash;
    private AuthService authService;
    private JdbcAuthRepository authRepository;

    @BeforeEach
    void setUp() {
        statusByUserId.clear();
        statusByUserId.put(ADMIN_ID, "ACTIVE");
        statusByUserId.put(VIEWER_ID, "ACTIVE");

        clearInvocations(userRepo);

        when(userRepo.findUserById(ADMIN_ID)).thenAnswer(inv -> Optional.of(new UserManagementDto(
                ADMIN_ID, "admin@davs.local", "Admin", SiteRole.SITE_ADMIN,
                "LOCAL", statusByUserId.get(ADMIN_ID), List.of(), null, 0, Instant.now()
        )));
        when(userRepo.findUserById(VIEWER_ID)).thenAnswer(inv -> Optional.of(new UserManagementDto(
                VIEWER_ID, VIEWER_EMAIL, "Viewer User", SiteRole.VIEWER,
                "LOCAL", statusByUserId.get(VIEWER_ID), List.of(), null, 0, Instant.now()
        )));
        when(userRepo.reserveLicense(any(), anyInt())).thenReturn(true);
        doAnswer(inv -> {
            statusByUserId.put(inv.getArgument(0), inv.getArgument(1));
            return null;
        }).when(userRepo).updateUserStatus(any(UUID.class), anyString());

        adminToken = jwtService.generateAccessToken(
                DavsUser.of(ADMIN_ID, "admin@davs.local", "Admin", SiteRole.SITE_ADMIN));
        viewerOldToken = jwtService.generateAccessToken(
                DavsUser.of(VIEWER_ID, VIEWER_EMAIL, "Viewer User", SiteRole.VIEWER));

        viewerPasswordHash = passwordEncoder.encode("Viewer@12345");
        authRepository = mock(JdbcAuthRepository.class);
        SettingsService mockSettings = mock(SettingsService.class);
        AuditService mockAudit = mock(AuditService.class);
        when(mockSettings.getInt(SettingKey.LOGIN_MAX_FAILURES)).thenReturn(5);
        when(mockSettings.getInt(SettingKey.LOGIN_LOCK_MINUTES)).thenReturn(15);
        when(authRepository.hasValidLicensePool(SiteRole.VIEWER)).thenReturn(true);
        when(authRepository.findActiveUserByEmail(VIEWER_EMAIL)).thenAnswer(inv -> Optional.of(
                new AuthUserRecord(
                        VIEWER_ID,
                        VIEWER_EMAIL,
                        viewerPasswordHash,
                        "Viewer User",
                        SiteRole.VIEWER,
                        statusByUserId.get(VIEWER_ID),
                        false,
                        Instant.now()
                )
        ));

        authService = new AuthService(
                authRepository, passwordEncoder, jwtService, securityProperties, mockSettings, mockAudit);
    }

    @Test
    void disableRevokesTokensAndBlocksLoginThenEnableRestoresLogin() throws Exception {
        // 1. Admin calls /disable -> 200, status = DISABLED, refresh tokens revoked, license released
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(VIEWER_ID.toString()))
                .andExpect(jsonPath("$.status").value("DISABLED"));

        verify(userRepo).revokeAllRefreshTokens(VIEWER_ID);
        verify(userRepo).releaseLicense(SiteRole.VIEWER, 1);

        // 2. Old JWT of disabled user is rejected by LastActivityFilter
        mockMvc.perform(get("/api/v1/users")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerOldToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-05"));

        // 3. Re-login attempt by disabled user fails with ERR-AUTH-04 (UC03 [4a])
        assertThatThrownBy(() -> authService.login(new LoginRequest(VIEWER_EMAIL, "Viewer@12345", false), "127.0.0.1"))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_AUTH_04);

        // 4. Idempotency: disabling an already-DISABLED user returns 200 without re-releasing license
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"));
        verify(userRepo, times(1)).releaseLicense(SiteRole.VIEWER, 1);

        // 5. Admin calls /enable -> 200, status = ACTIVE, license reserved, login attempts cleared
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));

        verify(userRepo).reserveLicense(SiteRole.VIEWER, 1);
        verify(userRepo).clearLoginAttempts(VIEWER_EMAIL);

        // 6. Idempotency: enabling an already-ACTIVE user returns 200 without re-reserving license
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));
        verify(userRepo, times(1)).reserveLicense(SiteRole.VIEWER, 1);

        // 7. Re-enabled user can log in again
        var loginRes = authService.login(new LoginRequest(VIEWER_EMAIL, "Viewer@12345", false), "127.0.0.1");
        assertThat(loginRes.response().accessToken()).isNotBlank();
    }

    @Test
    void unknownUserReturns404NonAdminReturns403AndUnmappedRouteReturns404() throws Exception {
        UUID missingId = UUID.fromString("99999999-9999-9999-9999-999999999999");
        when(userRepo.findUserById(missingId)).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/v1/users/" + missingId + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-SHR-01"));

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerOldToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
        verify(userRepo, never()).updateUserStatus(VIEWER_ID, "DISABLED");

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/unknown-action")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"));
    }

    @TestConfiguration
    static class StubConfig {

        @Bean
        Map<UUID, String> statusByUserId() {
            return new ConcurrentHashMap<>();
        }

        @Bean
        @Primary
        JdbcUserManagementRepository mockUserManagementRepository() {
            return mock(JdbcUserManagementRepository.class);
        }

        @Bean
        @Primary
        JdbcUserCreationRepository mockUserCreationRepository() {
            return mock(JdbcUserCreationRepository.class);
        }

        @Bean
        @Primary
        NotificationService mockNotificationService() {
            return mock(NotificationService.class);
        }

        @Bean
        @Primary
        AuditService mockAuditService() {
            return mock(AuditService.class);
        }

        @Bean
        @Primary
        SettingsService stubSettingsService(SecurityProperties props) {
            return new SettingsService(new JdbcTemplate(), props) {
                @Override
                public Duration getSessionTimeout() {
                    return Duration.ofMinutes(30);
                }
            };
        }

        @Bean
        @Primary
        UserActivityService stubUserActivityService(Map<UUID, String> statusByUserId) {
            return new UserActivityService(new JdbcTemplate()) {
                @Override
                public Optional<UserSessionSnapshot> findSessionSnapshot(UUID userId) {
                    String status = statusByUserId.get(userId);
                    if (status == null) {
                        return Optional.empty();
                    }
                    SiteRole role = ADMIN_ID.equals(userId) ? SiteRole.SITE_ADMIN : SiteRole.VIEWER;
                    return Optional.of(new UserSessionSnapshot(Instant.now().minusSeconds(10), status, role, false));
                }

                @Override
                public void touchLastActivity(UUID userId, Instant activityTime) {
                }
            };
        }

        @Bean
        @Primary
        PermissionRuleStore stubPermissionRuleStore() {
            return (resource, userId, groupIds) -> List.of();
        }

        @Bean
        @Primary
        GroupMembershipProvider stubGroupMembershipProvider() {
            return userId -> Set.of();
        }
    }
}
