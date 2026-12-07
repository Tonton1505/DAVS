package vn.edu.davs.backend.user;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.dao.IAuthDao;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserCreationDao.InvitationRecord;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dto.CreateUsersRequest;
import vn.edu.davs.backend.dto.CreateUsersResponse;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.AuthMethod;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.AuthRestImpl;
import vn.edu.davs.backend.rest.impl.UserManagementRestImpl;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.OidcMfaService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.impl.AuthServiceImpl;
import vn.edu.davs.backend.service.impl.UserCreationServiceImpl;
import vn.edu.davs.backend.service.impl.UserManagementServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Focused regression suite covering BUG-USR-02 fallback invite activation and link generation.
 */
class UserInviteActivationRegressionTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID USER_ID = UUID.fromString("33333333-3333-3333-3333-333333333333");

    private IUserCreationDao userCreationDao;
    private IUserManagementDao userManagementDao;
    private IAuthDao authDao;
    private NotificationService notificationService;
    private PasswordEncoder passwordEncoder;
    private UserCreationServiceImpl userCreationService;
    private MockMvc mockMvc;
    private DavsUser adminActor;

    @BeforeEach
    void setUp() {
        userCreationDao = mock(IUserCreationDao.class);
        userManagementDao = mock(IUserManagementDao.class);
        authDao = mock(IAuthDao.class);
        notificationService = mock(NotificationService.class);
        AuditService auditService = mock(AuditService.class);
        SettingsService settingsService = mock(SettingsService.class);
        JobQueueService jobQueueService = mock(JobQueueService.class);
        PermissionService permissionService = mock(PermissionService.class);
        OidcMfaService oidcMfaService = mock(OidcMfaService.class);
        doNothing().when(permissionService).requireRole(any(), any());

        passwordEncoder = new BCryptPasswordEncoder();
        adminActor = DavsUser.of(ADMIN_ID, "admin@davs.local", "Quản trị viên", SiteRole.SITE_ADMIN);

        userCreationService = new UserCreationServiceImpl(
                userCreationDao,
                passwordEncoder,
                notificationService,
                auditService,
                settingsService,
                jobQueueService,
                "https://davs-sooty.vercel.app"
        );
        UserManagementServiceImpl userManagementService = new UserManagementServiceImpl(
                userManagementDao,
                userCreationDao,
                notificationService,
                auditService,
                "https://davs-sooty.vercel.app"
        );

        SecurityProperties secProps = new SecurityProperties();
        secProps.setJwtSecret(java.util.Base64.getEncoder().encodeToString(
                "davs-test-jwt-secret-key-at-least-32-bytes".getBytes(StandardCharsets.UTF_8)));
        JwtService jwtService = new JwtService(secProps);

        AuthServiceImpl authService = new AuthServiceImpl(
                authDao,
                passwordEncoder,
                jwtService,
                secProps,
                settingsService,
                auditService,
                userCreationDao
        );

        AuthRestImpl authRest = new AuthRestImpl(authService, oidcMfaService);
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
                return adminActor;
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(authRest, userManagementRest)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(actorResolver)
                .build();
    }

    @Test
    void createUser_whenSmtpFails_marksUninvitedAndReturnsActivationLink() throws Exception {
        when(userCreationDao.existsActiveEmail("viewer.e2e@davs.local")).thenReturn(false);
        when(userCreationDao.reserveLicenses(SiteRole.VIEWER, 1)).thenReturn(true);
        when(userCreationDao.insertInvitedUser(
                eq("viewer.e2e@davs.local"), anyString(), any(), eq(AuthMethod.LOCAL), eq(SiteRole.VIEWER), eq(ADMIN_ID)
        )).thenReturn(USER_ID);
        doThrow(new RuntimeException("SMTP disabled"))
                .when(notificationService)
                .send(eq(EmailTemplate.INVITE), eq("viewer.e2e@davs.local"), anyMap());

        CreateUsersResponse res = userCreationService.createUsers(
                new CreateUsersRequest(AuthMethod.LOCAL, List.of("viewer.e2e@davs.local"), SiteRole.VIEWER),
                adminActor
        );

        assertThat(res.uninvitedCount()).isEqualTo(1);
        CreateUsersResponse.CreatedUserItem item = res.created().get(0);
        assertThat(item.status()).isEqualTo("UNINVITED");
        assertThat(item.activationLink()).startsWith("https://davs-sooty.vercel.app/activate?token=");

        String rawToken = item.activationLink().substring(item.activationLink().indexOf("token=") + 6);
        ArgumentCaptor<String> hashCaptor = ArgumentCaptor.forClass(String.class);
        verify(userCreationDao).insertInvitation(eq(USER_ID), hashCaptor.capture(), any(), eq(ADMIN_ID));
        assertThat(hashCaptor.getValue()).isEqualTo(sha256Hex(rawToken));
    }

    @Test
    @SuppressWarnings("unchecked")
    void createUser_whenSmtpSucceeds_marksPendingAndPassesInviteUrlToMailer() {
        when(userCreationDao.existsActiveEmail("pending@davs.local")).thenReturn(false);
        when(userCreationDao.reserveLicenses(SiteRole.VIEWER, 1)).thenReturn(true);
        when(userCreationDao.insertInvitedUser(
                eq("pending@davs.local"), anyString(), any(), eq(AuthMethod.LOCAL), eq(SiteRole.VIEWER), eq(ADMIN_ID)
        )).thenReturn(USER_ID);

        CreateUsersResponse res = userCreationService.createUsers(
                new CreateUsersRequest(AuthMethod.LOCAL, List.of("pending@davs.local"), SiteRole.VIEWER),
                adminActor
        );

        assertThat(res.uninvitedCount()).isZero();
        assertThat(res.created().get(0).status()).isEqualTo("PENDING");
        assertThat(res.created().get(0).activationLink()).isNull();

        ArgumentCaptor<Map<String, Object>> modelCaptor = ArgumentCaptor.forClass(Map.class);
        verify(notificationService).send(eq(EmailTemplate.INVITE), eq("pending@davs.local"), modelCaptor.capture());
        assertThat(String.valueOf(modelCaptor.getValue().get("inviteUrl")))
                .startsWith("https://davs-sooty.vercel.app/activate?token=");
    }

    @Test
    void activateInvite_validTokenSetsPasswordAndActivatesUser() throws Exception {
        UUID invId = UUID.randomUUID();
        String rawToken = "valid-opaque-token-123";
        String tokenHash = sha256Hex(rawToken);
        when(userCreationDao.findInvitationByTokenHash(tokenHash)).thenReturn(Optional.of(
                new InvitationRecord(
                        invId,
                        USER_ID,
                        "viewer.e2e@davs.local",
                        "UNINVITED",
                        Instant.now().plus(3, ChronoUnit.DAYS),
                        null
                )
        ));
        when(authDao.findActiveUserById(USER_ID)).thenReturn(Optional.of(
                new AuthUserRecord(
                        USER_ID,
                        "viewer.e2e@davs.local",
                        "encoded",
                        "Viewer E2E",
                        SiteRole.VIEWER,
                        "ACTIVE",
                        false,
                        Instant.now()
                )
        ));

        mockMvc.perform(post("/api/v1/auth/activate-invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"token":"%s","password":"NewPassword@123","acceptTerms":true}
                                """.formatted(rawToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("viewer.e2e@davs.local"))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.termsAccepted").value(true));

        ArgumentCaptor<String> encodedCaptor = ArgumentCaptor.forClass(String.class);
        verify(userCreationDao).activateUserFromInvitation(eq(invId), eq(USER_ID), encodedCaptor.capture(), any());
        assertThat(passwordEncoder.matches("NewPassword@123", encodedCaptor.getValue())).isTrue();
    }

    @Test
    void activateInvite_rejectsUnacceptedTermsExpiredOrUsedTokenAndDisabledUser() throws Exception {
        mockMvc.perform(post("/api/v1/auth/activate-invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"token":"any-token","password":"NewPassword@123","acceptTerms":false}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-02"));

        String expiredToken = "expired-token";
        when(userCreationDao.findInvitationByTokenHash(sha256Hex(expiredToken))).thenReturn(Optional.of(
                new InvitationRecord(
                        UUID.randomUUID(),
                        USER_ID,
                        "viewer@davs.local",
                        "UNINVITED",
                        Instant.now().minus(1, ChronoUnit.HOURS),
                        null
                )
        ));
        mockMvc.perform(post("/api/v1/auth/activate-invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"token":"%s","password":"NewPassword@123","acceptTerms":true}
                                """.formatted(expiredToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-05"));

        String usedToken = "used-token";
        when(userCreationDao.findInvitationByTokenHash(sha256Hex(usedToken))).thenReturn(Optional.of(
                new InvitationRecord(
                        UUID.randomUUID(),
                        USER_ID,
                        "viewer@davs.local",
                        "ACTIVE",
                        Instant.now().plus(2, ChronoUnit.DAYS),
                        Instant.now().minus(1, ChronoUnit.DAYS)
                )
        ));
        mockMvc.perform(post("/api/v1/auth/activate-invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"token":"%s","password":"NewPassword@123","acceptTerms":true}
                                """.formatted(usedToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-05"));

        String disabledUserToken = "disabled-user-token";
        when(userCreationDao.findInvitationByTokenHash(sha256Hex(disabledUserToken))).thenReturn(Optional.of(
                new InvitationRecord(
                        UUID.randomUUID(),
                        USER_ID,
                        "viewer@davs.local",
                        "DISABLED",
                        Instant.now().plus(2, ChronoUnit.DAYS),
                        null
                )
        ));
        mockMvc.perform(post("/api/v1/auth/activate-invite")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"token":"%s","password":"NewPassword@123","acceptTerms":true}
                                """.formatted(disabledUserToken)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-04"));
    }

    @Test
    void generateActivationLink_returnsFreshLinkForUninvitedAndRejectsDisabled() throws Exception {
        when(userManagementDao.findUserById(USER_ID)).thenReturn(Optional.of(
                new UserManagementDto(
                        USER_ID, "viewer.e2e@davs.local", "Viewer E2E", SiteRole.VIEWER,
                        "LOCAL", "UNINVITED", List.of("All Users"), null, 0, Instant.now()
                )
        ));

        mockMvc.perform(post("/api/v1/users/" + USER_ID + "/activation-link"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("viewer.e2e@davs.local"))
                .andExpect(jsonPath("$.status").value("UNINVITED"))
                .andExpect(jsonPath("$.activationLink").value(
                        org.hamcrest.Matchers.startsWith("https://davs-sooty.vercel.app/activate?token=")));

        UUID disabledId = UUID.fromString("44444444-4444-4444-4444-444444444444");
        when(userManagementDao.findUserById(disabledId)).thenReturn(Optional.of(
                new UserManagementDto(
                        disabledId, "disabled@davs.local", "Disabled", SiteRole.VIEWER,
                        "LOCAL", "DISABLED", List.of("All Users"), null, 0, Instant.now()
                )
        ));

        mockMvc.perform(post("/api/v1/users/" + disabledId + "/activation-link"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-AUTH-04"));
    }

    private static String sha256Hex(String value) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
        return HexFormat.of().formatHex(hash);
    }
}
