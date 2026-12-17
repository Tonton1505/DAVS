package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IDataPipelineDao;
import vn.edu.davs.backend.dao.IDataPipelineDao.DataPipelineRow;
import vn.edu.davs.backend.dao.IDataPipelineDao.PipelineRunRow;
import vn.edu.davs.backend.dto.CreatePipelineRequest;
import vn.edu.davs.backend.dto.DataPipelineDto;
import vn.edu.davs.backend.dto.PipelineRunRequest;
import vn.edu.davs.backend.dto.PipelineRunResponseDto;
import vn.edu.davs.backend.dto.PipelineStepConfigDto;
import vn.edu.davs.backend.dto.PipelineStepMetricDto;
import vn.edu.davs.backend.dto.SqlColumnSchemaDto;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.DataPipelineService;
import vn.edu.davs.backend.service.SqlExecutionService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;

/**
 * Top-to-bottom Data Pipeline engine supporting Null handling, Deduplication,
 * IQR Outlier filtering, and String/Numeric normalization with persisted {@code pipeline_runs}
 * and automatic clean Workbook output (Stage 4).
 */
@RequiredArgsConstructor
@Service
public class DataPipelineServiceImpl implements DataPipelineService {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Set<String> VALID_SOURCE_TYPES = Set.of("WORKBOOK", "MYSQL");

    private final IDataPipelineDao pipelineDao;
    private final WorkbookService workbookService;
    private final SqlExecutionService sqlExecutionService;
    private final UserNotificationService userNotificationService;

