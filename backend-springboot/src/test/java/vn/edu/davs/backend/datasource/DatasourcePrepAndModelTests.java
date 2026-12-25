package vn.edu.davs.backend.datasource;

import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IDatasourceDao;
import vn.edu.davs.backend.dao.IPrepDao;
import vn.edu.davs.backend.dto.DataModelDto;
import vn.edu.davs.backend.dto.DatasourceDto;
import vn.edu.davs.backend.dto.DiscoveredTableDto;
import vn.edu.davs.backend.dto.PrepFlowDto;
import vn.edu.davs.backend.dto.PrepPreviewRequest;
import vn.edu.davs.backend.dto.PrepPreviewResponse;
import vn.edu.davs.backend.dto.PrepRunDto;
import vn.edu.davs.backend.dto.SaveDataModelRequest;
import vn.edu.davs.backend.dto.UpdateRefreshScheduleRequest;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DatasourceAndModelService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.SecretCryptoService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.impl.DataPrepServiceImpl;
import vn.edu.davs.backend.service.impl.DatasourceAndModelServiceImpl;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DatasourcePrepAndModelTests {

    @Mock
    private IDatasourceDao datasourceDao;
    @Mock
    private IPrepDao prepDao;
    @Mock
    private SecretCryptoService secretCryptoService;
    @Mock
    private StorageService storageService;
    @Mock
    private SettingsService settingsService;
    @Mock
    private JobQueueService jobQueueService;
    @Mock
    private NotificationService notificationService;
    @Mock
    private AuditService auditService;

    private DatasourceAndModelServiceImpl modelService;
    private DataPrepServiceImpl prepService;
    private DavsUser actor;

    @BeforeEach
    void setUp() {
        modelService = new DatasourceAndModelServiceImpl(
                datasourceDao,
                secretCryptoService,
                storageService,
                settingsService,
                jobQueueService,
                notificationService,
                auditService
        );
        prepService = new DataPrepServiceImpl(prepDao, datasourceDao, jobQueueService, auditService);
        actor = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
    }

    @Test
    void valDat17SupportsAllSixSemanticDataTypesAndSavesGeographicBoolean() {
        assertThat(DatasourceAndModelService.normalizeDataType("STRING")).isEqualTo("String");
        assertThat(DatasourceAndModelService.normalizeDataType("NUMBER")).isEqualTo("Number");
        assertThat(DatasourceAndModelService.normalizeDataType("DATE")).isEqualTo("Date");
        assertThat(DatasourceAndModelService.normalizeDataType("DATETIME")).isEqualTo("Date & Time");
        assertThat(DatasourceAndModelService.normalizeDataType("BOOLEAN")).isEqualTo("Boolean");
        assertThat(DatasourceAndModelService.normalizeDataType("GEOGRAPHIC")).isEqualTo("Geographic");

        UUID dsId = UUID.randomUUID();
        DatasourceDto ds = sampleDatasource(dsId, "Sales_Geo", "POSTGRESQL");
        when(datasourceDao.findById(dsId)).thenReturn(Optional.of(ds));
        when(datasourceDao.findTablesByDatasource(dsId)).thenReturn(List.of());

        List<DiscoveredTableDto> discovered = modelService.listTables(dsId);
        assertThat(discovered).extracting(DiscoveredTableDto::tableName)
                .containsExactly("DonHang", "KhachHang");

        SaveDataModelRequest saveReq = new SaveDataModelRequest(
                List.of(new DataModelDto.ModelTableDto("DonHang", "DonHang", "public", dsId, List.of("Active", "City"))),
                List.of(),
                List.of(
                        new DataModelDto.ModelFieldDto(
                                "Active", "Đang bán", "DonHang", "BOOLEAN", "DIMENSION", "NONE", false, null, null, null
                        ),
                        new DataModelDto.ModelFieldDto(
                                "City", "Tỉnh thành", "DonHang", "GEOGRAPHIC", "DIMENSION", "NONE", false, null, null, null
                        )
                )
        );

        DataModelDto saved = modelService.saveDataModel(dsId, saveReq, actor);
        assertThat(saved.fields()).extracting(DataModelDto.ModelFieldDto::dataType)
                .containsExactly("Boolean", "Geographic");
    }

    @Test
    void prepJoinPreviewLoadsSecondaryTableAndRejectsErrDat06AndErrDat05() {
        UUID dsId = UUID.randomUUID();
        UUID secondaryDsId = UUID.randomUUID();
        DatasourceDto primaryDs = sampleDatasource(dsId, "Orders", "CSV");

        DiscoveredTableDto ordersTable = new DiscoveredTableDto(
                "Orders",
                "public",
                2L,
                "LIVE",
                List.of(
                        new DiscoveredTableDto.ColumnSchemaDto("Ma_KH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Doanh_So", "Number", "MEASURE")
                ),
                List.of(
                        Map.of("Ma_KH", "KH01", "Doanh_So", 120000L),
                        Map.of("Ma_KH", "KH99", "Doanh_So", 50000L)
                )
        );
        DiscoveredTableDto customersTable = new DiscoveredTableDto(
                "Customers",
                "public",
                1L,
                "LIVE",
                List.of(
                        new DiscoveredTableDto.ColumnSchemaDto("Ma_KH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Ten_KH", "String", "DIMENSION")
                ),
                List.of(Map.of("Ma_KH", "KH01", "Ten_KH", "Cong ty Minh Phat"))
        );

        when(prepDao.findFlowById(dsId)).thenReturn(Optional.empty());
        when(datasourceDao.findById(dsId)).thenReturn(Optional.of(primaryDs));
        when(datasourceDao.findTablesByDatasource(dsId)).thenReturn(List.of(ordersTable));
        when(datasourceDao.findTablesByDatasource(secondaryDsId)).thenReturn(List.of(customersTable));

        PrepFlowDto.PrepStepDto validJoin = new PrepFlowDto.PrepStepDto(
                "step-join",
                "JOIN",
                "Ghép bảng",
                Map.of(
                        "joinType", "INNER",
                        "rightDatasourceId", secondaryDsId.toString(),
                        "rightTable", "Customers",
                        "leftKey", "Ma_KH",
                        "leftKeyType", "STRING",
                        "rightKey", "Ma_KH",
                        "rightKeyType", "STRING"
                )
        );
        PrepPreviewResponse joined = prepService.previewFlow(dsId, new PrepPreviewRequest(0, List.of(validJoin)));
        assertThat(joined.rowCount()).isEqualTo(1);
        assertThat(joined.rows().get(0)).containsEntry("Ten_KH", "Cong ty Minh Phat");

        PrepFlowDto.PrepStepDto incompatibleJoin = new PrepFlowDto.PrepStepDto(
                "step-join-bad",
                "JOIN",
                "Ghép bảng",
                Map.of(
                        "joinType", "INNER",
                        "rightDatasourceId", secondaryDsId.toString(),
                        "rightTable", "Customers",
                        "leftKey", "Ma_KH",
                        "leftKeyType", "STRING",
                        "rightKey", "Ma_KH",
                        "rightKeyType", "NUMBER"
                )
        );
        assertThatThrownBy(() -> prepService.previewFlow(dsId, new PrepPreviewRequest(0, List.of(incompatibleJoin))))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_DAT_06);

        PrepFlowDto.PrepStepDto invalidStep = new PrepFlowDto.PrepStepDto(
                "step-invalid",
                "FILTER",
                "Lọc",
                Map.of("field", "Doanh_So", "condition", "INVALID SYNTAX_ERROR", "invalid", true)
        );
        assertThatThrownBy(() -> prepService.previewFlow(dsId, new PrepPreviewRequest(0, List.of(invalidStep))))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_DAT_05);
    }

    @Test
    void executeRunRecordsErrDat05WhenFailOnRunStepConfigured() {
        UUID flowId = UUID.randomUUID();
        UUID dsId = UUID.randomUUID();
        UUID runId = UUID.randomUUID();

        PrepFlowDto flow = new PrepFlowDto(
                flowId,
                dsId,
                null,
                "Flow Loi",
                null,
                List.of(new PrepFlowDto.PrepStepDto(
                        "s1",
                        "FILTER",
                        "Lọc",
                        Map.of("field", "Doanh_So", "failOnRun", true)
                )),
                List.of(),
                actor.getId(),
                false,
                Instant.now(),
                Instant.now()
        );
        PrepRunDto pendingRun = new PrepRunDto(
                runId, flowId, null, "PENDING", 0L, 0L, 0L, 0L, List.of(), null, null, Instant.now(), null
        );
        PrepRunDto failedRun = new PrepRunDto(
                runId,
                flowId,
                null,
                "FAILED",
                0L,
                0L,
                0L,
                0L,
                List.of(),
                ErrorCode.ERR_DAT_05.getCode(),
                ErrorCode.ERR_DAT_05.getMessageTemplate(),
                Instant.now(),
                Instant.now()
        );

        when(prepDao.findRunById(runId)).thenReturn(Optional.of(pendingRun), Optional.of(failedRun));
        when(prepDao.findFlowById(flowId)).thenReturn(Optional.of(flow));

        PrepRunDto result = prepService.executeRun(runId, false);
        assertThat(result.status()).isEqualTo("FAILED");
        assertThat(result.errorCode()).isEqualTo("ERR-DAT-05");
        verify(prepDao).completeRunFailure(
                runId,
                ErrorCode.ERR_DAT_05.getCode(),
                ErrorCode.ERR_DAT_05.getMessageTemplate()
        );
    }

    @Test
    void updateScheduleSupportsAllFourFrequenciesAndRejectsInvalidSchedule() {
        UUID dsId = UUID.randomUUID();
        DatasourceDto ds = sampleDatasource(dsId, "Orders_Extract", "POSTGRESQL");
        when(datasourceDao.findById(dsId)).thenReturn(Optional.of(ds));

        for (String freq : List.of("HOURLY", "DAILY", "WEEKLY", "MONTHLY")) {
            modelService.updateSchedule(
                    dsId,
                    new UpdateRefreshScheduleRequest(
                            freq,
                            "01:30",
                            "Asia/Ho_Chi_Minh",
                            "FULL",
                            null,
                            "ops@davs.local",
                            true
                    ),
                    actor
            );
            verify(datasourceDao).upsertRefreshSchedule(
                    eq(dsId),
                    eq(freq),
                    eq("01:30"),
                    eq("Asia/Ho_Chi_Minh"),
                    eq("FULL"),
                    eq(null),
                    eq("ops@davs.local"),
                    anyBoolean(),
                    any(),
                    eq(actor.getId())
            );
        }

        assertThatThrownBy(() -> modelService.updateSchedule(
                dsId,
                new UpdateRefreshScheduleRequest(
                        "EVERY_SECOND",
                        "02:00",
                        "Asia/Ho_Chi_Minh",
                        "FULL",
                        null,
                        null,
                        true
                ),
                actor
        ))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_02);

        assertThatThrownBy(() -> modelService.updateSchedule(
                dsId,
                new UpdateRefreshScheduleRequest(
                        "HOURLY",
                        "02:00",
                        "Asia/Ho_Chi_Minh",
                        "INCREMENTAL",
                        "   ",
                        null,
                        true
                ),
                actor
        ))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_02);
    }

    @Test
    void deleteDatasourceEnforcesOwnershipAndDependentWorkbookGuard() {
        UUID dsId = UUID.randomUUID();
        DatasourceDto ownedDs = new DatasourceDto(
                dsId, "TEST_Source", null, "CSV", "LIVE", "LIVE", "ACTIVE",
                actor.getId(), null, null, 100L, false, null, null, 0,
                null, null, null, Instant.now(), Instant.now()
        );
        when(datasourceDao.findById(dsId)).thenReturn(Optional.of(ownedDs));

        DavsUser otherCreator = DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other", SiteRole.CREATOR);
        assertThatThrownBy(() -> modelService.deleteDatasource(dsId, otherCreator))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        when(datasourceDao.listDependentWorkbooks(dsId)).thenReturn(List.of(
                new vn.edu.davs.backend.dto.DependentWorkbookDto(
                        UUID.randomUUID(), "WB1", null, actor.getId(), "ACTIVE", Instant.now()
                )
        ));
        assertThatThrownBy(() -> modelService.deleteDatasource(dsId, actor))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_01);

        when(datasourceDao.listDependentWorkbooks(dsId)).thenReturn(List.of());
        modelService.deleteDatasource(dsId, actor);
        verify(datasourceDao).deleteById(dsId);
    }

    private static DatasourceDto sampleDatasource(UUID id, String name, String connectorType) {
        return new DatasourceDto(
                id,
                name,
                null,
                connectorType,
                "LIVE",
                "LIVE",
                "ACTIVE",
                UUID.randomUUID(),
                null,
                null,
                500L,
                false,
                null,
                null,
                0,
                null,
                null,
                null,
                Instant.now(),
                Instant.now()
        );
    }
}
