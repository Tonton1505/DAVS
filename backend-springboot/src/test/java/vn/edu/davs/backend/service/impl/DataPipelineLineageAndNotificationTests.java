package vn.edu.davs.backend.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IAiTrainingJobDao;
import vn.edu.davs.backend.dao.IAiTrainingJobDao.AiTrainingJobRow;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IDataPipelineDao;
import vn.edu.davs.backend.dao.IDataPipelineDao.DataPipelineRow;
import vn.edu.davs.backend.dao.IDataPipelineDao.PipelineRunRow;
import vn.edu.davs.backend.dao.IKpiAlertDao;
import vn.edu.davs.backend.dao.IKpiAlertDao.KpiAlertRow;
import vn.edu.davs.backend.dao.IUserNotificationDao;
import vn.edu.davs.backend.dao.IUserNotificationDao.UserNotificationRow;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.dto.LineageGraphDto;
import vn.edu.davs.backend.dto.PipelineRunRequest;
import vn.edu.davs.backend.dto.PipelineRunResponseDto;
import vn.edu.davs.backend.dto.PipelineStepConfigDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.UserNotificationDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto.ColumnSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.SqlExecutionService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;

class DataPipelineLineageAndNotificationTests {

    @Test
    void runPipelineCleansNullsDuplicatesOutliersNormalizesAndPersistsCleanWorkbook() {
        IDataPipelineDao pipelineDao = mock(IDataPipelineDao.class);
        WorkbookService workbookService = mock(WorkbookService.class);
        SqlExecutionService sqlExecutionService = mock(SqlExecutionService.class);
        UserNotificationService notifService = mock(UserNotificationService.class);

        DataPipelineServiceImpl service = new DataPipelineServiceImpl(
                pipelineDao, workbookService, sqlExecutionService, notifService
        );
        DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        UUID pipeId = UUID.randomUUID();
        UUID rawWbId = UUID.randomUUID();
        UUID cleanWbId = UUID.randomUUID();

        when(pipelineDao.findById(pipeId)).thenReturn(Optional.of(new DataPipelineRow(
                pipeId, "Pipeline Q4", "Clean sales", "WORKBOOK", rawWbId, null,
                "[]", null, creator.getId(), Instant.now(), Instant.now()
        )));

        Map<String, Object> nullRow = new LinkedHashMap<>();
        nullRow.put("vung", "Mien Dong");
        nullRow.put("doanh_thu", null);

        List<Map<String, Object>> rawRows = List.of(
                Map.of("vung", "  Mien Bac  ", "doanh_thu", 100.0),
                Map.of("vung", "  Mien Bac  ", "doanh_thu", 100.0), // duplicate
                Map.of("vung", "Mien Nam", "doanh_thu", 110.0),
                Map.of("vung", "Mien Trung", "doanh_thu", 105.0),
                Map.of("vung", "Mien Tay", "doanh_thu", 102.0),
                nullRow, // null value -> filled with mean
                Map.of("vung", "Ngoai Lai", "doanh_thu", 99999.0) // IQR outlier -> removed
        );
        when(workbookService.getFullWorkbookDataset(rawWbId, creator)).thenReturn(
                new WorkbookDatasetDto(
                        rawWbId,
                        "Raw Sales",
                        "raw.csv",
                        rawRows.size(),
                        rawRows.size(),
                        List.of(
                                new ColumnSchemaDto("vung", "STRING", "DIMENSION"),
                                new ColumnSchemaDto("doanh_thu", "NUMBER", "MEASURE")
                        ),
                        rawRows
                )
        );
        when(sqlExecutionService.saveAsDataset(any(SqlSaveAsDatasetRequest.class), eq(creator)))
                .thenReturn(new WorkbookDto(
                        cleanWbId, UUID.randomUUID(), "Default", "Raw Sales (Clean)", "desc",
                        1, creator.getId(), "Creator", "IMPORTED", false, 1024L, "clean.csv",
                        List.of(), Instant.now(), Instant.now()
                ));
        when(pipelineDao.insertRun(
                eq(pipeId), eq("SUCCESS"), anyInt(), anyInt(), anyString(), any(), eq(creator.getId()), any(), any()
        )).thenAnswer(inv -> new PipelineRunRow(
                UUID.randomUUID(), pipeId, "SUCCESS",
                inv.getArgument(2), inv.getArgument(3), inv.getArgument(4),
                null, creator.getId(), inv.getArgument(7), inv.getArgument(8)
        ));

        List<PipelineStepConfigDto> steps = List.of(
                new PipelineStepConfigDto("1", "HANDLE_NULLS", "Null", "", true, Map.of("nullStrategy", "FILL_MEAN")),
                new PipelineStepConfigDto("2", "REMOVE_DUPLICATES", "Dup", "", true, Map.of()),
                new PipelineStepConfigDto("3", "FILTER_OUTLIERS_IQR", "IQR", "", true, Map.of("iqrMultiplier", 1.5)),
                new PipelineStepConfigDto("4", "NORMALIZE_DATA", "Norm", "", true, Map.of("trimWhitespace", true))
        );

        PipelineRunResponseDto res = service.runPipeline(
                pipeId,
                new PipelineRunRequest("WORKBOOK", rawWbId, null, "Raw Sales (Clean)", steps),
                creator
        );

        assertThat(res.status()).isEqualTo("SUCCESS");
        assertThat(res.rawRowCount()).isEqualTo(7);
        assertThat(res.cleanRowCount()).isLessThan(7);
        assertThat(res.cleanWorkbookId()).isEqualTo(cleanWbId);
        assertThat(res.stepMetrics()).hasSize(6); // RAW + 4 steps + CLEAN
        verify(pipelineDao).updateCleanWorkbook(pipeId, cleanWbId);
        verify(notifService).notifyUser(eq(creator.getId()), eq("PIPELINE"), anyString(), anyString(), eq("/pipeline"));
    }

