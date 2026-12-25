package vn.edu.davs.backend.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IAiTrainingJobDao;
import vn.edu.davs.backend.dao.IAiTrainingJobDao.AiTrainingJobRow;
import vn.edu.davs.backend.dto.AiAlgorithmMetaDto;
import vn.edu.davs.backend.dto.AiComputeResourceDto;
import vn.edu.davs.backend.dto.AiTrainingJobDto;
import vn.edu.davs.backend.dto.CreateAiJobRequest;
import vn.edu.davs.backend.dto.ExportAiWorkbookResponse;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto.ColumnSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.AiStudioRestImpl;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SqlExecutionService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;

class AiStudioServiceAndRestTests {

    private IAiTrainingJobDao jobDao;
    private WorkbookService workbookService;
    private SqlExecutionService sqlExecutionService;
    private UserNotificationService userNotificationService;
    private AiStudioServiceImpl service;
    private DavsUser creator;
    private UUID datasetId;

    @BeforeEach
    void setUp() {
        jobDao = mock(IAiTrainingJobDao.class);
        workbookService = mock(WorkbookService.class);
        sqlExecutionService = mock(SqlExecutionService.class);
        userNotificationService = mock(UserNotificationService.class);
        service = new AiStudioServiceImpl(jobDao, workbookService, sqlExecutionService, userNotificationService);
        creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        datasetId = UUID.randomUUID();

        when(jobDao.insert(
                anyString(), any(), any(), anyString(), any(), anyString(), anyString(), anyString(),
                anyString(), anyString(), anyString(), anyString(), anyString(), any(), any()
        )).thenAnswer(inv -> new AiTrainingJobRow(
                UUID.randomUUID(),
                inv.getArgument(0),
                inv.getArgument(1),
                inv.getArgument(2),
                inv.getArgument(3),
                inv.getArgument(4),
                inv.getArgument(5),
                inv.getArgument(6),
                inv.getArgument(7),
                inv.getArgument(8),
                inv.getArgument(9),
                inv.getArgument(10),
                inv.getArgument(11),
                inv.getArgument(12),
                null,
                inv.getArgument(13),
                Instant.now(),
                inv.getArgument(14)
        ));
    }

    @Test
    void getAlgorithmsReturnsAllFourLowCodeMlAlgorithms() {
        List<AiAlgorithmMetaDto> list = service.getAlgorithms();
        assertThat(list).extracting(AiAlgorithmMetaDto::id).containsExactly(
                "LINEAR_REGRESSION",
                "LOGISTIC_REGRESSION",
                "DECISION_TREE",
                "K_MEANS"
        );
    }

