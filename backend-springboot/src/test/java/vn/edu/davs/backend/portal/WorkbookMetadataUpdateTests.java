package vn.edu.davs.backend.portal;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.impl.WorkbookDaoImpl;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.rest.impl.WorkbookRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.impl.WorkbookServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class WorkbookMetadataUpdateTests {

    @Mock
    private IWorkbookDao workbookDao;
    @Mock
    private IProjectDao projectDao;
    @Mock
    private ProjectService projectService;
    @Mock
    private PermissionService permissionService;
    @Mock
    private StorageService storageService;
    @Mock
    private SettingsService settingsService;
    @Mock
    private AuditService auditService;

    private MockMvc mockMvc;
    private DavsUser currentActor;

    private final DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.vn", "Admin", SiteRole.SITE_ADMIN);
    private final DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.vn", "Creator", SiteRole.CREATOR);
    private final DavsUser otherExplorer = DavsUser.of(UUID.randomUUID(), "other@davs.vn", "Other", SiteRole.EXPLORER);
    private final DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.vn", "Viewer", SiteRole.VIEWER);

    private final UUID defaultProjectId = UUID.randomUUID();
    private final UUID targetProjectId = UUID.randomUUID();
    private final UUID workbookId = UUID.randomUUID();
    private final UUID otherWorkbookId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        WorkbookServiceImpl workbookService = new WorkbookServiceImpl(
                workbookDao,
                projectDao,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService
        );
        currentActor = creator;

        mockMvc = MockMvcBuilders.standaloneSetup(new WorkbookRestImpl(workbookService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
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
                })
                .build();
    }

    @Test
    void renameCaseOnlyAndClearDescriptionSucceedAndLogNullSafeAudit() throws Exception {
        IWorkbookDao.WorkbookRow existing = workbookRow(
                workbookId, defaultProjectId, "Default", "Online Retail", "Initial desc", creator.getId()
        );
        IWorkbookDao.WorkbookRow renamed = workbookRow(
                workbookId, defaultProjectId, "Default", "Sales 2026", "Initial desc", creator.getId()
        );
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing), Optional.of(renamed));
        when(workbookDao.findActiveByProjectAndName(defaultProjectId, "Sales 2026")).thenReturn(Optional.empty());
        when(workbookDao.toDto(renamed)).thenReturn(workbookDto(renamed));

        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Sales 2026\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Sales 2026"))
                .andExpect(jsonPath("$.description").value("Initial desc"))
                .andExpect(jsonPath("$.projectId").value(defaultProjectId.toString()));

        verify(workbookDao).updateWorkbookMetadata(workbookId, "Sales 2026", "Initial desc", defaultProjectId);

        IWorkbookDao.WorkbookRow caseRenamed = workbookRow(
                workbookId, defaultProjectId, "Default", "online retail", null, creator.getId()
        );
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing), Optional.of(caseRenamed));
        when(workbookDao.findActiveByProjectAndName(defaultProjectId, "online retail"))
                .thenReturn(Optional.of(existing));
        when(workbookDao.toDto(caseRenamed)).thenReturn(workbookDto(caseRenamed));

        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"online retail\",\"description\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("online retail"))
                .andExpect(jsonPath("$.description").doesNotExist());

        ArgumentCaptor<AuditEvent> auditCaptor = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditService, org.mockito.Mockito.times(2)).log(auditCaptor.capture());
        AuditEvent secondAudit = auditCaptor.getAllValues().get(1);
        assertThat(secondAudit.action()).isEqualTo("WORKBOOK_UPDATE");
        @SuppressWarnings("unchecked")
        Map<String, Object> afterState = (Map<String, Object>) secondAudit.afterState();
        assertThat(afterState).containsEntry("name", "online retail");
        assertThat(afterState).containsKey("description");
        assertThat(afterState.get("description")).isNull();
    }

    @Test
    void renameRejectsBlankNameOverlongDescriptionAndDuplicateName() throws Exception {
        IWorkbookDao.WorkbookRow existing = workbookRow(
                workbookId, defaultProjectId, "Default", "Online Retail", "Initial desc", creator.getId()
        );
        IWorkbookDao.WorkbookRow other = workbookRow(
                otherWorkbookId, defaultProjectId, "Default", "Existing WB", null, creator.getId()
        );

        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing));

        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"));

        String tooLongDesc = "x".repeat(501);
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"description\":\"" + tooLongDesc + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"));

        when(workbookDao.findActiveByProjectAndName(defaultProjectId, "Existing WB")).thenReturn(Optional.of(other));
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Existing WB\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-06"));

        verify(workbookDao, never()).updateWorkbookMetadata(any(), any(), any(), any());
    }

    @Test
    void moveWorkbookChecksTargetExistencePublishPermissionAndDuplicateInTarget() throws Exception {
        IWorkbookDao.WorkbookRow existing = workbookRow(
                workbookId, defaultProjectId, "Default", "Online Retail", "Desc", creator.getId()
        );
        ProjectDto targetProject = projectDto(targetProjectId, "Finance", creator.getId());
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing));

        when(projectDao.findById(targetProjectId)).thenReturn(Optional.empty());
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":\"" + targetProjectId + "\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"));

        when(projectDao.findById(targetProjectId)).thenReturn(Optional.of(targetProject));
        when(projectService.canPublishToProject(creator, targetProject)).thenReturn(false);
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":\"" + targetProjectId + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        when(projectService.canPublishToProject(creator, targetProject)).thenReturn(true);
        IWorkbookDao.WorkbookRow conflictingTarget = workbookRow(
                otherWorkbookId, targetProjectId, "Finance", "Online Retail", null, admin.getId()
        );
        when(workbookDao.findActiveByProjectAndName(targetProjectId, "Online Retail"))
                .thenReturn(Optional.of(conflictingTarget));
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":\"" + targetProjectId + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-06"));

        IWorkbookDao.WorkbookRow moved = workbookRow(
                workbookId, targetProjectId, "Finance", "Online Retail", "Desc", creator.getId()
        );
        when(workbookDao.findActiveByProjectAndName(targetProjectId, "Online Retail")).thenReturn(Optional.empty());
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing), Optional.of(moved));
        when(workbookDao.toDto(moved)).thenReturn(workbookDto(moved));

        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":\"" + targetProjectId + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectId").value(targetProjectId.toString()))
                .andExpect(jsonPath("$.projectName").value("Finance"));

        verify(workbookDao).updateWorkbookMetadata(workbookId, "Online Retail", "Desc", targetProjectId);
    }

    @Test
    void viewerAndUnauthorizedExplorerReceive403AndMissingWorkbookReturns404() throws Exception {
        currentActor = viewer;
        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Blocked\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = otherExplorer;
        IWorkbookDao.WorkbookRow existing = workbookRow(
                workbookId, defaultProjectId, "Default", "Online Retail", "Desc", creator.getId()
        );
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(existing));
        lenient().when(permissionService.can(otherExplorer, Capability.SAVE, ResourceRef.workbook(workbookId)))
                .thenReturn(false);
        lenient().when(permissionService.can(otherExplorer, Capability.PUBLISH, ResourceRef.project(defaultProjectId)))
                .thenReturn(false);

        mockMvc.perform(patch("/api/v1/workbooks/{id}", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Blocked\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = admin;
        UUID missingId = UUID.randomUUID();
        when(workbookDao.findById(missingId)).thenReturn(Optional.empty());
        mockMvc.perform(patch("/api/v1/workbooks/{id}", missingId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"NotFound\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"));

        verify(workbookDao, never()).updateWorkbookMetadata(any(), any(), any(), any());
        verify(auditService, never()).log(any());
    }

    @Test
    void workbookDaoImplUpdateMetadataSqlContract() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        WorkbookDaoImpl daoImpl = new WorkbookDaoImpl(jdbcTemplate, null);

        daoImpl.updateWorkbookMetadata(workbookId, "New Name", "New Desc", targetProjectId);

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).update(
                sqlCaptor.capture(),
                eq("New Name"),
                eq("New Desc"),
                eq(targetProjectId),
                eq(workbookId)
        );
        assertThat(sqlCaptor.getValue())
                .containsIgnoringCase("UPDATE workbooks")
                .contains("name = ?")
                .contains("description = ?")
                .contains("project_id = ?")
                .contains("deleted_at IS NULL");
    }

    private IWorkbookDao.WorkbookRow workbookRow(
            UUID id,
            UUID projectId,
            String projectName,
            String name,
            String description,
            UUID ownerId
    ) {
        Instant now = Instant.now();
        return new IWorkbookDao.WorkbookRow(
                id, projectId, projectName, name, description,
                1, ownerId, "Creator", "IMPORTED", false,
                2048L, "retail.twb", now, now
        );
    }

    private WorkbookDto workbookDto(IWorkbookDao.WorkbookRow row) {
        return new WorkbookDto(
                row.id(), row.projectId(), row.projectName(), row.name(), row.description(),
                row.currentVersion(), row.ownerId(), row.ownerName(), row.importStatus(),
                row.needsReconnect(), row.sizeBytes(), row.fileName(), List.of(),
                row.createdAt(), row.updatedAt()
        );
    }

    private ProjectDto projectDto(UUID id, String name, UUID ownerId) {
        Instant now = Instant.now();
        return new ProjectDto(
                id, name, "Desc", null, ownerId,
                "CUSTOMIZABLE", false, 1, now, now
        );
    }
}
