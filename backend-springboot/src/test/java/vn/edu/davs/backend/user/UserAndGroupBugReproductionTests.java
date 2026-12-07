package vn.edu.davs.backend.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dto.CreateUsersRequest;
import vn.edu.davs.backend.dto.CreateUsersResponse;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.AuthMethod;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.UserManagementRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.impl.UserCreationServiceImpl;
import vn.edu.davs.backend.service.impl.UserManagementServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Bug reproduction tests for BUG-USR-03, BUG-USR-01, and BUG-USR-02 on current local code.
 */
class UserAndGroupBugReproductionTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID VIEWER_ID = UUID.fromString("0a5507b5-29d8-4986-af29-1ba21c4f30e8");

    private IUserManagementDao userManagementDao;
    private IUserCreationDao userCreationDao;
    private NotificationService notificationService;
    private UserCreationServiceImpl userCreationService;
    private MockMvc mockMvc;
    private ObjectMapper objectMapper;
    private DavsUser adminActor;

    @BeforeEach
    void setUp() {
        userManagementDao = mock(IUserManagementDao.class);
        userCreationDao = mock(IUserCreationDao.class);
        notificationService = mock(NotificationService.class);
        AuditService auditService = mock(AuditService.class);
        SettingsService settingsService = mock(SettingsService.class);
        JobQueueService jobQueueService = mock(JobQueueService.class);
        PermissionService permissionService = mock(PermissionService.class);
        doNothing().when(permissionService).requireRole(any(), any());

        adminActor = DavsUser.of(ADMIN_ID, "admin@davs.local", "Quản trị viên", SiteRole.SITE_ADMIN);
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
        userCreationService = new UserCreationServiceImpl(
                userCreationDao,
                new BCryptPasswordEncoder(),
                notificationService,
                auditService,
                settingsService,
                jobQueueService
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

        mockMvc = MockMvcBuilders.standaloneSetup(userManagementRest)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(actorResolver)
                .build();
    }

    @Test
    void BUG_USR_03_disableAndEnableEndpointsShouldReturn200AndToggleStatus() throws Exception {
        AtomicReference<String> statusRef = new AtomicReference<>("ACTIVE");
        when(userManagementDao.findUserById(VIEWER_ID)).thenAnswer(inv -> Optional.of(
                new UserManagementDto(
                        VIEWER_ID,
                        "viewer.e2e@davs.local",
                        "Viewer E2E",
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

        mockMvc.perform(post("/api/v1/users/" + VIEWER_ID + "/enable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));
    }

    @Test
    void BUG_USR_01_disableLastActiveAdminEndpointShouldReturnBusUsr05ConflictOrUnprocessable() throws Exception {
        when(userManagementDao.findUserById(ADMIN_ID)).thenReturn(Optional.of(
                new UserManagementDto(
                        ADMIN_ID,
                        "admin@davs.local",
                        "Quản trị viên",
                        SiteRole.SITE_ADMIN,
                        "LOCAL",
                        "ACTIVE",
                        List.of("All Users"),
                        null,
                        0,
                        Instant.now()
                )
        ));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(1);

        MvcResult result = mockMvc.perform(post("/api/v1/users/" + ADMIN_ID + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andReturn();

        int httpStatus = result.getResponse().getStatus();
        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(httpStatus)
                .as("POST /disable trên Admin cuối cùng phải trả 409 hoặc 422 thay vì %s (body: %s)",
                        httpStatus, body)
                .isIn(409, 422);

        JsonNode json = objectMapper.readTree(body);
        assertThat(json.path("message").asText().toLowerCase()).contains("quản trị viên");
    }

    @Test
    void BUG_USR_01_deactivateLastActiveAdminShouldReturnDedicatedBusUsr05ErrorNotGeneric403() throws Exception {
        when(userManagementDao.findUserById(ADMIN_ID)).thenReturn(Optional.of(
                new UserManagementDto(
                        ADMIN_ID,
                        "admin@davs.local",
                        "Quản trị viên",
                        SiteRole.SITE_ADMIN,
                        "LOCAL",
                        "ACTIVE",
                        List.of("All Users"),
                        null,
                        0,
                        Instant.now()
                )
        ));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(1);

        MvcResult result = mockMvc.perform(post("/api/v1/users/" + ADMIN_ID + "/deactivate")
                        .contentType(MediaType.APPLICATION_JSON))
                .andReturn();

        int httpStatus = result.getResponse().getStatus();
        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(httpStatus)
                .as("BUS-USR-05 phải trả lỗi nghiệp vụ 409 hoặc 422, thực tế trả %s với body: %s",
                        httpStatus, body)
                .isIn(409, 422);

        JsonNode json = objectMapper.readTree(body);
        assertThat(json.path("code").asText()).isNotEqualTo("ERR-PRJ-03");
        assertThat(json.path("message").asText().toLowerCase()).contains("quản trị viên");
    }

    @Test
    void BUG_USR_02_createUserWhenSmtpFailsShouldReturnFallbackActivationInfo() throws Exception {
        UUID createdUserId = UUID.randomUUID();
        when(userCreationDao.existsActiveEmail("viewer.e2e@davs.local")).thenReturn(false);
        when(userCreationDao.reserveLicenses(SiteRole.VIEWER, 1)).thenReturn(true);
        when(userCreationDao.insertInvitedUser(
                eq("viewer.e2e@davs.local"),
                anyString(),
                any(),
                eq(AuthMethod.LOCAL),
                eq(SiteRole.VIEWER),
                eq(ADMIN_ID)
        )).thenReturn(createdUserId);
        doThrow(new RuntimeException("Mail server connection failed: localhost:1025"))
                .when(notificationService)
                .send(eq(EmailTemplate.INVITE), eq("viewer.e2e@davs.local"), anyMap());

        CreateUsersResponse response = userCreationService.createUsers(
                new CreateUsersRequest(AuthMethod.LOCAL, List.of("viewer.e2e@davs.local"), SiteRole.VIEWER),
                adminActor
        );

        JsonNode root = objectMapper.valueToTree(response);
        JsonNode createdItem = root.path("created").get(0);
        boolean hasFallbackActivation = hasNonBlankText(createdItem, "activationLink")
                || hasNonBlankText(createdItem, "inviteLink")
                || hasNonBlankText(createdItem, "inviteToken")
                || hasNonBlankText(createdItem, "temporaryPassword");

        assertThat(hasFallbackActivation)
                .as("Khi SMTP lỗi và user thành UNINVITED, response phải có thông tin kích hoạt dự phòng, thực tế: %s",
                        createdItem)
                .isTrue();
    }

    private static boolean hasNonBlankText(JsonNode node, String fieldName) {
        JsonNode child = node.get(fieldName);
        return child != null && !child.isNull() && !child.asText().isBlank();
    }
}
