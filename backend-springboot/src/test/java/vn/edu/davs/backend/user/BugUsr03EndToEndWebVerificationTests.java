package vn.edu.davs.backend.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.config.SecurityConfig;
import vn.edu.davs.backend.dao.IAuthDao;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.AuthRestImpl;
import vn.edu.davs.backend.rest.impl.UserManagementRestImpl;
import vn.edu.davs.backend.security.AuthRateLimitFilter;
import vn.edu.davs.backend.security.DavsAccessDeniedHandler;
import vn.edu.davs.backend.security.DavsAuthenticationEntryPoint;
import vn.edu.davs.backend.security.JwtAuthenticationFilter;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.security.LastActivityFilter;
import vn.edu.davs.backend.security.SecurityErrorResponseWriter;
import vn.edu.davs.backend.security.UserActivityService;
import vn.edu.davs.backend.security.UserActivityService.UserSessionSnapshot;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.OidcMfaService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.impl.AuthServiceImpl;
import vn.edu.davs.backend.service.impl.UserManagementServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Full Spring Security + Spring MVC end-to-end verification for BUG-USR-03 (TC-UC01-04 / UC03).
 */
@WebMvcTest(controllers = {AuthRestImpl.class, UserManagementRestImpl.class})
@Import({
        SecurityConfig.class,
        JwtService.class,
        JwtAuthenticationFilter.class,
        LastActivityFilter.class,
        AuthRateLimitFilter.class,
        DavsAuthenticationEntryPoint.class,
        DavsAccessDeniedHandler.class,
        SecurityErrorResponseWriter.class,
        GlobalExceptionHandler.class,
        AuthServiceImpl.class,
        UserManagementServiceImpl.class,
        BugUsr03EndToEndWebVerificationTests.InMemoryPersistenceConfig.class
})
@TestPropertySource(properties = {
        "davs.security.mfa.enabled=false",
        "davs.security.rate-limit.auth-max-requests=50",
        "davs.security.rate-limit.auth-window-seconds=60"
})
class BugUsr03EndToEndWebVerificationTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID VIEWER_ID = UUID.fromString("0a5507b5-29d8-4986-af29-1ba21c4f30e8");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private InMemoryStore store;

    @BeforeEach
    void setUp() {
        store.reset();
        store.addUser(new UserState(
                ADMIN_ID,
                "admin@davs.local",
                passwordEncoder.encode("Admin@123456"),
                "Quản trị viên",
                SiteRole.SITE_ADMIN,
                "ACTIVE"
        ));
        store.addUser(new UserState(
                VIEWER_ID,
                "viewer.e2e@davs.local",
                passwordEncoder.encode("Viewer@123456"),
                "Viewer E2E",
                SiteRole.VIEWER,
                "ACTIVE"
        ));
    }

    @Test
    void TC_UC01_04_fullDisableAndEnableLifecycleProof() throws Exception {
        // 1. Admin login -> 200
        String adminToken = loginAndExtractToken(1, "admin@davs.local", "Admin@123456");

        // 2. Viewer login -> 200
        String viewerTokenBefore = loginAndExtractToken(2, "viewer.e2e@davs.local", "Viewer@123456");
        assertThat(store.countActiveRefreshTokens(VIEWER_ID)).isEqualTo(1);

        // 3. Viewer calls /me while ACTIVE -> 200
        MvcResult meActive = mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerTokenBefore))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        logStep(3, "GET", "/api/v1/auth/me (Viewer ACTIVE)", meActive);

        // 4. Non-admin (Viewer) calls POST /disable -> 403 ERR-PRJ-03
        MvcResult nonAdminDisable = mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerTokenBefore))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andReturn();
        logStep(4, "POST", "/api/v1/users/" + VIEWER_ID + "/disable (Viewer token)", nonAdminDisable);

        // 5. Admin calls POST /disable on Viewer -> 200 DISABLED & refresh tokens revoked
        MvcResult adminDisable = mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"))
                .andReturn();
        logStep(5, "POST", "/api/v1/users/" + VIEWER_ID + "/disable (Admin token)", adminDisable);
        assertThat(store.countActiveRefreshTokens(VIEWER_ID)).isZero();

        // 6. Idempotent second POST /disable -> 200 DISABLED
        MvcResult idempotentDisable = mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"))
                .andReturn();
        logStep(6, "POST", "/api/v1/users/" + VIEWER_ID + "/disable (idempotent)", idempotentDisable);

        // 7. Old Viewer JWT rejected by LastActivityFilter -> 401 ERR-AUTH-05
        MvcResult oldTokenRejected = mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerTokenBefore))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-05"))
                .andReturn();
        logStep(7, "GET", "/api/v1/auth/me (old Viewer JWT)", oldTokenRejected);

        // 8. Viewer re-login while DISABLED -> 403 ERR-AUTH-04
        MvcResult disabledLogin = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"viewer.e2e@davs.local\",\"password\":\"Viewer@123456\",\"rememberMe\":false}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-04"))
                .andReturn();
        logStep(8, "POST", "/api/v1/auth/login (Viewer DISABLED)", disabledLogin);

        // 9. Admin calls POST /enable on Viewer -> 200 ACTIVE
        MvcResult adminEnable = mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        logStep(9, "POST", "/api/v1/users/" + VIEWER_ID + "/enable (Admin token)", adminEnable);

        // 10. Idempotent second POST /enable -> 200 ACTIVE
        MvcResult idempotentEnable = mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        logStep(10, "POST", "/api/v1/users/" + VIEWER_ID + "/enable (idempotent)", idempotentEnable);

        // 11. Viewer re-login after enable -> 200 & /me -> 200 ACTIVE
        String viewerTokenAfter = loginAndExtractToken(11, "viewer.e2e@davs.local", "Viewer@123456");
        MvcResult meAfterEnable = mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerTokenAfter))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        logStep(11, "GET", "/api/v1/auth/me (new Viewer JWT)", meAfterEnable);

        // 12. Unknown user ID on /disable -> 404 ERR-SHR-01
        UUID unknownId = UUID.fromString("99999999-9999-9999-9999-999999999999");
        MvcResult notFound = mockMvc.perform(post("/api/v1/users/" + unknownId + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-SHR-01"))
                .andReturn();
        logStep(12, "POST", "/api/v1/users/" + unknownId + "/disable", notFound);
    }

    private String loginAndExtractToken(int step, String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s","rememberMe":false}
                                """.formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        String token = json.path("accessToken").asText();
        assertThat(token).isNotBlank();
        System.out.printf(
                "[STEP %02d] POST /api/v1/auth/login (%s) -> HTTP %d | accessToken=%s... status=%s%n",
                step,
                email,
                res.getResponse().getStatus(),
                token.substring(0, Math.min(20, token.length())),
                json.path("user").path("status").asText()
        );
        return token;
    }

    private void logStep(int step, String method, String path, MvcResult result) throws Exception {
        System.out.printf(
                "[STEP %02d] %s %s -> HTTP %d | %s%n",
                step,
                method,
                path,
                result.getResponse().getStatus(),
                result.getResponse().getContentAsString()
        );
    }

    static class UserState {
        final UUID id;
        final String email;
        final String passwordHash;
        final String fullName;
        final SiteRole siteRole;
        volatile String status;
        volatile Instant lastActivityAt = Instant.now();

        UserState(UUID id, String email, String passwordHash, String fullName, SiteRole siteRole, String status) {
            this.id = id;
            this.email = email;
            this.passwordHash = passwordHash;
            this.fullName = fullName;
            this.siteRole = siteRole;
            this.status = status;
        }

        AuthUserRecord toAuthRecord() {
            return new AuthUserRecord(id, email, passwordHash, fullName, siteRole, status, false, Instant.now());
        }

        UserManagementDto toManagementDto() {
            return new UserManagementDto(
                    id, email, fullName, siteRole, "LOCAL", status, List.of("All Users"), lastActivityAt, 0, Instant.now()
            );
        }
    }

    static class InMemoryStore {
        final Map<UUID, UserState> users = new ConcurrentHashMap<>();
        final Map<String, RefreshTokenEntry> refreshTokens = new ConcurrentHashMap<>();
        final Map<SiteRole, AtomicInteger> usedLicenses = new ConcurrentHashMap<>();
        final Map<SiteRole, Integer> totalLicenses = Map.of(
                SiteRole.SITE_ADMIN, 5,
                SiteRole.CREATOR, 10,
                SiteRole.EXPLORER, 30,
                SiteRole.VIEWER, 200
        );

        void reset() {
            users.clear();
            refreshTokens.clear();
            usedLicenses.clear();
            for (SiteRole role : SiteRole.values()) {
                usedLicenses.put(role, new AtomicInteger(0));
            }
        }

        void addUser(UserState user) {
            users.put(user.id, user);
            if (!"DISABLED".equalsIgnoreCase(user.status)) {
                usedLicenses.get(user.siteRole).incrementAndGet();
            }
        }

        long countActiveRefreshTokens(UUID userId) {
            return refreshTokens.values().stream()
                    .filter(t -> t.userId.equals(userId) && t.revokedAt == null)
                    .count();
        }
    }

    record RefreshTokenEntry(UUID userId, String tokenHash, Instant revokedAt) {
    }

    @TestConfiguration
    static class InMemoryPersistenceConfig {

        @Bean
        InMemoryStore inMemoryStore() {
            return new InMemoryStore();
        }

        @Bean
        @Primary
        IAuthDao inMemoryAuthDao(InMemoryStore store) {
            IAuthDao dao = mock(IAuthDao.class);
            when(dao.findLoginAttempt(anyString(), anyString())).thenReturn(Optional.empty());
            when(dao.hasValidLicensePool(any())).thenReturn(true);
            when(dao.isMfaEnabled(any())).thenReturn(false);
            when(dao.findActiveUserByEmail(anyString())).thenAnswer(inv -> {
                String email = inv.getArgument(0, String.class);
                return store.users.values().stream()
                        .filter(u -> u.email.equalsIgnoreCase(email))
                        .map(UserState::toAuthRecord)
                        .findFirst();
            });
            when(dao.findActiveUserById(any())).thenAnswer(inv -> {
                UUID id = inv.getArgument(0, UUID.class);
                return Optional.ofNullable(store.users.get(id)).map(UserState::toAuthRecord);
            });
            doAnswer(inv -> {
                UUID userId = inv.getArgument(0, UUID.class);
                String hash = inv.getArgument(1, String.class);
                store.refreshTokens.put(hash, new RefreshTokenEntry(userId, hash, null));
                return null;
            }).when(dao).saveRefreshToken(any(), anyString(), anyBoolean(), any(), any());
            return dao;
        }

        @Bean
        @Primary
        IUserManagementDao inMemoryUserManagementDao(InMemoryStore store) {
            IUserManagementDao dao = mock(IUserManagementDao.class);
            when(dao.findUserById(any())).thenAnswer(inv -> {
                UUID id = inv.getArgument(0, UUID.class);
                return Optional.ofNullable(store.users.get(id)).map(UserState::toManagementDto);
            });
            when(dao.countActiveSiteAdmins()).thenAnswer(inv -> (int) store.users.values().stream()
                    .filter(u -> u.siteRole == SiteRole.SITE_ADMIN && "ACTIVE".equalsIgnoreCase(u.status))
                    .count());
            doAnswer(inv -> {
                UUID id = inv.getArgument(0, UUID.class);
                String status = inv.getArgument(1, String.class);
                UserState state = store.users.get(id);
                if (state != null) {
                    state.status = status;
                }
                return null;
            }).when(dao).updateUserStatus(any(), anyString());
            doAnswer(inv -> {
                UUID id = inv.getArgument(0, UUID.class);
                Instant now = Instant.now();
                store.refreshTokens.replaceAll((k, v) -> v.userId.equals(id) && v.revokedAt == null
                        ? new RefreshTokenEntry(v.userId, v.tokenHash, now)
                        : v);
                return null;
            }).when(dao).revokeAllRefreshTokens(any());
            when(dao.reserveLicense(any(), anyInt())).thenAnswer(inv -> {
                SiteRole role = inv.getArgument(0, SiteRole.class);
                int count = inv.getArgument(1, Integer.class);
                AtomicInteger used = store.usedLicenses.get(role);
                int total = store.totalLicenses.getOrDefault(role, 0);
                if (used.get() + count <= total) {
                    used.addAndGet(count);
                    return true;
                }
                return false;
            });
            doAnswer(inv -> {
                SiteRole role = inv.getArgument(0, SiteRole.class);
                int count = inv.getArgument(1, Integer.class);
                store.usedLicenses.get(role).updateAndGet(cur -> Math.max(0, cur - count));
                return null;
            }).when(dao).releaseLicense(any(), anyInt());
            return dao;
        }

        @Bean
        @Primary
        UserActivityService inMemoryUserActivityService(InMemoryStore store) {
            return new UserActivityService(mock(JdbcTemplate.class)) {
                @Override
                public Optional<UserSessionSnapshot> findSessionSnapshot(UUID userId) {
                    return Optional.ofNullable(store.users.get(userId))
                            .map(u -> new UserSessionSnapshot(u.lastActivityAt, u.status));
                }

                @Override
                public void touchLastActivity(UUID userId, Instant activityTime) {
                    UserState state = store.users.get(userId);
                    if (state != null) {
                        state.lastActivityAt = activityTime;
                    }
                }
            };
        }

        @Bean
        @Primary
        PermissionService roleCheckingPermissionService() {
            PermissionService service = mock(PermissionService.class);
            doAnswer(inv -> {
                DavsUser actor = inv.getArgument(0, DavsUser.class);
                SiteRole minRole = inv.getArgument(1, SiteRole.class);
                if (actor == null || !actor.getSiteRole().isAtLeast(minRole)) {
                    throw new DavsException(ErrorCode.ERR_PRJ_03);
                }
                return null;
            }).when(service).requireRole(any(), any());
            return service;
        }

        @Bean
        @Primary
        SettingsService stubSettingsService() {
            SettingsService settings = mock(SettingsService.class);
            when(settings.getSessionTimeout()).thenReturn(Duration.ofMinutes(30));
            when(settings.getInt(SettingKey.LOGIN_MAX_FAILURES)).thenReturn(5);
            when(settings.getInt(SettingKey.LOGIN_LOCK_MINUTES)).thenReturn(15);
            return settings;
        }

        @Bean
        IUserCreationDao mockUserCreationDao() {
            return mock(IUserCreationDao.class);
        }

        @Bean
        NotificationService mockNotificationService() {
            return mock(NotificationService.class);
        }

        @Bean
        AuditService mockAuditService() {
            return mock(AuditService.class);
        }

        @Bean
        OidcMfaService mockOidcMfaService() {
            return mock(OidcMfaService.class);
        }
    }
}
