package vn.edu.davs.backend.portal;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IRecycleBinDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.impl.ProjectDaoImpl;
import vn.edu.davs.backend.dao.impl.RecycleBinDaoImpl;
import vn.edu.davs.backend.dao.impl.WorkbookDaoImpl;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.rest.impl.RecycleBinRestImpl;
import vn.edu.davs.backend.rest.impl.WorkbookRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.impl.RecycleBinServiceImpl;
import vn.edu.davs.backend.service.impl.WorkbookServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class RecycleBinAndRestoreWorkbookTests {

    @Mock
    private IRecycleBinDao recycleBinDao;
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

    private final UUID projectId = UUID.randomUUID();
    private final UUID workbookId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        RecycleBinServiceImpl recycleBinService = new RecycleBinServiceImpl(recycleBinDao, settingsService, auditService);
        WorkbookServiceImpl workbookService = new WorkbookServiceImpl(
                workbookDao,
                projectDao,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService
        );
        currentActor = admin;

        mockMvc = MockMvcBuilders.standaloneSetup(
                        new RecycleBinRestImpl(recycleBinService),
                        new WorkbookRestImpl(workbookService)
                )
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

        lenient().when(settingsService.getInt(SettingKey.TRASH_RETENTION_DAYS)).thenReturn(30);
    }

    @Test
    void listRecycleBinReturnsContractBItemsWithinRetentionAndScopesByRole() throws Exception {
        Instant recentDelete = Instant.now().minus(2, ChronoUnit.DAYS);
        Instant expiredDelete = Instant.now().minus(45, ChronoUnit.DAYS);
        UUID expiredProjectId = UUID.randomUUID();

        IRecycleBinDao.RecycleBinRow wbRow = new IRecycleBinDao.RecycleBinRow(
                "WORKBOOK", workbookId, "Online Retail", "Default", recentDelete, creator.getId(), "Creator"
        );
        IRecycleBinDao.RecycleBinRow prjRow = new IRecycleBinDao.RecycleBinRow(
                "PROJECT", projectId, "Q4 Analytics", "Default", recentDelete.minusSeconds(60), creator.getId(), "Creator"
        );
        IRecycleBinDao.RecycleBinRow expiredRow = new IRecycleBinDao.RecycleBinRow(
                "PROJECT", expiredProjectId, "Very Old", null, expiredDelete, creator.getId(), "Creator"
        );

        when(recycleBinDao.listDeletedItems(null)).thenReturn(List.of(wbRow, prjRow, expiredRow));

        currentActor = admin;
        mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].resourceType").value("WORKBOOK"))
                .andExpect(jsonPath("$[0].id").value(workbookId.toString()))
                .andExpect(jsonPath("$[0].name").value("Online Retail"))
                .andExpect(jsonPath("$[0].parentProjectName").value("Default"))
                .andExpect(jsonPath("$[0].deletedAt").exists())
                .andExpect(jsonPath("$[0].ownerName").value("Creator"))
                .andExpect(jsonPath("$[1].resourceType").value("PROJECT"))
                .andExpect(jsonPath("$[1].id").value(projectId.toString()));
        verify(recycleBinDao).listDeletedItems(null);

        currentActor = creator;
        when(recycleBinDao.listDeletedItems(creator.getId())).thenReturn(List.of(wbRow));
        mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(workbookId.toString()));
        verify(recycleBinDao).listDeletedItems(creator.getId());

        currentActor = otherExplorer;
        MvcResult explorerBinResult = mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andReturn();
        assertThat(explorerBinResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Bạn không có quyền thực hiện thao tác này.");
        verify(recycleBinDao, never()).listDeletedItems(otherExplorer.getId());

        currentActor = viewer;
        MvcResult viewerBinResult = mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andReturn();
        assertThat(viewerBinResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Bạn không có quyền thực hiện thao tác này.");
        verify(recycleBinDao, never()).listDeletedItems(viewer.getId());
    }

    @Test
    void restoreWorkbookRejectsViewerExplorerAndUnauthorizedCreator() throws Exception {
        IWorkbookDao.WorkbookRow viewerOwnedWb = workbookRow(workbookId, projectId, "Viewer WB", viewer.getId());

        currentActor = viewer;
        MvcResult viewerRestoreResult = mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andReturn();
        assertThat(viewerRestoreResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Bạn không có quyền thực hiện thao tác này.");

        lenient().when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        viewerOwnedWb, Instant.now().minus(1, ChronoUnit.DAYS))));
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        // Even if EXPLORER owns the workbook, UC06 requires at least CREATOR
        IWorkbookDao.WorkbookRow explorerOwnedWb =
                workbookRow(workbookId, projectId, "Explorer WB", otherExplorer.getId());
        lenient().when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        explorerOwnedWb, Instant.now().minus(1, ChronoUnit.DAYS))));
        currentActor = otherExplorer;
        MvcResult explorerRestoreResult = mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"))
                .andReturn();
        assertThat(explorerRestoreResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Bạn không có quyền thực hiện thao tác này.");

        // Non-owner CREATOR without project DELETE capability is still rejected with 403
        DavsUser otherCreator = DavsUser.of(UUID.randomUUID(), "creator2@davs.vn", "Creator 2", SiteRole.CREATOR);
        IWorkbookDao.WorkbookRow creatorOwnedWb = workbookRow(workbookId, projectId, "Sales", creator.getId());
        when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        creatorOwnedWb, Instant.now().minus(1, ChronoUnit.DAYS))));
        when(permissionService.can(otherCreator, Capability.DELETE, ResourceRef.project(projectId))).thenReturn(false);

        currentActor = otherCreator;
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        verify(workbookDao, never()).restoreWorkbook(any());
        verify(auditService, never()).log(any());
    }

    @Test
    void restoreWorkbookSucceedsForOwnerAndAdminAndLogsAuditEvent() throws Exception {
        IWorkbookDao.WorkbookRow row = workbookRow(workbookId, projectId, "Online Retail", creator.getId());
        ProjectDto activeProject = activeProject(projectId, "Default");
        WorkbookDto dto = workbookDto(row);

        when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        row, Instant.now().minus(1, ChronoUnit.DAYS))));
        when(projectDao.findById(projectId)).thenReturn(Optional.of(activeProject));
        when(workbookDao.findActiveByProjectAndName(projectId, "Online Retail")).thenReturn(Optional.empty());
        when(workbookDao.findById(workbookId)).thenReturn(Optional.of(row));
        when(workbookDao.toDto(row)).thenReturn(dto);

        currentActor = creator;
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(workbookId.toString()))
                .andExpect(jsonPath("$.name").value("Online Retail"))
                .andExpect(jsonPath("$.projectName").value("Default"));

        currentActor = admin;
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(workbookId.toString()));

        verify(workbookDao, org.mockito.Mockito.times(2)).restoreWorkbook(workbookId);

        ArgumentCaptor<AuditEvent> auditCaptor = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditService, org.mockito.Mockito.times(2)).log(auditCaptor.capture());
        assertThat(auditCaptor.getAllValues())
                .extracting(AuditEvent::action, AuditEvent::resourceType, AuditEvent::resourceId)
                .containsOnly(org.assertj.core.groups.Tuple.tuple("WORKBOOK_RESTORE", "WORKBOOK", workbookId.toString()));
    }

    @Test
    void restoreWorkbookHandlesNotFoundExpiredRetentionDeletedParentAndDuplicateName() throws Exception {
        currentActor = admin;

        when(workbookDao.findDeletedById(workbookId)).thenReturn(Optional.empty());
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"));

        IWorkbookDao.WorkbookRow row = workbookRow(workbookId, projectId, "Online Retail", creator.getId());
        when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        row, Instant.now().minus(40, ChronoUnit.DAYS))));
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-09"));

        when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(
                        row, Instant.now().minus(1, ChronoUnit.DAYS))));
        when(projectDao.findById(projectId)).thenReturn(Optional.empty());
        MvcResult deletedParentResult = mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"))
                .andReturn();
        assertThat(deletedParentResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Dự án chứa workbook này đã bị xóa");

        when(projectDao.findById(projectId)).thenReturn(Optional.of(activeProject(projectId, "Default")));
        when(workbookDao.findActiveByProjectAndName(projectId, "Online Retail")).thenReturn(Optional.of(row));
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-06"));

        verify(workbookDao, never()).restoreWorkbook(any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void recycleBinAndWorkbookDaoSqlContractsMatchSchema() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);

        RecycleBinDaoImpl recycleBinDaoImpl = new RecycleBinDaoImpl(jdbcTemplate);
        when(jdbcTemplate.query(anyString(), any(RowMapper.class))).thenReturn(List.of());
        recycleBinDaoImpl.listDeletedItems(null);
        ArgumentCaptor<String> adminSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(adminSql.capture(), any(RowMapper.class));
        assertThat(adminSql.getValue())
                .contains("p.deleted_at IS NOT NULL")
                .contains("w.deleted_at IS NOT NULL")
                .contains("UNION ALL");

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(creator.getId()), eq(creator.getId())))
                .thenReturn(List.of());
        recycleBinDaoImpl.listDeletedItems(creator.getId());
        ArgumentCaptor<String> ownerSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(ownerSql.capture(), any(RowMapper.class), eq(creator.getId()), eq(creator.getId()));
        assertThat(ownerSql.getValue())
                .contains("p.owner_id = ?")
                .contains("w.owner_id = ?");

        WorkbookDaoImpl wbDaoImpl = new WorkbookDaoImpl(jdbcTemplate, null);
        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(workbookId))).thenReturn(List.of());
        wbDaoImpl.findDeletedById(workbookId);
        ArgumentCaptor<String> findDeletedSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(findDeletedSql.capture(), any(RowMapper.class), eq(workbookId));
        assertThat(findDeletedSql.getValue()).contains("w.deleted_at IS NOT NULL");

        wbDaoImpl.restoreWorkbook(workbookId);
        ArgumentCaptor<String> restoreSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).update(restoreSql.capture(), eq(workbookId));
        assertThat(restoreSql.getValue())
                .contains("SET deleted_at = NULL")
                .contains("id = ?")
                .contains("deleted_at IS NOT NULL");

        JdbcTemplate activeFindJdbc = mock(JdbcTemplate.class);
        WorkbookDaoImpl activeWbDao = new WorkbookDaoImpl(activeFindJdbc, null);
        when(activeFindJdbc.query(anyString(), any(RowMapper.class), eq(workbookId))).thenReturn(List.of());
        activeWbDao.findById(workbookId);
        ArgumentCaptor<String> findByIdSql = ArgumentCaptor.forClass(String.class);
        verify(activeFindJdbc).query(findByIdSql.capture(), any(RowMapper.class), eq(workbookId));
        assertThat(findByIdSql.getValue())
                .contains("w.deleted_at IS NULL")
                .contains("p.deleted_at IS NULL");

        JdbcTemplate projectJdbc = mock(JdbcTemplate.class);
        ProjectDaoImpl projectDaoImpl = new ProjectDaoImpl(projectJdbc);
        projectDaoImpl.softDeleteProject(projectId);
        ArgumentCaptor<String> softDeleteSqls = ArgumentCaptor.forClass(String.class);
        verify(projectJdbc, org.mockito.Mockito.times(2)).update(softDeleteSqls.capture(), eq(projectId));
        assertThat(softDeleteSqls.getAllValues().get(1))
                .contains("WITH RECURSIVE subtree")
                .contains("UPDATE workbooks")
                .contains("WHERE project_id IN (SELECT id FROM subtree) AND deleted_at IS NULL");

        JdbcTemplate projectRestoreJdbc = mock(JdbcTemplate.class);
        ProjectDaoImpl projectRestoreDaoImpl = new ProjectDaoImpl(projectRestoreJdbc);
        projectRestoreDaoImpl.restoreProject(projectId);
        ArgumentCaptor<String> restoreProjectSqls = ArgumentCaptor.forClass(String.class);
        verify(projectRestoreJdbc, org.mockito.Mockito.times(2))
                .update(restoreProjectSqls.capture(), eq(projectId));
        assertThat(restoreProjectSqls.getAllValues().get(1))
                .contains("WITH RECURSIVE subtree")
                .contains("UPDATE workbooks")
                .contains("WHERE project_id IN (SELECT id FROM subtree) AND deleted_at IS NOT NULL");
    }

    @Test
    void retentionThresholdUsesExactInstantPrecisionNotTruncatedDays() throws Exception {
        Instant expiredByOneHour = Instant.now().minus(30, ChronoUnit.DAYS).minus(1, ChronoUnit.HOURS);
        Instant validWithinOneHour = Instant.now().minus(29, ChronoUnit.DAYS).minus(23, ChronoUnit.HOURS);
        UUID validWbId = UUID.randomUUID();

        IRecycleBinDao.RecycleBinRow expiredRow = new IRecycleBinDao.RecycleBinRow(
                "WORKBOOK", workbookId, "Expired By 1h", "Default", expiredByOneHour, creator.getId(), "Creator"
        );
        IRecycleBinDao.RecycleBinRow validRow = new IRecycleBinDao.RecycleBinRow(
                "WORKBOOK", validWbId, "Still Valid", "Default", validWithinOneHour, creator.getId(), "Creator"
        );
        when(recycleBinDao.listDeletedItems(null)).thenReturn(List.of(validRow, expiredRow));

        currentActor = admin;
        mockMvc.perform(get("/api/v1/recycle-bin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(validWbId.toString()));

        IWorkbookDao.WorkbookRow wb = workbookRow(workbookId, projectId, "Expired By 1h", creator.getId());
        when(workbookDao.findDeletedById(workbookId))
                .thenReturn(Optional.of(new IWorkbookDao.DeletedWorkbookRow(wb, expiredByOneHour)));
        mockMvc.perform(post("/api/v1/workbooks/{id}/restore", workbookId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-09"));
    }

    @Test
    void adminCanPermanentlyDeleteSoftDeletedWorkbook() throws Exception {
        IRecycleBinDao.RecycleBinRow deletedWb = new IRecycleBinDao.RecycleBinRow(
                "WORKBOOK", workbookId, "Deleted WB", "Default", Instant.now().minusSeconds(60), creator.getId(), "Creator"
        );
        when(recycleBinDao.findDeletedItem("WORKBOOK", workbookId)).thenReturn(Optional.of(deletedWb));
        when(recycleBinDao.permanentDelete("WORKBOOK", workbookId)).thenReturn(true);

        currentActor = admin;
        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "WORKBOOK", workbookId))
                .andExpect(status().isNoContent());

        verify(recycleBinDao).permanentDelete("WORKBOOK", workbookId);
        ArgumentCaptor<AuditEvent> auditCaptor = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditService).log(auditCaptor.capture());
        assertThat(auditCaptor.getValue().action()).isEqualTo("RECYCLE_BIN_PERMANENT_DELETE");
        assertThat(auditCaptor.getValue().resourceType()).isEqualTo("WORKBOOK");
        assertThat(auditCaptor.getValue().resourceId()).isEqualTo(workbookId.toString());
    }

    @Test
    void creatorCanPermanentlyDeleteOwnProjectButNotOthersAndViewerForbidden() throws Exception {
        IRecycleBinDao.RecycleBinRow ownProject = new IRecycleBinDao.RecycleBinRow(
                "PROJECT", projectId, "My Project", null, Instant.now().minusSeconds(60), creator.getId(), "Creator"
        );
        UUID otherProjectId = UUID.randomUUID();
        IRecycleBinDao.RecycleBinRow otherProject = new IRecycleBinDao.RecycleBinRow(
                "PROJECT", otherProjectId, "Other Project", null, Instant.now().minusSeconds(60), admin.getId(), "Admin"
        );

        when(recycleBinDao.findDeletedItem("PROJECT", projectId)).thenReturn(Optional.of(ownProject));
        when(recycleBinDao.permanentDelete("PROJECT", projectId)).thenReturn(true);
        when(recycleBinDao.findDeletedItem("PROJECT", otherProjectId)).thenReturn(Optional.of(otherProject));

        currentActor = creator;
        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "project", projectId))
                .andExpect(status().isNoContent());
        verify(recycleBinDao).permanentDelete("PROJECT", projectId);

        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "PROJECT", otherProjectId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
        verify(recycleBinDao, never()).permanentDelete("PROJECT", otherProjectId);

        currentActor = viewer;
        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "PROJECT", projectId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = otherExplorer;
        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "PROJECT", projectId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
    }

    @Test
    void permanentDeleteMissingOrActiveItemReturnsNotFoundERR_PRJ_09() throws Exception {
        when(recycleBinDao.findDeletedItem("WORKBOOK", workbookId)).thenReturn(Optional.empty());

        currentActor = admin;
        mockMvc.perform(delete("/api/v1/recycle-bin/{resourceType}/{id}", "WORKBOOK", workbookId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-09"));

        verify(recycleBinDao, never()).permanentDelete(anyString(), any());
    }

    @Test
    void recycleBinDaoPermanentDeleteDetachesProjectFksAndDeletesSafely() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.update(anyString(), eq(projectId))).thenReturn(1);
        when(jdbc.update(anyString(), eq("PROJECT"), eq(projectId))).thenReturn(0);

        RecycleBinDaoImpl dao = new RecycleBinDaoImpl(jdbc);
        boolean deleted = dao.permanentDelete("PROJECT", projectId);

        assertThat(deleted).isTrue();
        ArgumentCaptor<String> projectSqls = ArgumentCaptor.forClass(String.class);
        verify(jdbc, org.mockito.Mockito.atLeast(4)).update(projectSqls.capture(), eq(projectId));
        assertThat(projectSqls.getAllValues()).contains(
                "UPDATE projects SET parent_id = NULL WHERE parent_id = ?",
                "UPDATE data_sources SET project_id = NULL WHERE project_id = ?",
                "DELETE FROM workbooks WHERE project_id = ?",
                "DELETE FROM projects WHERE id = ? AND deleted_at IS NOT NULL AND is_default = FALSE"
        );
    }

    private IWorkbookDao.WorkbookRow workbookRow(UUID id, UUID prjId, String name, UUID ownerId) {
        Instant now = Instant.now();
        return new IWorkbookDao.WorkbookRow(
                id, prjId, "Default", name, "Desc",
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

    private ProjectDto activeProject(UUID id, String name) {
        Instant now = Instant.now();
        return new ProjectDto(
                id, name, "Default project", null, admin.getId(),
                "CUSTOMIZABLE", true, 1, now, now
        );
    }
}
