package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.AiStudioService;
import vn.edu.davs.backend.service.SqlExecutionService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.service.impl.AiMlEngine.TrainingOutcome;

/**
 * Low-code AI Studio service executing real mathematical ML algorithms (Linear Regression,
 * Logistic Regression, Decision Tree, K-Means), persisting results in {@code ai_training_jobs},
 * emitting in-app notifications, and exporting predictions back to DAVS Workbooks (Stage 4).
 */
@RequiredArgsConstructor
@Service
public class AiStudioServiceImpl implements AiStudioService {

    private static final Set<String> SUPPORTED_ALGORITHMS = Set.of(
            "LINEAR_REGRESSION",
            "LOGISTIC_REGRESSION",
            "DECISION_TREE",
            "K_MEANS"
    );
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Integer> MEMORY_OPTIONS = List.of(4, 8, 16, 32);

    private final IAiTrainingJobDao jobDao;
    private final WorkbookService workbookService;
    private final SqlExecutionService sqlExecutionService;
    private final UserNotificationService userNotificationService;

    @Override
    public List<AiAlgorithmMetaDto> getAlgorithms() {
        List<Map<String, Object>> presets = List.of(
                computePreset("CPU", "2 vCPU", "CPU · 2 vCPU", 2, 4),
                computePreset("CPU", "4 vCPU", "CPU · 4 vCPU", 4, 8),
                computePreset("CPU", "8 vCPU", "CPU · 8 vCPU", 8, 16),
                computePreset("GPU", "T4 1x", "GPU · NVIDIA T4 1x", 4, 16),
                computePreset("GPU", "A100 1x", "GPU · NVIDIA A100 1x", 8, 32),
                computePreset("GPU", "A100 2x", "GPU · NVIDIA A100 2x", 16, 32)
        );
        return List.of(
                new AiAlgorithmMetaDto(
                        "LINEAR_REGRESSION",
                        "Linear Regression (Hồi quy tuyến tính)",
                        "REGRESSION",
                        true,
                        "Dự báo biến mục tiêu số liên tục (doanh thu, sản lượng, chi phí) "
                                + "từ nhiều biến đầu vào; đánh giá bằng R², RMSE và MAE.",
                        Map.of("trainSplit", 0.8, "learningRate", 0.01, "maxIterations", 500),
                        List.of(
                                selectParam("trainSplit", "Tỉ lệ Train/Test", 0.8, List.of(0.7, 0.75, 0.8, 0.85, 0.9)),
                                numberParam("learningRate", "Learning Rate", 0.01, 0.0001, 1, 0.005),
                                numberParam("maxIterations", "Max Iterations", 500, 50, 5000, 50)
                        ),
                        presets,
                        MEMORY_OPTIONS
                ),
                new AiAlgorithmMetaDto(
                        "LOGISTIC_REGRESSION",
                        "Logistic Regression (Phân loại nhị phân)",
                        "CLASSIFICATION",
                        true,
                        "Phân loại nhị phân (khách hàng rời bỏ, đơn hàng rủi ro, đạt/không đạt KPI); "
                                + "đánh giá bằng Accuracy, Precision, Recall và F1-Score.",
                        Map.of("trainSplit", 0.8, "learningRate", 0.05, "maxIterations", 400),
                        List.of(
                                selectParam("trainSplit", "Tỉ lệ Train/Test", 0.8, List.of(0.7, 0.75, 0.8, 0.85, 0.9)),
                                numberParam("learningRate", "Learning Rate", 0.05, 0.0001, 1, 0.01),
                                numberParam("maxIterations", "Max Iterations", 400, 50, 5000, 50)
                        ),
                        presets,
                        MEMORY_OPTIONS
                ),
                new AiAlgorithmMetaDto(
                        "DECISION_TREE",
                        "Decision Tree (Cây quyết định)",
                        "CLASSIFICATION",
                        true,
                        "Mô hình cây quyết định phi tuyến theo độ sâu Max Depth, "
                                + "tự động xếp hạng mức độ quan trọng của từng biến đặc trưng.",
                        Map.of("trainSplit", 0.8, "maxDepth", 5, "minSamplesSplit", 4),
                        List.of(
                                selectParam("trainSplit", "Tỉ lệ Train/Test", 0.8, List.of(0.7, 0.75, 0.8, 0.85, 0.9)),
                                numberParam("maxDepth", "Độ sâu tối đa (Max Depth)", 5, 1, 20, 1),
                                numberParam("minSamplesSplit", "Số mẫu tách nhánh tối thiểu", 4, 2, 50, 1)
                        ),
                        presets,
                        MEMORY_OPTIONS
                ),
                new AiAlgorithmMetaDto(
                        "K_MEANS",
                        "K-Means (Phân cụm không giám sát)",
                        "CLUSTERING",
                        false,
                        "Gom nhóm khách hàng / sản phẩm thành K cụm tương đồng không cần biến Target; "
                                + "đánh giá bằng Inertia và quy mô từng cụm.",
                        Map.of("k", 3, "maxIterations", 300),
                        List.of(
                                numberParam("k", "Số cụm K", 3, 2, 12, 1),
                                numberParam("maxIterations", "Max Iterations", 300, 50, 3000, 50)
                        ),
                        presets,
                        MEMORY_OPTIONS
                )
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<AiTrainingJobDto> listJobs(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        return jobDao.listAccessible(actor.getId(), isAdmin, 50).stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public AiTrainingJobDto getJob(UUID jobId, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        AiTrainingJobRow row = jobDao.findById(jobId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        assertCanAccess(row, actor);
        return toDto(row);
    }

    @Override
    @Transactional
    public AiTrainingJobDto createAndRunJob(CreateAiJobRequest request, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        String algorithm = request.algorithm() != null
                ? request.algorithm().trim().toUpperCase(Locale.ROOT)
                : "";
        if (!SUPPORTED_ALGORITHMS.contains(algorithm)) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Thuật toán AI không hợp lệ: " + request.algorithm(),
                    List.of()
            );
        }

        boolean requiresTarget = !"K_MEANS".equals(algorithm);
        String targetCol = request.targetColumn() != null ? request.targetColumn().trim() : null;
        if (requiresTarget && (targetCol == null || targetCol.isBlank())) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Vui lòng chọn biến mục tiêu (Target) cho thuật toán " + algorithm + ".",
                    List.of()
            );
        }

        List<String> features = request.featureColumns().stream()
                .filter(c -> c != null && !c.isBlank())
                .map(String::trim)
                .filter(c -> !requiresTarget || !c.equals(targetCol))
                .distinct()
                .toList();
        if (features.isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Vui lòng chọn ít nhất 1 biến đặc trưng (Feature) khác biến mục tiêu.",
                    List.of()
            );
        }

