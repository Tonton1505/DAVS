package vn.edu.davs.backend.group;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.davs.backend.config.SecurityConfig;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.controller.GroupController;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.JdbcGroupRepository;
import vn.edu.davs.backend.dao.JdbcUserManagementRepository;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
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
import vn.edu.davs.backend.service.GroupService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Reproduces and verifies BUG-GRP-01: case-insensitive trimmed duplicate group names,
 * blank group names, and unique constraint violations return 409 ERR-GRP-01 with Vietnamese message.
 */
@WebMvcTest(controllers = GroupController.class)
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
        GroupService.class,
        BugGrp01DuplicateGroupNameTests.StubConfig.class
})
class BugGrp01DuplicateGroupNameTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private JdbcGroupRepository groupRepository;

    private String adminToken;

    @BeforeEach
    void setUp() {
        when(groupRepository.existsNameCaseInsensitive(eq("all users"), any())).thenReturn(true);
        when(groupRepository.existsNameCaseInsensitive(eq("ALL USERS"), any())).thenReturn(true);
        adminToken = jwtService.generateAccessToken(
                DavsUser.of(ADMIN_ID, "admin@davs.local", "Admin", SiteRole.SITE_ADMIN));
    }

    @Test
    void duplicateTrimmedAndBlankGroupNamesReturn409ErrGrp01WithVietnameseMessage() throws Exception {
        String expectedMessage = ErrorCode.ERR_GRP_01.getMessageTemplate();

        // Exact case-insensitive duplicate ("all users")
        mockMvc.perform(post("/api/v1/groups")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"all users","description":"dup"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-GRP-01"))
                .andExpect(jsonPath("$.message").value(expectedMessage));

        // Duplicate with leading/trailing spaces ("  ALL USERS  ")
        mockMvc.perform(post("/api/v1/groups")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"  ALL USERS  ","description":"dup"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-GRP-01"))
                .andExpect(jsonPath("$.message").value(expectedMessage));

        // Blank group name ("   ")
        mockMvc.perform(post("/api/v1/groups")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"   "}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-GRP-01"))
                .andExpect(jsonPath("$.message").value(expectedMessage));

        // Concurrent DB unique violation -> mapped to 409 ERR-GRP-01 instead of 500
        when(groupRepository.existsNameCaseInsensitive(eq("Race Group"), any())).thenReturn(false);
        when(groupRepository.insertGroup(eq("Race Group"), any(), any(), eq(ADMIN_ID)))
                .thenThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"));

        mockMvc.perform(post("/api/v1/groups")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Race Group"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-GRP-01"))
                .andExpect(jsonPath("$.message").value(expectedMessage));
    }

    @Test
    void repositoryExistsNameCaseInsensitiveUsesBtrimAndLower() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        JdbcGroupRepository repo = new JdbcGroupRepository(jdbc);
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq("all users"))).thenReturn(1);

        boolean exists = repo.existsNameCaseInsensitive("all users", null);
        assertThat(exists).isTrue();
        verify(jdbc).queryForObject(
                eq("SELECT COUNT(*) FROM groups WHERE lower(btrim(name)) = lower(btrim(?))"),
                eq(Integer.class),
                eq("all users")
        );
    }

    @TestConfiguration
    static class StubConfig {

        @Bean
        @Primary
        JdbcGroupRepository mockGroupRepository() {
            return mock(JdbcGroupRepository.class);
        }

        @Bean
        @Primary
        JdbcUserManagementRepository mockUserManagementRepository() {
            return mock(JdbcUserManagementRepository.class);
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
        UserActivityService stubUserActivityService() {
            return new UserActivityService(new JdbcTemplate()) {
                @Override
                public Optional<UserSessionSnapshot> findSessionSnapshot(UUID userId) {
                    return Optional.of(new UserSessionSnapshot(
                            Instant.now().minusSeconds(10), "ACTIVE", SiteRole.SITE_ADMIN, false));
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
