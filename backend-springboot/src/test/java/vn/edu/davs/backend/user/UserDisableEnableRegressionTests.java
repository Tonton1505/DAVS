package vn.edu.davs.backend.user;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.dao.IAuthDao;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dto.LoginRequest;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.UserManagementRestImpl;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.security.LastActivityFilter;
import vn.edu.davs.backend.security.SecurityErrorResponseWriter;
import vn.edu.davs.backend.security.UserActivityService;
import vn.edu.davs.backend.security.UserActivityService.UserSessionSnapshot;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.AuthService.AuthSessionResult;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.impl.AuthServiceImpl;
import vn.edu.davs.backend.service.impl.UserManagementServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Focused regression suite covering all BUG-USR-03 requirements without Docker.
 */
class UserDisableEnableRegressionTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID VIEWER_ID = UUID.fromString("0a5507b5-29d8-4986-af29-1ba21c4f30e8");

    private IUserManagementDao userManagementDao;
    private PermissionService permissionService;
    private SettingsService settingsService;
    private AuditService auditService;
    private MockMvc mockMvc;
    private DavsUser currentActor;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        userManagementDao = mock(IUserManagementDao.class);
        IUserCreationDao userCreationDao = mock(IUserCreationDao.class);
        NotificationService notificationService = mock(NotificationService.class);
        auditService = mock(AuditService.class);
        settingsService = mock(SettingsService.class);
        permissionService = mock(PermissionService.class);
        doNothing().when(permissionService).requireRole(any(), any());

        currentActor = DavsUser.of(ADMIN_ID, "admin@davs.local", "Quản trị viên", SiteRole.SITE_ADMIN);
        objectMapper = new ObjectMapper().findAndRegisterModules();

        UserManagementServiceImpl userManagementService = new UserManagementServiceImpl(
                userManagementDao,
                userCreationDao,
                notificationService,
                auditService
        );
        UserManagementRestImpl userManagementRest = new UserManagementRestImpl(
                userManagementService,
                permissionService
        );

        HandlerMethodArgumentResolver actorResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                        && DavsUser.class.isAssignableFrom(parameter.getParameterType());
            }

            @Override
            public Object resolveArgument(
                    MethodParameter parameter,
                    ModelAndViewContainer mavContainer,
                    NativeWebRequest webRequest,
                    WebDataBinderFactory binderFactory
            ) {
                return currentActor;
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(userManagementRest)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(actorResolver)
                .build();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void disableAndEnable_areIdempotentAndRevokeRefreshTokens() throws Exception {
        AtomicReference<String> statusRef = new AtomicReference<>("ACTIVE");
        when(userManagementDao.findUserById(VIEWER_ID)).thenAnswer(inv -> Optional.of(
                new UserManagementDto(
                        VIEWER_ID,
                        "viewer@davs.local",
                        "Viewer User",
                        SiteRole.VIEWER,
                        "LOCAL",
                        statusRef.get(),
                        List.of("All Users"),
                        null,
                        0,
                        Instant.now()
                )
        ));
        doAnswer(inv -> {
            statusRef.set(inv.getArgument(1, String.class));
            return null;
        }).when(userManagementDao).updateUserStatus(eq(VIEWER_ID), anyString());
        when(userManagementDao.reserveLicense(SiteRole.VIEWER, 1)).thenReturn(true);

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"));

        verify(userManagementDao, times(1)).revokeAllRefreshTokens(VIEWER_ID);
        verify(userManagementDao, times(1)).releaseLicense(SiteRole.VIEWER, 1);

        // Idempotent second /disable call
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISABLED"));

        verify(userManagementDao, times(1)).releaseLicense(SiteRole.VIEWER, 1);
        verify(userManagementDao, never()).reserveLicense(SiteRole.VIEWER, 1);

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));

        verify(userManagementDao, times(1)).reserveLicense(SiteRole.VIEWER, 1);

        // Idempotent second /enable call
        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));

        verify(userManagementDao, times(1)).reserveLicense(SiteRole.VIEWER, 1);
    }

    @Test
    void disableAndEnable_nonExistentUserReturns404() throws Exception {
        UUID missingId = UUID.randomUUID();
        when(userManagementDao.findUserById(missingId)).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/v1/users/" + missingId + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-SHR-01"));

        mockMvc.perform(post("/api/v1/users/" + missingId + "/enable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-SHR-01"));
    }

    @Test
    void disableAndEnable_nonAdminReturns403() throws Exception {
        currentActor = DavsUser.of(VIEWER_ID, "viewer@davs.local", "Viewer", SiteRole.VIEWER);
        doThrow(new DavsException(ErrorCode.ERR_PRJ_03))
                .when(permissionService)
                .requireRole(eq(currentActor), eq(SiteRole.SITE_ADMIN));

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
    }

    @Test
    void disabledUser_cannotLoginReturnsErrAuth04_andOldTokenBlockedByLastActivityFilter() throws Exception {
        IAuthDao authDao = mock(IAuthDao.class);
        PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
        String encodedPwd = passwordEncoder.encode("Secret@123");

        SecurityProperties secProps = new SecurityProperties();
        secProps.setJwtSecret(Base64.getEncoder().encodeToString(
                "davs-test-jwt-secret-key-at-least-32-bytes".getBytes(StandardCharsets.UTF_8)));
        secProps.setAccessTokenTtlMinutes(15L);
        JwtService jwtService = new JwtService(secProps);

        AuthServiceImpl authService = new AuthServiceImpl(
                authDao,
                passwordEncoder,
                jwtService,
                secProps,
                settingsService,
                auditService
        );

        when(authDao.findLoginAttempt("viewer@davs.local", "127.0.0.1")).thenReturn(Optional.empty());
        when(authDao.hasValidLicensePool(SiteRole.VIEWER)).thenReturn(true);

        AuthUserRecord disabledUser = new AuthUserRecord(
                VIEWER_ID,
                "viewer@davs.local",
                encodedPwd,
                "Viewer E2E",
                SiteRole.VIEWER,
                "DISABLED",
                false,
                Instant.now()
        );
        when(authDao.findActiveUserByEmail("viewer@davs.local")).thenReturn(Optional.of(disabledUser));

        assertThatThrownBy(() -> authService.login(new LoginRequest("viewer@davs.local", "Secret@123", false), "127.0.0.1"))
                .isInstanceOf(DavsException.class)
                .satisfies(ex -> assertThat(((DavsException) ex).getErrorCode()).isEqualTo(ErrorCode.ERR_AUTH_04));

        // Verify old token is blocked by LastActivityFilter when DB snapshot status is DISABLED
        UserActivityService userActivityService = mock(UserActivityService.class);
        when(settingsService.getSessionTimeout()).thenReturn(Duration.ofMinutes(30));
        when(userActivityService.findSessionSnapshot(VIEWER_ID))
                .thenReturn(Optional.of(new UserSessionSnapshot(Instant.now(), "DISABLED")));

        LastActivityFilter filter = new LastActivityFilter(
                settingsService,
                userActivityService,
                new SecurityErrorResponseWriter(objectMapper)
        );
        DavsUser principal = DavsUser.of(VIEWER_ID, "viewer@davs.local", "Viewer E2E", SiteRole.VIEWER);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities())
        );

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/projects");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(response.getContentAsString()).contains("ERR-AUTH-05");
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        // After re-enable (status ACTIVE), login succeeds
        AuthUserRecord activeUser = new AuthUserRecord(
                VIEWER_ID,
                "viewer@davs.local",
                encodedPwd,
                "Viewer E2E",
                SiteRole.VIEWER,
                "ACTIVE",
                false,
                Instant.now()
        );
        when(authDao.findActiveUserByEmail("viewer@davs.local")).thenReturn(Optional.of(activeUser));

        AuthSessionResult sessionResult = authService.login(
                new LoginRequest("viewer@davs.local", "Secret@123", false),
                "127.0.0.1"
        );
        assertThat(sessionResult.response().accessToken()).isNotBlank();
    }
}