    @Override
    @Transactional(readOnly = true)
    public List<DataPipelineDto> listPipelines(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        return pipelineDao.listAccessible(actor.getId(), isAdmin).stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public DataPipelineDto getPipeline(UUID id, DavsUser actor) {
        DataPipelineRow row = requireAccessiblePipeline(id, actor);
        return toDto(row);
    }

    @Override
    @Transactional
    public DataPipelineDto createPipeline(CreatePipelineRequest request, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        String sourceType = normalizeSourceType(request.sourceType());
        List<PipelineStepConfigDto> steps = request.steps() != null ? request.steps() : List.of();
        DataPipelineRow saved = pipelineDao.insert(
                request.name().trim(),
                request.description() != null ? request.description().trim() : null,
                sourceType,
                request.sourceId(),
                request.tableName() != null && !request.tableName().isBlank() ? request.tableName().trim() : null,
                writeJson(steps, "[]"),
                actor.getId()
        );
        return toDto(saved);
    }

    @Override
    @Transactional
    public DataPipelineDto updatePipeline(UUID id, CreatePipelineRequest request, DavsUser actor) {
        requireAccessiblePipeline(id, actor);
        String sourceType = normalizeSourceType(request.sourceType());
        List<PipelineStepConfigDto> steps = request.steps() != null ? request.steps() : List.of();
        DataPipelineRow updated = pipelineDao.update(
                id,
                request.name().trim(),
                request.description() != null ? request.description().trim() : null,
                sourceType,
                request.sourceId(),
                request.tableName() != null && !request.tableName().isBlank() ? request.tableName().trim() : null,
                writeJson(steps, "[]")
        ).orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        return toDto(updated);
    }

    @Override
    @Transactional
    public void deletePipeline(UUID id, DavsUser actor) {
        requireAccessiblePipeline(id, actor);
        pipelineDao.deleteById(id);
    }

    @Override
    @Transactional
    public PipelineRunResponseDto runPipeline(UUID id, PipelineRunRequest request, DavsUser actor) {
        DataPipelineRow pipeline = requireAccessiblePipeline(id, actor);
        Instant startedAt = Instant.now();

        String sourceType = request != null && request.sourceType() != null && !request.sourceType().isBlank()
                ? normalizeSourceType(request.sourceType())
                : pipeline.sourceType();
        UUID sourceId = request != null && request.sourceId() != null ? request.sourceId() : pipeline.sourceId();
        String tableName = request != null && request.tableName() != null && !request.tableName().isBlank()
                ? request.tableName().trim()
                : pipeline.tableName();
        List<PipelineStepConfigDto> steps = request != null && request.steps() != null
                ? request.steps()
                : readSteps(pipeline.stepsJson());

        LoadedSource loaded = loadSourceRows(sourceType, sourceId, tableName, actor);
        List<SqlColumnSchemaDto> columns = loaded.columns();
        List<String> colNames = columns.stream().map(SqlColumnSchemaDto::name).toList();
        Set<String> numericCols = detectNumericColumns(columns, loaded.rows());

        List<Map<String, Object>> currentRows = new ArrayList<>(loaded.rows().size());
        for (Map<String, Object> r : loaded.rows()) {
            if (r != null) {
                currentRows.add(new LinkedHashMap<>(r));
            }
        }

        int rawRowCount = currentRows.size();
        List<PipelineStepMetricDto> stepMetrics = new ArrayList<>();
        stepMetrics.add(new PipelineStepMetricDto(
                0,
                "RAW_INPUT",
                "Dữ liệu thô đầu vào",
                true,
                rawRowCount,
                rawRowCount,
                0,
                0,
                1L,
                rawRowCount + " dòng × " + columns.size() + " cột"
        ));

        int order = 1;
        for (PipelineStepConfigDto step : steps) {
            if (step == null) {
                continue;
            }
            long t0 = System.nanoTime();
            int inputRows = currentRows.size();
            int modifiedCells = 0;
            String summary = "Bỏ qua bước này (đang tắt)";
            String normalizedType = step.type() != null ? step.type().trim().toUpperCase(Locale.ROOT) : "";
            Map<String, Object> params = step.params() != null ? step.params() : Map.of();

            if (step.enabled()) {
                switch (normalizedType) {
                    case "HANDLE_NULLS", "REMOVE_NULLS" -> {
                        String strategy = String.valueOf(params.getOrDefault("nullStrategy", "FILL_MEAN"))
                                .trim().toUpperCase(Locale.ROOT);
                        if ("DROP".equals(strategy)) {
                            currentRows = currentRows.stream()
                                    .filter(row -> colNames.stream().noneMatch(c -> isNullish(row.get(c))))
                                    .toList();
                            summary = "Đã xóa " + (inputRows - currentRows.size()) + " dòng chứa ô Null";
                        } else {
                            Map<String, Double> colFillVals = computeFillValues(currentRows, numericCols, strategy);
                            List<Map<String, Object>> nextRows = new ArrayList<>(currentRows.size());
                            for (Map<String, Object> row : currentRows) {
                                Map<String, Object> copy = new LinkedHashMap<>(row);
                                for (String col : colNames) {
                                    if (isNullish(copy.get(col))) {
                                        if (numericCols.contains(col)) {
                                            copy.put(col, "FILL_ZERO".equals(strategy) ? 0.0 : colFillVals.getOrDefault(col, 0.0));
                                        } else {
                                            copy.put(col, "FILL_ZERO".equals(strategy) ? "0" : "Không xác định");
                                        }
                                        modifiedCells++;
                                    }
                                }
                                nextRows.add(copy);
                            }
                            currentRows = nextRows;
                            summary = modifiedCells > 0
                                    ? "Đã điền " + modifiedCells + " ô Null (" + strategy + ")"
                                    : "Không phát hiện ô Null nào cần xử lý";
                        }
                    }
                    case "REMOVE_DUPLICATES", "DEDUPLICATE" -> {
                        Set<String> seen = new LinkedHashSet<>();
                        List<Map<String, Object>> deduped = new ArrayList<>();
                        for (Map<String, Object> row : currentRows) {
                            StringBuilder key = new StringBuilder();
                            for (String col : colNames) {
                                Object v = row.get(col);
                                key.append(v != null ? String.valueOf(v) : "__NULL__").append('\u0001');
                            }
                            if (seen.add(key.toString())) {
                                deduped.add(row);
                            }
                        }
                        currentRows = deduped;
                        int removed = inputRows - currentRows.size();
                        summary = removed > 0
                                ? "Đã loại bỏ " + removed + " dòng trùng lặp"
                                : "Không có dòng trùng lặp";
                    }
                    case "FILTER_OUTLIERS_IQR", "FILTER_OUTLIERS" -> {
                        double k = toDouble(params.get("iqrMultiplier"), 1.5);
                        if (k <= 0) {
                            k = 1.5;
                        }
                        Map<String, double[]> bounds = computeIqrBounds(currentRows, numericCols, k);
                        if (!bounds.isEmpty()) {
                            List<Map<String, Object>> kept = new ArrayList<>();
                            for (Map<String, Object> row : currentRows) {
                                boolean outlier = false;
                                for (Map.Entry<String, double[]> entry : bounds.entrySet()) {
                                    Double num = tryParseDouble(row.get(entry.getKey()));
                                    if (num != null && (num < entry.getValue()[0] || num > entry.getValue()[1])) {
                                        outlier = true;
                                        break;
                                    }
                                }
                                if (!outlier) {
                                    kept.add(row);
                                }
                            }
                            currentRows = kept;
                        }
                        int removed = inputRows - currentRows.size();
                        summary = removed > 0
                                ? "Đã lọc " + removed + " dòng ngoại lai theo IQR × " + k
                                : "Không phát hiện điểm ngoại lai vượt ngưỡng IQR × " + k;
                    }
                    case "NORMALIZE_DATA", "TRANSFORM" -> {
                        boolean trim = !Boolean.FALSE.equals(params.get("trimWhitespace"));
                        String caseMode = String.valueOf(params.getOrDefault("standardizeCase", "NONE"))
                                .trim().toUpperCase(Locale.ROOT);
                        int roundDecimals = Math.max(0, Math.min(6, (int) Math.round(toDouble(params.get("roundDecimals"), 2))));
                        double factor = Math.pow(10.0, roundDecimals);

                        List<Map<String, Object>> normalized = new ArrayList<>(currentRows.size());
                        for (Map<String, Object> row : currentRows) {
                            Map<String, Object> copy = new LinkedHashMap<>(row);
                            for (String col : colNames) {
                                Object val = copy.get(col);
                                if (val instanceof String s) {
                                    String next = trim ? s.trim().replaceAll("\\s+", " ") : s;
                                    if ("UPPER".equals(caseMode)) {
                                        next = next.toUpperCase(Locale.ROOT);
                                    } else if ("LOWER".equals(caseMode)) {
                                        next = next.toLowerCase(Locale.ROOT);
                                    } else if ("TITLE".equals(caseMode)) {
                                        next = toTitleCase(next);
                                    }
                                    if (!next.equals(s)) {
                                        copy.put(col, next);
                                        modifiedCells++;
                                    }
                                } else if (val instanceof Number num) {
                                    double dVal = num.doubleValue();
                                    if (Double.isFinite(dVal)) {
                                        double rounded = Math.round(dVal * factor) / factor;
                                        if (Math.abs(rounded - dVal) > 1e-12) {
                                            copy.put(col, rounded);
                                            modifiedCells++;
                                        }
                                    }
                                }
                            }
                            normalized.add(copy);
                        }
                        currentRows = normalized;
                        summary = modifiedCells > 0
                                ? "Đã chuẩn hóa " + modifiedCells + " ô dữ liệu"
                                : "Dữ liệu đã đạt chuẩn định dạng";
                    }
                    default -> summary = "Bước xử lý tùy chỉnh đã hoàn tất";
                }
            }

            long durMs = Math.max(1L, (System.nanoTime() - t0) / 1_000_000L);
            stepMetrics.add(new PipelineStepMetricDto(
                    order++,
                    normalizedType,
                    step.label() != null ? step.label() : normalizedType,
                    step.enabled(),
                    inputRows,
                    currentRows.size(),
                    Math.max(0, inputRows - currentRows.size()),
                    modifiedCells,
                    durMs,
                    summary
            ));
        }

        int cleanRowCount = currentRows.size();
        stepMetrics.add(new PipelineStepMetricDto(
                order,
                "CLEAN_OUTPUT",
                "Dữ liệu sạch đầu ra",
                true,
                cleanRowCount,
                cleanRowCount,
                0,
                0,
                1L,
                "Sẵn sàng đưa vào AI Studio hoặc vẽ biểu đồ Studio (" + cleanRowCount + " dòng sạch)"
        ));

        String outputName = request != null && request.outputDatasetName() != null && !request.outputDatasetName().isBlank()
                ? request.outputDatasetName().trim()
                : loaded.sourceName() + " (Clean)";
        if (outputName.length() > 200) {
            outputName = outputName.substring(0, 200);
        }

        UUID cleanWorkbookId = null;
        String cleanWorkbookName = outputName;
        if (!colNames.isEmpty() && !currentRows.isEmpty()) {
            WorkbookDto savedWb = sqlExecutionService.saveAsDataset(
                    new SqlSaveAsDatasetRequest(
                            outputName,
                            "Dữ liệu sạch từ Data Pipeline \"" + pipeline.name() + "\" ("
                                    + rawRowCount + " → " + cleanRowCount + " dòng)",
                            null,
                            null,
                            null,
                            null,
                            null,
                            colNames,
                            currentRows,
                            true
                    ),
                    actor
            );
            cleanWorkbookId = savedWb.id();
            cleanWorkbookName = savedWb.name();
            pipelineDao.updateCleanWorkbook(pipeline.id(), cleanWorkbookId);
        }

        Instant finishedAt = Instant.now();
        PipelineRunRow runRow = pipelineDao.insertRun(
                pipeline.id(),
                "SUCCESS",
                rawRowCount,
                cleanRowCount,
                writeJson(stepMetrics, "[]"),
                null,
                actor.getId(),
                startedAt,
                finishedAt
        );

        userNotificationService.notifyUser(
                actor.getId(),
                "PIPELINE",
                "Data Pipeline hoàn tất: " + pipeline.name(),
                "Đã làm sạch dữ liệu từ " + rawRowCount + " dòng còn " + cleanRowCount + " dòng sạch.",
                "/pipeline"
        );

        List<Map<String, Object>> previewRows = currentRows.size() > 100
                ? currentRows.subList(0, 100)
                : currentRows;

        return new PipelineRunResponseDto(
                runRow.id(),
                pipeline.id(),
                "SUCCESS",
                rawRowCount,
                cleanRowCount,
                stepMetrics,
                cleanWorkbookId,
                cleanWorkbookName,
                columns,
                previewRows,
                currentRows,
                startedAt,
                finishedAt,
                null
        );
    }

    private record LoadedSource(
            String sourceName,
            List<SqlColumnSchemaDto> columns,
            List<Map<String, Object>> rows
    ) {
    }

    private LoadedSource loadSourceRows(String sourceType, UUID sourceId, String tableName, DavsUser actor) {
        if ("MYSQL".equals(sourceType)) {
            if (tableName == null || tableName.isBlank()) {
                throw DavsException.withMessage(
                        ErrorCode.ERR_VIZ_01,
                        "Vui lòng chọn bảng MySQL trước khi chạy Data Pipeline.",
                        List.of()
                );
            }
            SqlExecuteResponse res = sqlExecutionService.executeSql(
                    new SqlExecuteRequest("MYSQL", sourceId, tableName, "SELECT * FROM `" + tableName + "` LIMIT 1000"),
                    actor
            );
            return new LoadedSource(
                    tableName,
                    res.columns() != null ? res.columns() : List.of(),
                    res.rows() != null ? res.rows() : List.of()
            );
        }

        WorkbookDatasetDto dataset = workbookService.getFullWorkbookDataset(sourceId, actor);
        List<SqlColumnSchemaDto> cols = dataset.columnSchemas() != null
                ? dataset.columnSchemas().stream()
                .map(c -> new SqlColumnSchemaDto(c.name(), c.dataType(), true))
                .toList()
                : List.of();
        return new LoadedSource(
                dataset.name() != null ? dataset.name() : "Dataset",
                cols,
                dataset.rows() != null ? dataset.rows() : List.of()
        );
    }

    private DataPipelineRow requireAccessiblePipeline(UUID id, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        DataPipelineRow row = pipelineDao.findById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(row.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        return row;
    }

    private DataPipelineDto toDto(DataPipelineRow row) {
        return new DataPipelineDto(
                row.id(),
                row.name(),
                row.description(),
                row.sourceType(),
                row.sourceId(),
                row.tableName(),
                readSteps(row.stepsJson()),
                row.cleanWorkbookId(),
                row.ownerId(),
                row.createdAt(),
                row.updatedAt()
        );
    }

    private static String normalizeSourceType(String raw) {
        String upper = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_SOURCE_TYPES.contains(upper)) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "sourceType không hợp lệ (chỉ chấp nhận WORKBOOK hoặc MYSQL).",
                    List.of()
            );
        }
        return upper;
    }

    private static Set<String> detectNumericColumns(List<SqlColumnSchemaDto> cols, List<Map<String, Object>> rows) {
        Set<String> result = new LinkedHashSet<>();
        for (SqlColumnSchemaDto col : cols) {
            String dt = col.dataType() != null ? col.dataType().toUpperCase(Locale.ROOT) : "";
            if (dt.contains("NUM") || dt.contains("INT") || dt.contains("DEC")
                    || dt.contains("FLOAT") || dt.contains("DOUBLE") || dt.contains("REAL")) {
                result.add(col.name());
            } else {
                int nonNull = 0;
                int numHits = 0;
                for (Map<String, Object> r : rows) {
                    Object v = r.get(col.name());
                    if (!isNullish(v)) {
                        nonNull++;
                        if (tryParseDouble(v) != null) {
                            numHits++;
                        }
                    }
                }
                if (nonNull > 0 && (double) numHits / nonNull >= 0.8) {
                    result.add(col.name());
                }
            }
        }
        return result;
    }

    private static Map<String, Double> computeFillValues(
            List<Map<String, Object>> rows,
            Set<String> numericCols,
            String strategy
    ) {
        Map<String, Double> result = new HashMap<>();
        for (String col : numericCols) {
            List<Double> vals = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                Double n = tryParseDouble(r.get(col));
                if (n != null) {
                    vals.add(n);
                }
            }
            if (vals.isEmpty()) {
                result.put(col, 0.0);
                continue;
            }
            if ("FILL_MEDIAN".equals(strategy)) {
                Collections.sort(vals);
                double med = vals.get(vals.size() / 2);
                result.put(col, Math.round(med * 100.0) / 100.0);
            } else {
                double sum = 0.0;
                for (double v : vals) {
                    sum += v;
                }
                result.put(col, Math.round((sum / vals.size()) * 100.0) / 100.0);
            }
        }
        return result;
    }

    private static Map<String, double[]> computeIqrBounds(
            List<Map<String, Object>> rows,
            Set<String> numericCols,
            double multiplier
    ) {
        Map<String, double[]> bounds = new HashMap<>();
        for (String col : numericCols) {
            List<Double> vals = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                Double n = tryParseDouble(r.get(col));
                if (n != null) {
                    vals.add(n);
                }
            }
            if (vals.size() < 4) {
                continue;
            }
            Collections.sort(vals);
            double q1 = quantile(vals, 0.25);
            double q3 = quantile(vals, 0.75);
            double iqr = q3 - q1;
            if (iqr > 0) {
                bounds.put(col, new double[] { q1 - multiplier * iqr, q3 + multiplier * iqr });
            }
        }
        return bounds;
    }

    private static double quantile(List<Double> sorted, double q) {
        double pos = (sorted.size() - 1) * q;
        int base = (int) Math.floor(pos);
        double rest = pos - base;
        if (base + 1 < sorted.size()) {
            return sorted.get(base) + rest * (sorted.get(base + 1) - sorted.get(base));
        }
        return sorted.get(base);
    }

    private static boolean isNullish(Object val) {
        if (val == null) {
            return true;
        }
        if (val instanceof Double d && (Double.isNaN(d) || Double.isInfinite(d))) {
            return true;
        }
        String s = String.valueOf(val).trim().toLowerCase(Locale.ROOT);
        return s.isEmpty() || "null".equals(s) || "na".equals(s) || "n/a".equals(s) || "nan".equals(s);
    }

    private static Double tryParseDouble(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof Number num) {
            double d = num.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        String cleaned = String.valueOf(val).trim().replace(",", "");
        if (cleaned.isEmpty()) {
            return null;
        }
        try {
            double d = Double.parseDouble(cleaned);
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static double toDouble(Object val, double fallback) {
        Double d = tryParseDouble(val);
        return d != null ? d : fallback;
    }

    private static String toTitleCase(String input) {
        String[] parts = input.split(" ");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) {
                sb.append(' ');
            }
            String p = parts[i];
            if (!p.isEmpty()) {
                sb.append(Character.toUpperCase(p.charAt(0)));
                if (p.length() > 1) {
                    sb.append(p.substring(1).toLowerCase(Locale.ROOT));
                }
            }
        }
        return sb.toString();
    }

    private static String writeJson(Object val, String fallback) {
        try {
            return JSON.writeValueAsString(val);
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static List<PipelineStepConfigDto> readSteps(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(json, new TypeReference<List<PipelineStepConfigDto>>() {
            });
        } catch (Exception ex) {
            return List.of();
        }
    }
}
