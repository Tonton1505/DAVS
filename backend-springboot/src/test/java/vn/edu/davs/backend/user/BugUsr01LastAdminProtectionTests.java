package vn.edu.davs.backend.user;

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
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.davs.backend.config.SecurityConfig;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.controller.UserManagementController;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.JdbcUserCreationRepository;
import vn.edu.davs.backend.dao.JdbcUserManagementRepository;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.exception.DavsException;
import vn.edu.davs.backend.exception.GlobalExceptionHandler;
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
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.UserManagementService;

/**
 * Reproduces and verifies BUG-USR-01 / BUS-USR-05: protecting the last active SITE_ADMIN
 * against self-disable, demotion, and deletion with HTTP 409 ERR-USR-LAST-ADMIN and FOR UPDATE locking.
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
        BugUsr01LastAdminProtectionTests.StubConfig.class
})
class BugUsr01LastAdminProtectionTests {

    private static final UUID ADMIN_1_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID ADMIN_2_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private JdbcUserManagementRepository userRepo;

    @Autowired
    private UserManagementService userManagementService;

    @Autowired
    private Map<UUID, String> adminStatuses;

    private DavsUser admin1;
    private String admin1Token;

    @BeforeEach
    void setUp() {
        adminStatuses.clear();
        adminStatuses.put(ADMIN_1_ID, "ACTIVE");

        when(userRepo.findUserById(ADMIN_1_ID)).thenAnswer(inv -> Optional.of(new UserManagementDto(
                ADMIN_1_ID, "admin@davs.local", "Admin 1", SiteRole.SITE_ADMIN,
                "LOCAL", adminStatuses.get(ADMIN_1_ID), List.of(), null, 0, Instant.now()
        )));
        when(userRepo.findUserById(ADMIN_2_ID)).thenAnswer(inv -> {
            String status = adminStatuses.get(ADMIN_2_ID);
            if (status == null) {
                return Optional.empty();
            }
            return Optional.of(new UserManagementDto(
                    ADMIN_2_ID, "admin2@davs.local", "Admin 2", SiteRole.SITE_ADMIN,
                    "LOCAL", status, List.of(), null, 0, Instant.now()
            ));
        });
        when(userRepo.countActiveSiteAdminsForUpdate()).thenAnswer(inv -> (int) adminStatuses.values().stream()
                .filter("ACTIVE"::equals)
                .count());
        doAnswer(inv -> {
            adminStatuses.put(inv.getArgument(0), inv.getArgument(1));
            return null;
        }).when(userRepo).updateUserStatus(any(UUID.class), anyString());

        admin1 = DavsUser.of(ADMIN_1_ID, "admin@davs.local", "Admin 1", SiteRole.SITE_ADMIN);
        admin1Token = jwtService.generateAccessToken(admin1);
    }

    @Test
    void soleAdminCannotDisableDemoteOrDeleteSelfReturns409ErrUsrLastAdmin() throws Exception {
        mockMvc.perform(post("/api/v1/users/" + ADMIN_1_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin1Token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"))
                .andExpect(jsonPath("$.message").value(ErrorCode.ERR_USR_LAST_ADMIN.getMessageTemplate()));

        mockMvc.perform(post("/api/v1/users/" + ADMIN_1_ID + "/deactivate")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin1Token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"));

        assertThatThrownBy(() -> userManagementService.changeRole(ADMIN_1_ID, SiteRole.CREATOR, admin1))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_USR_LAST_ADMIN);

        assertThatThrownBy(() -> userManagementService.deleteUser(ADMIN_1_ID, null, admin1))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_USR_LAST_ADMIN);

        verify(userRepo, never()).updateUserStatus(ADMIN_1_ID, "DISABLED");
    }

    @Test
    void twoActiveAdminsCanDisableOneThenDisablingLastAdminReturns409() throws Exception {
        adminStatuses.put(ADMIN_2_ID, "ACTIVE");

        // Disable second admin -> 200 OK
        mockMvc.perform(post("/api/v1/users/" + ADMIN_2_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"));

        assertThat(adminStatuses.get(ADMIN_2_ID)).isEqualTo("DISABLED");

        // Disabling the sole remaining active admin -> 409 ERR-USR-LAST-ADMIN
        mockMvc.perform(post("/api/v1/users/" + ADMIN_1_ID + "/disable")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin1Token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"));
    }

    @Test
    void repositoryCountActiveSiteAdminsForUpdateUsesRowLockWithoutAggregateCount() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcUserManagementRepository repo =
                new JdbcUserManagementRepository(jdbc, mock(NamedParameterJdbcTemplate.class));

        when(jdbc.queryForList(contains("FOR UPDATE"), eq(UUID.class)))
                .thenReturn(List.of(ADMIN_1_ID, ADMIN_2_ID));

        int lockedCount = repo.countActiveSiteAdminsForUpdate();
        assertThat(lockedCount).isEqualTo(2);
        verify(jdbc).queryForList(contains("ORDER BY id"), eq(UUID.class));
        verify(jdbc, never()).queryForObject(contains("FOR UPDATE"), eq(Integer.class));
    }

    @TestConfiguration
    static class StubConfig {

        @Bean
        Map<UUID, String> adminStatuses() {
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
        UserActivityService stubUserActivityService(Map<UUID, String> adminStatuses) {
            return new UserActivityService(new JdbcTemplate()) {
                @Override
                public Optional<UserSessionSnapshot> findSessionSnapshot(UUID userId) {
                    String status = adminStatuses.get(userId);
                    if (status == null) {
                        return Optional.empty();
                    }
                    return Optional.of(new UserSessionSnapshot(
                            Instant.now().minusSeconds(10), status, SiteRole.SITE_ADMIN, false));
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