    @Test
    void linearRegressionComputesHighR2AndEmitsNotification() {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 1; i <= 30; i++) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("so_luong", (double) i);
            r.put("quang_cao", (double) (i % 5) * 2.0);
            r.put("doanh_thu", 50.0 + 10.0 * i + 3.0 * ((i % 5) * 2.0));
            rows.add(r);
        }
        stubDataset(rows, List.of("so_luong", "quang_cao", "doanh_thu"));

        CreateAiJobRequest req = new CreateAiJobRequest(
                "Du bao doanh thu",
                null,
                datasetId,
                "LINEAR_REGRESSION",
                "doanh_thu",
                List.of("so_luong", "quang_cao"),
                Map.of("trainSplit", 0.8, "learningRate", 0.01, "maxIterations", 500),
                new AiComputeResourceDto("GPU", "A100 1x", 8, 32)
        );

        AiTrainingJobDto result = service.createAndRunJob(req, creator);

        assertThat(result.status()).isEqualTo("COMPLETED");
        assertThat(((Number) result.metrics().get("r2")).doubleValue()).isGreaterThan(0.95);
        assertThat(((Number) result.metrics().get("rmse")).doubleValue()).isLessThan(1.0);
        assertThat(result.predictions()).isNotEmpty();
        assertThat(result.featureImportance()).hasSize(2);
        assertThat(result.executionLogs()).anyMatch(line -> line.contains("A100 1x"));
        verify(userNotificationService).notifyUser(
                eq(creator.getId()), eq("AI_JOB"), anyString(), anyString(), eq("/ai-studio")
        );
    }

    @Test
    void logisticRegressionAndDecisionTreeComputeClassificationMetrics() {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            Map<String, Object> r = new LinkedHashMap<>();
            double score = i * 2.5;
            r.put("diem_tin_nhiem", score);
            r.put("tuoi", 20.0 + (i % 15));
            r.put("dat_kpi", score >= 50.0 ? "Dat" : "Khong_Dat");
            rows.add(r);
        }
        stubDataset(rows, List.of("diem_tin_nhiem", "tuoi", "dat_kpi"));

        AiTrainingJobDto logistic = service.createAndRunJob(
                new CreateAiJobRequest(
                        "Phan loai KPI",
                        null,
                        datasetId,
                        "LOGISTIC_REGRESSION",
                        "dat_kpi",
                        List.of("diem_tin_nhiem", "tuoi"),
                        Map.of("trainSplit", 0.75, "learningRate", 0.1, "maxIterations", 400),
                        new AiComputeResourceDto("CPU", "4 vCPU", 4, 8)
                ),
                creator
        );
        assertThat(((Number) logistic.metrics().get("accuracy")).doubleValue()).isGreaterThanOrEqualTo(0.75);
        assertThat(logistic.metrics()).containsKeys("precision", "recall", "f1Score");

        AiTrainingJobDto tree = service.createAndRunJob(
                new CreateAiJobRequest(
                        "Cay quyet dinh KPI",
                        null,
                        datasetId,
                        "DECISION_TREE",
                        "dat_kpi",
                        List.of("diem_tin_nhiem", "tuoi"),
                        Map.of("trainSplit", 0.75, "maxDepth", 4, "minSamplesSplit", 2),
                        new AiComputeResourceDto("CPU", "8 vCPU", 8, 16)
                ),
                creator
        );
        assertThat(((Number) tree.metrics().get("accuracy")).doubleValue()).isGreaterThanOrEqualTo(0.75);
        assertThat(tree.featureImportance()).isNotEmpty();
    }

    @Test
    void kMeansClustersDatasetWithoutTargetAndProducesClusterSizes() {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            rows.add(Map.of("chi_tieu", 10.0 + i * 0.5, "tan_suat", 2.0 + (i % 2)));
        }
        for (int i = 0; i < 12; i++) {
            rows.add(Map.of("chi_tieu", 500.0 + i * 2.0, "tan_suat", 40.0 + (i % 3)));
        }
        stubDataset(rows, List.of("chi_tieu", "tan_suat"));

        AiTrainingJobDto kmeans = service.createAndRunJob(
                new CreateAiJobRequest(
                        "Phan cum khach hang",
                        null,
                        datasetId,
                        "K_MEANS",
                        null,
                        List.of("chi_tieu", "tan_suat"),
                        Map.of("k", 2, "maxIterations", 200),
                        new AiComputeResourceDto("GPU", "T4 1x", 4, 16)
                ),
                creator
        );

        assertThat(((Number) kmeans.metrics().get("k")).intValue()).isEqualTo(2);
        assertThat(((Number) kmeans.metrics().get("inertia")).doubleValue()).isGreaterThanOrEqualTo(0.0);
        assertThat(kmeans.clusterSizes()).hasSize(2);
        assertThat(kmeans.predictions()).hasSize(24);
    }

    @Test
    void exportWorkbookPersistsPredictionsAndLinksOutputWorkbookId() {
        UUID jobId = UUID.randomUUID();
        UUID outWbId = UUID.randomUUID();
        AiTrainingJobRow jobRow = new AiTrainingJobRow(
                jobId,
                "Du bao Q4",
                null,
                datasetId,
                "LINEAR_REGRESSION",
                "doanh_thu",
                "[\"so_luong\"]",
                "{}",
                "{\"type\":\"CPU\",\"spec\":\"4 vCPU\",\"cores\":4,\"memoryGb\":8}",
                "COMPLETED",
                "{\"r2\":0.98}",
                "[{\"index\":1,\"label\":\"#1\",\"actual\":100.0,\"predicted\":98.5}]",
                "[{\"feature\":\"so_luong\",\"importance\":1.0}]",
                "[\"[DONE]\"]",
                null,
                creator.getId(),
                Instant.now(),
                Instant.now()
        );
        when(jobDao.findById(jobId)).thenReturn(Optional.of(jobRow));
        when(sqlExecutionService.saveAsDataset(any(SqlSaveAsDatasetRequest.class), eq(creator)))
                .thenReturn(new WorkbookDto(
                        outWbId, UUID.randomUUID(), "Default", "Du bao Q4 (AI Result)", "desc",
                        1, creator.getId(), "Creator", "IMPORTED", false, 1024L, "ai.csv",
                        List.of(), Instant.now(), Instant.now()
                ));

        ExportAiWorkbookResponse exported = service.exportWorkbook(jobId, null, creator);

        assertThat(exported.workbookId()).isEqualTo(outWbId);
        verify(jobDao).updateOutputWorkbook(jobId, outWbId);
    }

    @Test
    void restControllerBlocksViewerFromAiStudio() {
        PermissionService perm = mock(PermissionService.class);
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);
        org.mockito.Mockito.doThrow(new DavsException(ErrorCode.ERR_PRJ_03))
                .when(perm).requireRole(viewer, SiteRole.CREATOR);

        AiStudioRestImpl rest = new AiStudioRestImpl(service, perm);

        assertThatThrownBy(() -> rest.listJobs(viewer))
                .isInstanceOf(DavsException.class);
    }

    @Test
    void deleteJobEnforcesOwnershipAndRemovesJob() {
        UUID jobId = UUID.randomUUID();
        AiTrainingJobRow row = new AiTrainingJobRow(
                jobId, "Dup job", null, datasetId, "LINEAR_REGRESSION", "doanh_thu",
                "[\"so_luong\"]", "{}", "{}", "COMPLETED", "{}", "[]", "[]", "[]",
                null, creator.getId(), Instant.now(), Instant.now()
        );
        when(jobDao.findById(jobId)).thenReturn(Optional.of(row));

        DavsUser other = DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other", SiteRole.CREATOR);
        assertThatThrownBy(() -> service.deleteJob(jobId, other))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        service.deleteJob(jobId, creator);
        verify(jobDao).deleteById(jobId);

        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);
        service.deleteJob(jobId, admin);
        verify(jobDao, org.mockito.Mockito.times(2)).deleteById(jobId);
    }

    private void stubDataset(List<Map<String, Object>> rows, List<String> cols) {
        List<ColumnSchemaDto> schemas = cols.stream()
                .map(c -> new ColumnSchemaDto(c, "NUMBER", "MEASURE"))
                .toList();
        when(workbookService.getFullWorkbookDataset(datasetId, creator))
                .thenReturn(new WorkbookDatasetDto(
                        datasetId,
                        "Sales Clean",
                        "sales.csv",
                        rows.size(),
                        rows.size(),
                        schemas,
                        rows
                ));
    }
}