        WorkbookDatasetDto dataset = workbookService.getFullWorkbookDataset(request.datasetId(), actor);
        List<Map<String, Object>> rows = dataset.rows() != null ? dataset.rows() : List.of();
        if (rows.size() < 2) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Tập dữ liệu cần tối thiểu 2 bản ghi để huấn luyện mô hình AI.",
                    List.of()
            );
        }

        AiComputeResourceDto compute = request.computeResource() != null
                ? request.computeResource()
                : new AiComputeResourceDto("CPU", "4 vCPU", 4, 8);
        Map<String, Object> hyperparams = request.hyperparams() != null ? request.hyperparams() : Map.of();

        long startNs = System.nanoTime();
        TrainingOutcome outcome = AiMlEngine.execute(
                algorithm,
                dataset.name() != null ? dataset.name() : "Dataset",
                rows,
                requiresTarget ? targetCol : null,
                features,
                hyperparams,
                compute
        );
        long elapsedMs = Math.max(1L, (System.nanoTime() - startNs) / 1_000_000L);

        Map<String, Object> persistedMetrics = new LinkedHashMap<>(outcome.metrics());
        persistedMetrics.put("durationMs", elapsedMs);
        if (!outcome.clusterSizes().isEmpty()) {
            persistedMetrics.put("clusterSizes", outcome.clusterSizes());
        }

        Instant finishedAt = Instant.now();
        AiTrainingJobRow saved = jobDao.insert(
                request.name().trim(),
                request.pipelineId(),
                request.datasetId(),
                algorithm,
                requiresTarget ? targetCol : null,
                writeJson(features, "[]"),
                writeJson(hyperparams, "{}"),
                writeJson(compute, "{}"),
                "COMPLETED",
                writeJson(persistedMetrics, "{}"),
                writeJson(outcome.predictions(), "[]"),
                writeJson(outcome.featureImportance(), "[]"),
                writeJson(outcome.executionLogs(), "[]"),
                actor.getId(),
                finishedAt
        );

        userNotificationService.notifyUser(
                actor.getId(),
                "AI_JOB",
                "Huấn luyện AI hoàn tất: " + saved.name(),
                "Mô hình " + algorithm + " đã chạy xong trên " + compute.type() + " " + compute.spec()
                        + " (" + rows.size() + " bản ghi).",
                "/ai-studio"
        );

        return toDto(saved);
    }

    @Override
    @Transactional
    public ExportAiWorkbookResponse exportWorkbook(UUID jobId, String customName, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        AiTrainingJobRow row = jobDao.findById(jobId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        assertCanAccess(row, actor);

        List<Map<String, Object>> predictions = readListMap(row.predictionsJson());
        if (predictions.isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Phiên huấn luyện chưa có bản ghi dự đoán để xuất sang Workbook.",
                    List.of()
            );
        }

        String algo = row.algorithm();
        List<String> exportCols;
        List<Map<String, Object>> exportRows = new ArrayList<>();
        if ("K_MEANS".equals(algo)) {
            exportCols = List.of("Mau", "Cum_Phan_Loai", "Truc_X", "Truc_Y");
            for (Map<String, Object> pt : predictions) {
                Map<String, Object> rec = new LinkedHashMap<>();
                rec.put("Mau", pt.getOrDefault("label", "#1"));
                rec.put("Cum_Phan_Loai", pt.getOrDefault("cluster", "Cluster 0"));
                rec.put("Truc_X", pt.getOrDefault("x", 0));
                rec.put("Truc_Y", pt.getOrDefault("y", 0));
                exportRows.add(rec);
            }
        } else if ("LINEAR_REGRESSION".equals(algo)) {
            exportCols = List.of("Mau", "Gia_Tri_Thuc_Te", "Gia_Tri_Du_Doan", "Sai_So");
            for (Map<String, Object> pt : predictions) {
                double actual = pt.get("actual") instanceof Number n ? n.doubleValue() : 0.0;
                double pred = pt.get("predicted") instanceof Number n ? n.doubleValue() : 0.0;
                Map<String, Object> rec = new LinkedHashMap<>();
                rec.put("Mau", pt.getOrDefault("label", "#1"));
                rec.put("Gia_Tri_Thuc_Te", actual);
                rec.put("Gia_Tri_Du_Doan", pred);
                rec.put("Sai_So", Math.round((actual - pred) * 10000.0) / 10000.0);
                exportRows.add(rec);
            }
        } else {
            exportCols = List.of("Mau", "Nhan_Thuc_Te", "Nhan_Du_Doan", "Xac_Suat");
            for (Map<String, Object> pt : predictions) {
                Map<String, Object> rec = new LinkedHashMap<>();
                rec.put("Mau", pt.getOrDefault("label", "#1"));
                rec.put("Nhan_Thuc_Te", pt.getOrDefault("actualClass", pt.getOrDefault("actual", 0)));
                rec.put("Nhan_Du_Doan", pt.getOrDefault("predictedClass", pt.getOrDefault("predicted", 0)));
                rec.put("Xac_Suat", pt.getOrDefault("predicted", 0));
                exportRows.add(rec);
            }
        }

        String wbName = (customName != null && !customName.isBlank())
                ? customName.trim()
                : row.name() + " (AI Result)";
        WorkbookDto created = sqlExecutionService.saveAsDataset(
                new SqlSaveAsDatasetRequest(
                        wbName,
                        "Kết quả dự đoán từ Low-code AI Studio (" + algo + ")",
                        null,
                        null,
                        null,
                        null,
                        null,
                        exportCols,
                        exportRows,
                        true
                ),
                actor
        );
        jobDao.updateOutputWorkbook(jobId, created.id());
        return new ExportAiWorkbookResponse(
                created.id(),
                created.name(),
                "Đã xuất kết quả dự đoán sang Workbook \"" + created.name() + "\"."
        );
    }

    @Override
    @Transactional
    public void deleteJob(UUID jobId, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        AiTrainingJobRow row = jobDao.findById(jobId)
                .orElseThrow(() -> DavsException.withMessage(
                        ErrorCode.ERR_SHR_01,
                        "Không tìm thấy phiên huấn luyện AI.",
                        List.of()
                ));
        assertCanAccess(row, actor);
        jobDao.deleteById(jobId);
    }

    private void assertCanAccess(AiTrainingJobRow row, DavsUser actor) {
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(row.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
    }

    private AiTrainingJobDto toDto(AiTrainingJobRow row) {
        Map<String, Object> metricsRaw = readMap(row.metricsJson());
        List<Map<String, Object>> clusterSizes = new ArrayList<>();
        Object rawClusters = metricsRaw.get("clusterSizes");
        if (rawClusters instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    Map<String, Object> entry = new LinkedHashMap<>();
                    m.forEach((k, v) -> entry.put(String.valueOf(k), v));
                    clusterSizes.add(entry);
                }
            }
        }
        Map<String, Object> cleanMetrics = new LinkedHashMap<>(metricsRaw);
        cleanMetrics.remove("clusterSizes");

        AiComputeResourceDto compute = readCompute(row.computeResourceJson());
        return new AiTrainingJobDto(
                row.id(),
                row.id(),
                row.name(),
                row.pipelineId(),
                row.datasetId(),
                row.algorithm(),
                row.targetColumn(),
                readStringList(row.featureColumnsJson()),
                readMap(row.hyperparamsJson()),
                compute,
                row.status(),
                cleanMetrics,
                clusterSizes,
                readListMap(row.predictionsJson()),
                readListMap(row.featureImportanceJson()),
                readStringList(row.logsJson()),
                row.outputWorkbookId(),
                row.createdAt(),
                row.finishedAt()
        );
    }

    private static Map<String, Object> computePreset(String type, String spec, String label, int cores, int memGb) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("spec", spec);
        m.put("label", label);
        m.put("cores", cores);
        m.put("defaultMemoryGb", memGb);
        return m;
    }

    private static Map<String, Object> selectParam(String key, String label, Object defVal, List<Object> options) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("label", label);
        m.put("type", "select");
        m.put("defaultValue", defVal);
        m.put("options", options);
        return m;
    }

    private static Map<String, Object> numberParam(
            String key,
            String label,
            Object defVal,
            double min,
            double max,
            double step
    ) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("label", label);
        m.put("type", "number");
        m.put("defaultValue", defVal);
        m.put("min", min);
        m.put("max", max);
        m.put("step", step);
        return m;
    }

    private static String writeJson(Object value, String fallback) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static Map<String, Object> readMap(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return JSON.readValue(json, new TypeReference<LinkedHashMap<String, Object>>() {
            });
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private static List<String> readStringList(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(json, new TypeReference<List<String>>() {
            });
        } catch (Exception ex) {
            return List.of();
        }
    }

    private static List<Map<String, Object>> readListMap(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(json, new TypeReference<List<Map<String, Object>>>() {
            });
        } catch (Exception ex) {
            return List.of();
        }
    }

    private static AiComputeResourceDto readCompute(String json) {
        if (json == null || json.isBlank()) {
            return new AiComputeResourceDto("CPU", "4 vCPU", 4, 8);
        }
        try {
            return JSON.readValue(json, AiComputeResourceDto.class);
        } catch (Exception ex) {
            return new AiComputeResourceDto("CPU", "4 vCPU", 4, 8);
        }
    }
}