    @Test
    void lineageServiceResolvesFullPipelineAiJobAndDashboardChain() {
        IDataPipelineDao pipelineDao = mock(IDataPipelineDao.class);
        IAiTrainingJobDao aiJobDao = mock(IAiTrainingJobDao.class);
        IWorkbookDao workbookDao = mock(IWorkbookDao.class);
        IDashboardDao dashboardDao = mock(IDashboardDao.class);

        LineageServiceImpl service = new LineageServiceImpl(pipelineDao, aiJobDao, workbookDao, dashboardDao);
        DavsUser actor = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        UUID rawWbId = UUID.randomUUID();
        UUID cleanWbId = UUID.randomUUID();
        UUID pipeId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        UUID dashId = UUID.randomUUID();

        when(workbookDao.findById(rawWbId)).thenReturn(Optional.of(new IWorkbookDao.WorkbookRow(
                rawWbId, UUID.randomUUID(), "Default", "Raw CSV", "", 1, actor.getId(), "Admin",
                "IMPORTED", false, 100L, "raw.csv", Instant.now(), Instant.now()
        )));
        when(workbookDao.findById(cleanWbId)).thenReturn(Optional.of(new IWorkbookDao.WorkbookRow(
                cleanWbId, UUID.randomUUID(), "Default", "Clean CSV", "", 1, actor.getId(), "Admin",
                "IMPORTED", false, 90L, "clean.csv", Instant.now(), Instant.now()
        )));
        when(pipelineDao.findBySourceOrCleanWorkbook(cleanWbId)).thenReturn(List.of(new DataPipelineRow(
                pipeId, "Pipe Q4", "", "WORKBOOK", rawWbId, null, "[]", cleanWbId,
                actor.getId(), Instant.now(), Instant.now()
        )));
        when(aiJobDao.findByDatasetOrOutputWorkbook(cleanWbId)).thenReturn(List.of(new AiTrainingJobRow(
                jobId, "Forecast Model", pipeId, cleanWbId, "LINEAR_REGRESSION", "sales",
                "[]", "{}", "{}", "COMPLETED", "{}", "[]", "[]", "[]", null,
                actor.getId(), Instant.now(), Instant.now()
        )));
        when(dashboardDao.findByWorkbookId(cleanWbId)).thenReturn(List.of(new DashboardDto(
                dashId, cleanWbId, "Exec Dashboard", "", "{}", actor.getId(), Instant.now(), Instant.now()
        )));

        LineageGraphDto graph = service.getLineage("WORKBOOK", cleanWbId, actor);

        assertThat(graph.nodes()).extracting(LineageGraphDto.LineageNodeDto::type)
                .contains("WORKBOOK", "PIPELINE", "AI_JOB", "DASHBOARD");
        assertThat(graph.edges()).hasSizeGreaterThanOrEqualTo(4);
    }

    @Test
    void userNotificationAndKpiAlertServicesManageReadStateAndThresholdValidation() {
        IUserNotificationDao notifDao = mock(IUserNotificationDao.class);
        IKpiAlertDao alertDao = mock(IKpiAlertDao.class);

        UserNotificationServiceImpl notifService = new UserNotificationServiceImpl(notifDao);
        KpiAlertServiceImpl alertService = new KpiAlertServiceImpl(
                alertDao,
                notifService,
                mock(vn.edu.davs.backend.service.DashboardService.class),
                mock(vn.edu.davs.backend.service.WorkbookService.class)
        );
        DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        UUID notifId = UUID.randomUUID();
        UUID dashId = UUID.randomUUID();

        when(notifDao.listByUser(creator.getId(), 30)).thenReturn(List.of(new UserNotificationRow(
                notifId, creator.getId(), "PIPELINE", "Done", "Cleaned 100 rows", "/pipeline", false, Instant.now()
        )));
        when(notifDao.countUnreadByUser(creator.getId())).thenReturn(1L);
        when(notifDao.markAllAsRead(creator.getId())).thenReturn(1);

        List<UserNotificationDto> list = notifService.listNotifications(creator, 30);
        assertThat(list).hasSize(1);
        assertThat(list.get(0).unread()).isTrue();
        assertThat(notifService.getUnreadCount(creator)).isEqualTo(1L);
        notifService.markAsRead(notifId, creator);
        verify(notifDao).markAsRead(notifId, creator.getId());
        assertThat(notifService.markAllAsRead(creator)).isEqualTo(1);

        when(alertDao.insert(eq(dashId), any(), eq("doanh_thu"), eq("GT"), eq(1000.0), eq(creator.getId())))
                .thenReturn(new KpiAlertRow(
                        UUID.randomUUID(), dashId, null, "doanh_thu", "GT", 1000.0,
                        true, null, creator.getId(), Instant.now()
                ));
        KpiAlertDto createdAlert = alertService.createAlert(
                new CreateKpiAlertRequest(dashId, null, "doanh_thu", "gt", 1000.0),
                creator
        );
        assertThat(createdAlert.operator()).isEqualTo("GT");

        assertThatThrownBy(() -> alertService.createAlert(
                new CreateKpiAlertRequest(dashId, null, "doanh_thu", "INVALID_OP", 50.0),
                creator
        )).isInstanceOf(DavsException.class);
    }

