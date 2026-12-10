package vn.edu.davs.backend.security;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.server.ResponseStatusException;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IRecycleBinDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.DashboardRestImpl;
import vn.edu.davs.backend.rest.impl.PortalRestImpl;
import vn.edu.davs.backend.rest.impl.RecycleBinRestImpl;
import vn.edu.davs.backend.rest.impl.WorkbookRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DashboardActionService;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.RecycleBinService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.service.impl.DashboardServiceImpl;
import vn.edu.davs.backend.service.impl.PortalServiceImpl;
import vn.edu.davs.backend.service.impl.RecycleBinServiceImpl;
import vn.edu.davs.backend.service.impl.WorkbookServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Stage 3 (5.3.3) error-code & security audit verifying friendly Vietnamese 400/403/404/409/415
 * responses with zero HTTP 500 leaks across all Portal, Recycle Bin, Workbook, and Dashboard APIs.
 */
class Stage3SecurityAndErrorAuditTests {

    private DavsUser currentActor;
    private IPortalDao portalDao;
    private IWorkbookDao workbookDao;
    private IProjectDao projectDao;
    private IDashboardDao dashboardDao;
    private PermissionService permissionService;
    private DashboardService dashboardService;
    private MockMvc mockMvc;

    private final DavsUser viewer =
            DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Demo Viewer", SiteRole.VIEWER);
    private final DavsUser creator =
            DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Demo Creator", SiteRole.CREATOR);

    @BeforeEach
    void setUp() {
        currentActor = viewer;
        portalDao = mock(IPortalDao.class);
        workbookDao = mock(IWorkbookDao.class);
        projectDao = mock(IProjectDao.class);
        dashboardDao = mock(IDashboardDao.class);
        permissionService = mock(PermissionService.class);
        AuditService auditService = mock(AuditService.class);
        StorageService storageService = mock(StorageService.class);
        SettingsService settingsService = mock(SettingsService.class);
        ProjectService projectService = mock(ProjectService.class);
        IRecycleBinDao recycleBinDao = mock(IRecycleBinDao.class);
        DashboardActionService actionService = mock(DashboardActionService.class);

        PortalService portalService = new PortalServiceImpl(portalDao, permissionService);
        RecycleBinService recycleBinService = new RecycleBinServiceImpl(recycleBinDao, settingsService);
        WorkbookService workbookService = new WorkbookServiceImpl(
                workbookDao,
                projectDao,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService,
                portalService
        );
        dashboardService = new DashboardServiceImpl(
                null,
                dashboardDao,
                workbookDao,
                permissionService,
                auditService,
                new com.fasterxml.jackson.databind.ObjectMapper(),
                null,
                storageService,
                portalService
        );

        HandlerMethodArgumentResolver actorResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return DavsUser.class.isAssignableFrom(parameter.getParameterType());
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

        mockMvc = MockMvcBuilders.standaloneSetup(
                        new PortalRestImpl(portalService),
                        new RecycleBinRestImpl(recycleBinService),
                        new WorkbookRestImpl(workbookService),
                        new DashboardRestImpl(dashboardService, actionService)
                )
                .setCustomArgumentResolvers(actorResolver)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void invalidUuidAndQueryParamTypesReturnVietnamese400Never500() throws Exception {
        for (String url : List.of(
                "/api/v1/workbooks/not-a-uuid/dataset",
                "/api/v1/dashboards/not-a-uuid/view",
                "/api/v1/recents?limit=abc"
        )) {
            MvcResult res = mockMvc.perform(get(url))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").isNotEmpty())
                    .andExpect(jsonPath("$.message").isNotEmpty())
                    .andExpect(jsonPath("$.traceId").isNotEmpty())
                    .andReturn();
            String body = res.getResponse().getContentAsString(StandardCharsets.UTF_8);
            assertThat(body)
                    .contains("không đúng định dạng")
                    .doesNotContain("java.util.UUID")
                    .doesNotContain("NumberFormatException");
        }

        mockMvc.perform(patch("/api/v1/workbooks/bad-uuid")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Updated\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("không đúng định dạng")));

        mockMvc.perform(post("/api/v1/workbooks/bad-uuid/restore"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("không đúng định dạng")));
    }

    @Test
    void malformedJsonAndUnsupportedMediaTypeReturnFriendlyVietnamese400And415() throws Exception {
        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{broken-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(
                        "Dữ liệu gửi lên không đúng định dạng JSON hoặc chứa giá trị không hợp lệ."));

        mockMvc.perform(patch("/api/v1/workbooks/" + UUID.randomUUID())
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("plain-text"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-415"))
                .andExpect(jsonPath("$.message").value(
                        "Định dạng nội dung (Content-Type) không được hỗ trợ."));
    }

    @Test
    void viewerForbiddenActionsReturn403VietnameseWithErrPrj03() throws Exception {
        currentActor = viewer;
        UUID id = UUID.randomUUID();

        mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andExpect(jsonPath("$.message").value(ErrorCode.ERR_PRJ_03.getMessageTemplate()));

        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", id))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        mockMvc.perform(patch("/api/v1/workbooks/{id}", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Blocked\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        when(dashboardDao.findById(id)).thenReturn(Optional.empty());
        when(dashboardDao.findByWorkbookId(id)).thenReturn(List.of());
        when(workbookDao.findById(id)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/dashboards/{id}/view", id))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
    }

    @Test
    void missingResourcesAndConflictsReturnVietnamese404And409() throws Exception {
        currentActor = creator;
        UUID missingId = UUID.randomUUID();

        when(portalDao.existsFavorite(any(), any(), any())).thenReturn(false);
        when(portalDao.resourceExists(any(), any())).thenReturn(false);

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resourceType\":\"WORKBOOK\",\"resourceId\":\"" + missingId + "\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"))
                .andExpect(jsonPath("$.message").value("Không tìm thấy tài nguyên yêu cầu."));

        when(workbookDao.findDeletedById(missingId)).thenReturn(Optional.empty());
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", missingId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Không tìm thấy workbook đã xóa trong thùng rác."));

        when(workbookDao.findById(missingId)).thenReturn(Optional.empty());
        mockMvc.perform(patch("/api/v1/workbooks/{id}", missingId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"New Name\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Không tìm thấy workbook."));

        // DataIntegrityViolationException -> 409 Vietnamese (no raw SQL/constraint leak)
        GlobalExceptionHandler handler = new GlobalExceptionHandler();
        var req = new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/v1/favorites/toggle");
        var conflictResp = handler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("duplicate key violates ux_secret_idx"), req);
        assertThat(conflictResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(conflictResp.getBody()).isNotNull();
        assertThat(conflictResp.getBody().message()).doesNotContain("ux_secret_idx");

        // ResponseStatusException with null reason -> friendly Vietnamese default
        var rseResp = handler.handleResponseStatusException(
                new ResponseStatusException(HttpStatus.NOT_FOUND), req);
        assertThat(rseResp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(rseResp.getBody()).isNotNull();
        assertThat(rseResp.getBody().message()).isEqualTo("Không tìm thấy tài nguyên yêu cầu.");

        // Null QueryRequest -> 400 ERR_PRJ_02 (never NPE / 500)
        assertThatThrownBy(() -> dashboardService.executeQuery(null, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_02);
    }
}
