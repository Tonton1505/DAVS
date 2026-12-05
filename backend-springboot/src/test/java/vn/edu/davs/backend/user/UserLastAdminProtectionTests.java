package vn.edu.davs.backend.user;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dao.impl.UserManagementDaoImpl;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.UserManagementRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.impl.UserManagementServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Regression suite for BUG-USR-01 / BUS-USR-05 (last active SITE_ADMIN protection).
 */
class UserLastAdminProtectionTests {

    private static final UUID ADMIN_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID PENDING_ADMIN_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private IUserManagementDao userManagementDao;
    private MockMvc mockMvc;
    private DavsUser adminActor;

    @BeforeEach
    void setUp() {
        userManagementDao = mock(IUserManagementDao.class);
        IUserCreationDao userCreationDao = mock(IUserCreationDao.class);
        NotificationService notificationService = mock(NotificationService.class);
        AuditService auditService = mock(AuditService.class);
        PermissionService permissionService = mock(PermissionService.class);
        doNothing().when(permissionService).requireRole(any(), any());

        adminActor = DavsUser.of(ADMIN_ID, "admin@davs.local", "Quản trị viên", SiteRole.SITE_ADMIN);
        UserManagementServiceImpl userManagementService = new UserManagementServiceImpl(
                userManagementDao,
                userCreationDao,
                notificationService,
                auditService
        );
        UserManagementRestImpl rest = new UserManagementRestImpl(userManagementService, permissionService);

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

        mockMvc = MockMvcBuilders.standaloneSetup(rest)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(actorResolver)
                .build();
    }

    @Test
    void disableAndDeactivate_soleActiveAdmin_returns409ErrUsrLastAdmin() throws Exception {
        when(userManagementDao.findUserById(ADMIN_ID)).thenReturn(Optional.of(activeAdmin(ADMIN_ID)));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(1);

        mockMvc.perform(post("/api/v1/users/" + ADMIN_ID + "/disable")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"))
                .andExpect(jsonPath("$.message", containsString("Quản trị viên")));

        mockMvc.perform(post("/api/v1/users/" + ADMIN_ID + "/deactivate")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"))
                .andExpect(jsonPath("$.message", containsString("Quản trị viên")));

        verify(userManagementDao, never()).updateUserStatus(eq(ADMIN_ID), anyString());
    }

    @Test
    void downgradeAndDelete_soleActiveAdmin_returns409ErrUsrLastAdmin() throws Exception {
        when(userManagementDao.findUserById(ADMIN_ID)).thenReturn(Optional.of(activeAdmin(ADMIN_ID)));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(1);

        mockMvc.perform(patch("/api/v1/users/" + ADMIN_ID + "/role")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"CREATOR\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"))
                .andExpect(jsonPath("$.message", containsString("Quản trị viên")));

        mockMvc.perform(delete("/api/v1/users/" + ADMIN_ID))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-USR-LAST-ADMIN"))
                .andExpect(jsonPath("$.message", containsString("Quản trị viên")));

        verify(userManagementDao, never()).updateUserRole(eq(ADMIN_ID), any());
        verify(userManagementDao, never()).softDeleteUser(ADMIN_ID);
    }

    @Test
    void disableDowngradeDelete_whenTwoActiveAdminsExist_succeeds() throws Exception {
        when(userManagementDao.findUserById(ADMIN_ID)).thenReturn(Optional.of(activeAdmin(ADMIN_ID)));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(2);
        when(userManagementDao.reserveLicense(any(), anyInt())).thenReturn(true);
        when(userManagementDao.countOwnedResources(ADMIN_ID)).thenReturn(0);

        mockMvc.perform(post("/api/v1/users/" + ADMIN_ID + "/disable"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/users/" + ADMIN_ID + "/role")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"CREATOR\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/v1/users/" + ADMIN_ID))
                .andExpect(status().isNoContent());

        verify(userManagementDao).updateUserStatus(ADMIN_ID, "DISABLED");
        verify(userManagementDao).updateUserRole(ADMIN_ID, SiteRole.CREATOR);
        verify(userManagementDao).softDeleteUser(ADMIN_ID);
    }

    @Test
    void deactivate_nonActivePendingAdmin_whenOneActiveAdminExists_succeeds() throws Exception {
        UserManagementDto pendingAdmin = new UserManagementDto(
                PENDING_ADMIN_ID,
                "pending-admin@davs.local",
                "Pending Admin",
                SiteRole.SITE_ADMIN,
                "LOCAL",
                "PENDING",
                List.of("All Users"),
                null,
                0,
                Instant.now()
        );
        when(userManagementDao.findUserById(PENDING_ADMIN_ID)).thenReturn(Optional.of(pendingAdmin));
        when(userManagementDao.countActiveSiteAdmins()).thenReturn(1);

        mockMvc.perform(post("/api/v1/users/" + PENDING_ADMIN_ID + "/deactivate"))
                .andExpect(status().isOk());

        verify(userManagementDao).updateUserStatus(PENDING_ADMIN_ID, "DISABLED");
    }

    @Test
    void countActiveSiteAdmins_usesForUpdateRowLockQuery() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        NamedParameterJdbcTemplate namedJdbcTemplate = mock(NamedParameterJdbcTemplate.class);
        when(jdbcTemplate.queryForList(anyString(), eq(UUID.class))).thenReturn(List.of(ADMIN_ID));

        UserManagementDaoImpl dao = new UserManagementDaoImpl(jdbcTemplate, namedJdbcTemplate);
        int count = dao.countActiveSiteAdmins();

        assertThat(count).isEqualTo(1);
        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).queryForList(sqlCaptor.capture(), eq(UUID.class));
        assertThat(sqlCaptor.getValue().toUpperCase()).contains("FOR UPDATE");
    }

    private static UserManagementDto activeAdmin(UUID id) {
        return new UserManagementDto(
                id,
                "admin@davs.local",
                "Quản trị viên",
                SiteRole.SITE_ADMIN,
                "LOCAL",
                "ACTIVE",
                List.of("All Users"),
                null,
                0,
                Instant.now()
        );
    }
}