    @Test
    void lineageServiceBlocksCrossUserIdorAndFiltersPrivateNodesOnSharedWorkbook() {
        IDataPipelineDao pipelineDao = mock(IDataPipelineDao.class);
        IAiTrainingJobDao aiJobDao = mock(IAiTrainingJobDao.class);
        IWorkbookDao workbookDao = mock(IWorkbookDao.class);
        IDashboardDao dashboardDao = mock(IDashboardDao.class);
        vn.edu.davs.backend.service.PermissionService permissionService =
                mock(vn.edu.davs.backend.service.PermissionService.class);

        LineageServiceImpl service = new LineageServiceImpl(
                pipelineDao, aiJobDao, workbookDao, dashboardDao, permissionService
        );

        UUID adminId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        DavsUser creator = DavsUser.of(creatorId, "creator@davs.local", "Creator", SiteRole.CREATOR);
        UUID adminPipeId = UUID.randomUUID();
        UUID adminJobId = UUID.randomUUID();
        UUID sharedWbId = UUID.randomUUID();
        UUID creatorPipeId = UUID.randomUUID();

        when(pipelineDao.findById(adminPipeId)).thenReturn(Optional.of(new DataPipelineRow(
                adminPipeId, "Admin Private Pipe", "", "WORKBOOK", sharedWbId, null, "[]", null,
                adminId, Instant.now(), Instant.now()
        )));
        when(aiJobDao.findById(adminJobId)).thenReturn(Optional.of(new AiTrainingJobRow(
                adminJobId, "Admin Secret AI", adminPipeId, sharedWbId, "LINEAR_REGRESSION", "sales",
                "[]", "{}", "{}", "COMPLETED", "{}", "[]", "[]", "[]", null,
                adminId, Instant.now(), Instant.now()
        )));
        when(workbookDao.findById(sharedWbId)).thenReturn(Optional.of(new IWorkbookDao.WorkbookRow(
                sharedWbId, UUID.randomUUID(), "Default", "Shared WB", "", 1, adminId, "Admin",
                "IMPORTED", false, 100L, "shared.csv", Instant.now(), Instant.now()
        )));
        when(permissionService.can(
                eq(creator),
                eq(vn.edu.davs.backend.enu.Capability.VIEW),
                eq(vn.edu.davs.backend.model.ResourceRef.workbook(sharedWbId))
        )).thenReturn(true);
        when(pipelineDao.findBySourceOrCleanWorkbook(sharedWbId)).thenReturn(List.of(
                new DataPipelineRow(
                        adminPipeId, "Admin Private Pipe", "", "WORKBOOK", sharedWbId, null, "[]", null,
                        adminId, Instant.now(), Instant.now()
                ),
                new DataPipelineRow(
                        creatorPipeId, "Creator Own Pipe", "", "WORKBOOK", sharedWbId, null, "[]", null,
                        creatorId, Instant.now(), Instant.now()
                )
        ));
        when(aiJobDao.findByDatasetOrOutputWorkbook(sharedWbId)).thenReturn(List.of(new AiTrainingJobRow(
                adminJobId, "Admin Secret AI", adminPipeId, sharedWbId, "LINEAR_REGRESSION", "sales",
                "[]", "{}", "{}", "COMPLETED", "{}", "[]", "[]", "[]", null,
                adminId, Instant.now(), Instant.now()
        )));

        // Direct IDOR access to another user's pipeline or AI job must throw ERR_PRJ_03
        assertThatThrownBy(() -> service.getLineage("PIPELINE", adminPipeId, creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(vn.edu.davs.backend.enu.ErrorCode.ERR_PRJ_03);

        assertThatThrownBy(() -> service.getLineage("AI_JOB", adminJobId, creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(vn.edu.davs.backend.enu.ErrorCode.ERR_PRJ_03);

        // Shared workbook lineage hides Admin's private pipeline and AI job from Creator
        LineageGraphDto graph = service.getLineage("WORKBOOK", sharedWbId, creator);
        assertThat(graph.nodes()).extracting(LineageGraphDto.LineageNodeDto::name)
                .contains("Shared WB", "Creator Own Pipe")
                .doesNotContain("Admin Private Pipe", "Admin Secret AI");
    }
}
