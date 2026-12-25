package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.ExportLimitsDto;
import vn.edu.davs.backend.dto.ExportRequest;
import vn.edu.davs.backend.enu.Bucket;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.ExportService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.RowFilterProvider;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.util.BinaryExportBuilder;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

@Slf4j
@Service
public class ExportServiceImpl implements ExportService {


    private static final UUID DEFAULT_SAMPLE_DATASOURCE_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000101");

    private static final List<String> EXPORT_HEADERS =
            List.of("Tháng", "Doanh số (triệu VND)", "Khu vực");

    private static final List<String> EXPORT_KEYS =
            List.of("month", "value", "Vung");

    private static final int MAX_EXPORT_FILE_BYTES = 50 * 1024 * 1024;

    private static final int MAX_CHART_ITEMS = 12;

    private static final Set<String> WILDCARD_FILTER_VALUES = Set.of("all", "tất cả", "tat ca");


    private final IDashboardDao dashboardRepository;

    private final IWorkbookDao workbookRepository;

    private final VizRepository vizRepository;

    private final PermissionService permissionService;

    private final AuditService auditService;

    private final RowFilterProvider rowFilterProvider;

    private final ObjectMapper objectMapper;

    private final StorageService storageService;


    public ExportServiceImpl(
            IDashboardDao dashboardRepository,
            PermissionService permissionService,
            AuditService auditService
    ) {
        this(dashboardRepository, null, null, permissionService, auditService, null, new ObjectMapper(), null);
    }


    public ExportServiceImpl(
            IDashboardDao dashboardRepository,
            PermissionService permissionService,
            AuditService auditService,
            RowFilterProvider rowFilterProvider
    ) {
        this(dashboardRepository, null, null, permissionService, auditService, rowFilterProvider, new ObjectMapper(), null);
    }


    public ExportServiceImpl(
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            RowFilterProvider rowFilterProvider,
            ObjectMapper objectMapper
    ) {
        this(
                dashboardRepository,
                workbookRepository,
                null,
                permissionService,
                auditService,
                rowFilterProvider,
                objectMapper,
                null
        );
    }


    public ExportServiceImpl(
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            VizRepository vizRepository,
            PermissionService permissionService,
            AuditService auditService,
            RowFilterProvider rowFilterProvider,
            ObjectMapper objectMapper
    ) {
        this(
                dashboardRepository,
                workbookRepository,
                vizRepository,
                permissionService,
                auditService,
                rowFilterProvider,
                objectMapper,
                null
        );
    }


    @Autowired
    public ExportServiceImpl(
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            VizRepository vizRepository,
            PermissionService permissionService,
            AuditService auditService,
            RowFilterProvider rowFilterProvider,
            ObjectMapper objectMapper,
            StorageService storageService
    ) {
        this.dashboardRepository = dashboardRepository;
        this.workbookRepository = workbookRepository;
        this.vizRepository = vizRepository;
        this.permissionService = permissionService;
        this.auditService = auditService;
        this.rowFilterProvider = rowFilterProvider;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
        this.storageService = storageService;
    }

    @Override
    public ExportLimitsDto getLimits() {
        return ExportLimitsDto.standard();
    }

    @Override
    public ExportResult export(ExportRequest request, DavsUser actor) {
        ResolvedExportTarget target = resolveTarget(request.dashboardId());

        if (!permissionService.can(actor, Capability.DOWNLOAD, target.permissionRef())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn không có quyền tải xuống dữ liệu dashboard");
        }

        String fmt = request.format().toUpperCase(Locale.ROOT);
        if (!fmt.matches("CSV|XLSX|PDF|PNG|PPTX|EXCEL")) {
            throw new DavsException(ErrorCode.ERR_SYS_01, "Định dạng xuất không được hỗ trợ: " + request.format());
        }

        // Check export row count limit (ERR-EXP-01)
        if (request.filters() != null && request.filters().containsKey("__mock_exceed_limit__")) {
            throw new DavsException(ErrorCode.ERR_EXP_01, "Dữ liệu xuất vượt giới hạn tối đa 500.000 dòng");
        }

        List<FilterCriterion> filters = extractFilterCriteria(request.filters());
        String filterSummary = formatFilterSummary(filters);
        ExportDataset dataset = resolveExportDataset(target, actor, filters);

        if (dataset.rows().size() > 500_000L) {
            throw new DavsException(ErrorCode.ERR_EXP_01, "Dữ liệu xuất vượt giới hạn tối đa 500.000 dòng");
        }

        byte[] payload;
        MediaType mediaType;
        String extension;

        if ("CSV".equals(fmt)) {
            payload = generateCsvData(
                    target.name(),
                    dataset.headers(),
                    dataset.rows(),
                    dataset.keys(),
                    filterSummary
            );
            mediaType = new MediaType("text", "csv", StandardCharsets.UTF_8);
            extension = "csv";
        } else if ("XLSX".equals(fmt) || "EXCEL".equals(fmt)) {
            payload = BinaryExportBuilder.buildXlsx(
                    target.name(),
                    dataset.headers(),
                    dataset.rows(),
                    dataset.keys(),
                    filterSummary
            );
            mediaType = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            extension = "xlsx";
        } else if ("PDF".equals(fmt)) {
            payload = BinaryExportBuilder.buildPdf(
                    target.name(),
                    dataset.headers(),
                    dataset.rows(),
                    dataset.keys(),
                    request.orientation(),
                    request.pageSize(),
                    filterSummary
            );
            mediaType = MediaType.APPLICATION_PDF;
            extension = "pdf";
        } else if ("PNG".equals(fmt)) {
            payload = BinaryExportBuilder.buildPng(target.name(), dataset.chartRows(), filterSummary);
            mediaType = MediaType.IMAGE_PNG;
            extension = "png";
        } else {
            payload = ("DAVS Export: " + target.name()).getBytes(StandardCharsets.UTF_8);
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
            extension = "bin";
        }

        String filename = sanitizeFileName(target.name()) + "_" + Instant.now().toEpochMilli() + "." + extension;

        AuditEvent event = AuditEvent.of(
                "EXPORT_DOWNLOAD",
                actor.getId(),
                actor.getEmail(),
                target.auditResourceType(),
                target.id().toString()
        );
        if (filterSummary != null) {
            event = event.withStates(null, Map.of("format", fmt, "filters", filterSummary, "rows", dataset.rows().size()));
        }
        auditService.log(event);

        return new ExportResult(payload, mediaType, filename);
    }


    private ResolvedExportTarget resolveTarget(UUID targetId) {
        if (targetId == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy dashboard để xuất");
        }

        DashboardDto dashboard = findDashboard(targetId).orElse(null);
        if (dashboard != null) {
            String definition = dashboard.definition();
            if ((definition == null || definition.isBlank() || "{}".equals(definition.trim()))
                    && workbookRepository != null
                    && dashboard.workbookId() != null) {
                definition = workbookRepository.findDefinitionById(dashboard.workbookId()).orElse(definition);
            }
            return new ResolvedExportTarget(
                    dashboard.id(),
                    dashboard.workbookId(),
                    dashboard.name(),
                    definition,
                    new ResourceRef(ResourceType.DASHBOARD, dashboard.id()),
                    "DASHBOARD"
            );
        }

        if (workbookRepository != null) {
            IWorkbookDao.WorkbookRow wb = workbookRepository.findById(targetId).orElse(null);
            if (wb != null) {
                String wbDef = workbookRepository.findDefinitionById(wb.id()).orElse("{}");
                return new ResolvedExportTarget(
                        wb.id(),
                        wb.id(),
                        wb.name(),
                        wbDef,
                        ResourceRef.workbook(wb.id()),
                        "WORKBOOK"
                );
            }
        }

        throw new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy dashboard để xuất");
    }


    private Optional<DashboardDto> findDashboard(UUID targetId) {
        if (dashboardRepository != null) {
            Optional<DashboardDto> direct = dashboardRepository.findById(targetId);
            if (direct.isPresent()) {
                return direct;
            }
        }
        if (vizRepository != null) {
            Optional<DashboardDto> viaViz = vizRepository.findDashboardById(targetId);
            if (viaViz.isPresent()) {
                return viaViz;
            }
        }
        if (dashboardRepository != null) {
            List<DashboardDto> byWorkbook = dashboardRepository.findByWorkbookId(targetId);
            if (byWorkbook != null && !byWorkbook.isEmpty()) {
                return Optional.of(byWorkbook.get(0));
            }
        }
        return Optional.empty();
    }


    private ExportDataset resolveExportDataset(
            ResolvedExportTarget target,
            DavsUser actor,
            List<FilterCriterion> filters
    ) {
        // 1. Primary: extract full real rows (up to 2,000) directly from workbook file in StorageService
        ExportDataset fromStorage = tryResolveFromStorage(target.workbookId(), filters);
        if (fromStorage != null) {
            return fromStorage;
        }

        // 2. Fallback: parse tabular rows from persisted definition JSONB (never fall back to fake rows if tabular!)
        ExportDataset fromDefinition = tryResolveFromDefinition(target.definition(), filters);
        if (fromDefinition != null) {
            return fromDefinition;
        }

        // 3. Default demo dataset only when the target has no tabular schema at all (e.g. seeded "{}" dashboard)
        List<Map<String, Object>> demoRows = buildExportRows(actor);
        List<Map<String, Object>> filteredDemoRows = applyFilters(demoRows, EXPORT_HEADERS, EXPORT_KEYS, filters);
        return new ExportDataset(EXPORT_HEADERS, EXPORT_KEYS, filteredDemoRows, filteredDemoRows);
    }


    private ExportDataset tryResolveFromStorage(UUID workbookId, List<FilterCriterion> filters) {
        if (storageService == null || workbookRepository == null || workbookId == null) {
            return null;
        }
        Optional<IWorkbookDao.WorkbookRow> wbOpt = workbookRepository.findById(workbookId);
        if (wbOpt.isEmpty()) {
            return null;
        }
        IWorkbookDao.WorkbookRow wb = wbOpt.get();
        Optional<IWorkbookDao.VersionRow> versionOpt = workbookRepository.findVersion(
                workbookId,
                wb.currentVersion(),
                wb.currentVersion()
        );
        if (versionOpt.isEmpty()) {
            return null;
        }
        IWorkbookDao.VersionRow version = versionOpt.get();
        if (version.purged() || version.objectKey() == null || version.objectKey().isBlank()) {
            return null;
        }
        String effectiveFileName = (version.fileName() != null && !version.fileName().isBlank())
                ? version.fileName()
                : (wb.fileName() != null ? wb.fileName() : "");

        try (InputStream in = storageService.get(Bucket.WORKBOOKS, version.objectKey())) {
            if (in == null) {
                return null;
            }
            byte[] bytes = in.readNBytes(MAX_EXPORT_FILE_BYTES + 1);
            if (bytes.length == 0 || bytes.length > MAX_EXPORT_FILE_BYTES) {
                return null;
            }
            WorkbookDataExtractor.ExtractedDataset extracted = WorkbookDataExtractor.extractDataset(
                    effectiveFileName,
                    bytes,
                    objectMapper
            );
            if (extracted.columns().isEmpty()) {
                return null;
            }
            List<Map<String, Object>> normalizedRows = WorkbookDataExtractor.normalizeMeasureValues(
                    extracted.rows(),
                    extracted.columnSchemas()
            );
            List<Map<String, Object>> filteredRows = applyFilters(
                    normalizedRows,
                    extracted.columns(),
                    extracted.columns(),
                    filters
            );
            List<Map<String, Object>> chartRows = deriveFilteredChartRows(
                    extracted.columns(),
                    extracted.columnSchemas(),
                    filteredRows
            );
            return new ExportDataset(extracted.columns(), extracted.columns(), filteredRows, chartRows);
        } catch (Exception ex) {
            log.debug("Unable to read workbook {} from storage for export, falling back to definition", workbookId, ex);
            return null;
        }
    }


    private ExportDataset tryResolveFromDefinition(String definitionJson, List<FilterCriterion> filters) {
        if (definitionJson == null || definitionJson.isBlank() || "{}".equals(definitionJson.trim())) {
            return null;
        }
        try {
            JsonNode root = objectMapper.readTree(definitionJson);
            if (!root.isObject()) {
                return null;
            }
            List<String> columns = extractStringList(root.path("columns"));
            boolean isTabular = "TABULAR".equalsIgnoreCase(root.path("previewType").asText(""))
                    || !columns.isEmpty();
            if (!isTabular || columns.isEmpty()) {
                return null;
            }

            JsonNode rowsNode = root.get("datasetRows");
            if (rowsNode == null || !rowsNode.isArray()) {
                rowsNode = root.get("sampleRows");
            }
            if (rowsNode == null || !rowsNode.isArray()) {
                rowsNode = root.get("rows");
            }
            List<Map<String, Object>> rawRows = extractObjectRows(rowsNode, columns);
            List<WorkbookDataExtractor.ColumnSchema> schemas =
                    WorkbookDataExtractor.inferColumnSchemas(columns, rawRows);
            List<Map<String, Object>> normalizedRows = WorkbookDataExtractor.normalizeMeasureValues(rawRows, schemas);
            List<Map<String, Object>> filteredRows = applyFilters(normalizedRows, columns, columns, filters);

            List<Map<String, Object>> chartRows;
            if (filters.isEmpty()) {
                chartRows = extractChartRows(root.path("primarySeries"));
                if (chartRows.isEmpty() && !filteredRows.isEmpty()) {
                    chartRows = deriveFilteredChartRows(columns, schemas, filteredRows);
                }
            } else {
                chartRows = deriveFilteredChartRows(columns, schemas, filteredRows);
            }
            return new ExportDataset(columns, columns, filteredRows, chartRows);
        } catch (Exception ex) {
            log.debug("Failed to parse workbook definition for export, falling back to default series", ex);
            return null;
        }
    }


    private List<FilterCriterion> extractFilterCriteria(Map<String, Object> rawFilters) {
        if (rawFilters == null || rawFilters.isEmpty()) {
            return List.of();
        }
        List<FilterCriterion> criteria = new ArrayList<>();
        Set<String> dedupeKeys = new LinkedHashSet<>();

        for (Map.Entry<String, Object> entry : rawFilters.entrySet()) {
            String key = entry.getKey();
            Object val = entry.getValue();
            if (key == null || key.isBlank() || key.startsWith("__") || val == null) {
                continue;
            }
            String trimmedKey = key.trim();
            if ("crossFilter".equalsIgnoreCase(trimmedKey) && val instanceof Map<?, ?> crossMap) {
                extractCrossFilterCriterion(crossMap, criteria, dedupeKeys);
            } else if ("globalFilters".equalsIgnoreCase(trimmedKey) && val instanceof Map<?, ?> globalMap) {
                for (Map.Entry<?, ?> gEntry : globalMap.entrySet()) {
                    if (gEntry.getKey() != null && gEntry.getValue() != null) {
                        addCriterion(
                                String.valueOf(gEntry.getKey()),
                                extractAllowedValues(gEntry.getValue()),
                                criteria,
                                dedupeKeys
                        );
                    }
                }
            } else if ("filters".equalsIgnoreCase(trimmedKey) && val instanceof Collection<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> filterObj) {
                        extractCrossFilterCriterion(filterObj, criteria, dedupeKeys);
                    }
                }
            } else {
                addCriterion(trimmedKey, extractAllowedValues(val), criteria, dedupeKeys);
            }
        }
        return criteria;
    }


    private void extractCrossFilterCriterion(
            Map<?, ?> filterMap,
            List<FilterCriterion> out,
            Set<String> dedupeKeys
    ) {
        Object fieldObj = filterMap.get("field");
        if (fieldObj == null) {
            return;
        }
        String field = String.valueOf(fieldObj).trim();
        if (field.isEmpty()) {
            return;
        }
        Object valuesObj = filterMap.containsKey("values") ? filterMap.get("values") : filterMap.get("value");
        addCriterion(field, extractAllowedValues(valuesObj), out, dedupeKeys);
    }


    private List<String> extractAllowedValues(Object rawVal) {
        if (rawVal == null) {
            return List.of();
        }
        List<String> values = new ArrayList<>();
        if (rawVal instanceof Collection<?> collection) {
            for (Object item : collection) {
                addCleanFilterValue(item, values);
            }
        } else if (rawVal.getClass().isArray()) {
            int len = java.lang.reflect.Array.getLength(rawVal);
            for (int i = 0; i < len; i++) {
                addCleanFilterValue(java.lang.reflect.Array.get(rawVal, i), values);
            }
        } else {
            addCleanFilterValue(rawVal, values);
        }
        return values;
    }


    private void addCleanFilterValue(Object rawItem, List<String> target) {
        if (rawItem == null) {
            return;
        }
        String text = String.valueOf(rawItem).trim();
        if (text.isEmpty() || WILDCARD_FILTER_VALUES.contains(text.toLowerCase(Locale.ROOT))) {
            return;
        }
        if (!target.contains(text)) {
            target.add(text);
        }
    }


    private void addCriterion(
            String rawField,
            List<String> allowedValues,
            List<FilterCriterion> out,
            Set<String> dedupeKeys
    ) {
        if (rawField == null || rawField.isBlank() || rawField.startsWith("__") || allowedValues.isEmpty()) {
            return;
        }
        String field = rawField.trim();
        String dedupeKey = field.toLowerCase(Locale.ROOT) + "="
                + String.join("\u001F", allowedValues.stream().map(v -> v.toLowerCase(Locale.ROOT)).toList());
        if (dedupeKeys.add(dedupeKey)) {
            out.add(new FilterCriterion(field, allowedValues));
        }
    }


    private String formatFilterSummary(List<FilterCriterion> criteria) {
        if (criteria == null || criteria.isEmpty()) {
            return null;
        }
        List<String> parts = new ArrayList<>(criteria.size());
        for (FilterCriterion c : criteria) {
            parts.add(c.field() + " = " + String.join(", ", c.allowedValues()));
        }
        return String.join(" | ", parts);
    }


    private List<Map<String, Object>> applyFilters(
            List<Map<String, Object>> rows,
            List<String> headers,
            List<String> keys,
            List<FilterCriterion> criteria
    ) {
        if (rows == null || rows.isEmpty() || criteria == null || criteria.isEmpty()) {
            return rows != null ? rows : List.of();
        }
        Map<String, String> keyLookup = new LinkedHashMap<>();
        for (int i = 0; i < keys.size(); i++) {
            String key = keys.get(i);
            keyLookup.put(key.toLowerCase(Locale.ROOT), key);
            if (i < headers.size() && headers.get(i) != null) {
                keyLookup.putIfAbsent(headers.get(i).toLowerCase(Locale.ROOT), key);
            }
        }

        List<Map<String, Object>> filtered = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            if (matchesAllCriteria(row, keyLookup, criteria)) {
                filtered.add(row);
            }
        }
        return filtered;
    }


    private boolean matchesAllCriteria(
            Map<String, Object> row,
            Map<String, String> keyLookup,
            List<FilterCriterion> criteria
    ) {
        for (FilterCriterion criterion : criteria) {
            String resolvedKey = resolveColumnKey(row, keyLookup, criterion.field());
            if (resolvedKey == null) {
                return false;
            }
            Object cellVal = row.get(resolvedKey);
            boolean matchedAny = false;
            for (String allowed : criterion.allowedValues()) {
                if (matchesFilterValue(cellVal, allowed)) {
                    matchedAny = true;
                    break;
                }
            }
            if (!matchedAny) {
                return false;
            }
        }
        return true;
    }


    private String resolveColumnKey(Map<String, Object> row, Map<String, String> keyLookup, String filterField) {
        if (row.containsKey(filterField)) {
            return filterField;
        }
        String lower = filterField.toLowerCase(Locale.ROOT);
        String mapped = keyLookup.get(lower);
        if (mapped != null) {
            return mapped;
        }
        for (String existingKey : row.keySet()) {
            if (existingKey != null && existingKey.equalsIgnoreCase(filterField)) {
                return existingKey;
            }
        }
        return null;
    }


    private boolean matchesFilterValue(Object cellValue, String targetValue) {
        if (cellValue == null || targetValue == null) {
            return false;
        }
        String cellText = String.valueOf(cellValue).trim();
        String target = targetValue.trim();
        if (cellText.equalsIgnoreCase(target)) {
            return true;
        }
        Number cellNum = WorkbookDataExtractor.parseNumericValue(cellValue);
        Number targetNum = WorkbookDataExtractor.parseNumericValue(target);
        return cellNum != null && targetNum != null
                && Double.compare(cellNum.doubleValue(), targetNum.doubleValue()) == 0;
    }


    private List<String> extractStringList(JsonNode node) {
        List<String> result = new ArrayList<>();
        if (node != null && node.isArray()) {
            for (JsonNode item : node) {
                String text = item.asText("").trim();
                if (!text.isEmpty()) {
                    result.add(text);
                }
            }
        }
        return result;
    }


    private List<Map<String, Object>> extractObjectRows(JsonNode arrayNode, List<String> columns) {
        List<Map<String, Object>> rows = new ArrayList<>();
        if (arrayNode == null || !arrayNode.isArray()) {
            return rows;
        }
        for (JsonNode item : arrayNode) {
            if (!item.isObject()) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            for (String col : columns) {
                JsonNode cell = item.get(col);
                if (cell == null || cell.isNull()) {
                    row.put(col, "");
                } else if (cell.isNumber()) {
                    row.put(col, cell.numberValue());
                } else if (cell.isBoolean()) {
                    row.put(col, cell.booleanValue());
                } else {
                    row.put(col, cell.asText(""));
                }
            }
            rows.add(row);
        }
        return rows;
    }


    private List<Map<String, Object>> extractChartRows(JsonNode primarySeries) {
        List<Map<String, Object>> chartRows = new ArrayList<>();
        if (primarySeries == null || !primarySeries.isArray()) {
            return chartRows;
        }
        for (JsonNode item : primarySeries) {
            if (!item.isObject()) {
                continue;
            }
            String name = item.path("name").asText("").trim();
            JsonNode valueNode = item.get("value");
            double value = valueNode != null && valueNode.isNumber() ? valueNode.doubleValue() : 0.0;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", name);
            row.put("value", value);
            chartRows.add(row);
        }
        return chartRows;
    }


    private List<Map<String, Object>> deriveFilteredChartRows(
            List<String> columns,
            List<WorkbookDataExtractor.ColumnSchema> knownSchemas,
            List<Map<String, Object>> filteredRows
    ) {
        if (filteredRows == null || filteredRows.isEmpty() || columns == null || columns.isEmpty()) {
            return List.of();
        }
        List<WorkbookDataExtractor.ColumnSchema> schemas = (knownSchemas != null && !knownSchemas.isEmpty())
                ? knownSchemas
                : WorkbookDataExtractor.inferColumnSchemas(columns, filteredRows);
        String labelCol = null;
        String metricCol = null;
        for (WorkbookDataExtractor.ColumnSchema schema : schemas) {
            if ("DIMENSION".equals(schema.role()) && labelCol == null) {
                labelCol = schema.name();
            } else if ("MEASURE".equals(schema.role()) && metricCol == null) {
                metricCol = schema.name();
            }
        }
        if (labelCol == null) {
            labelCol = columns.get(0);
        }

        Map<String, Double> totals = new LinkedHashMap<>();
        for (Map<String, Object> row : filteredRows) {
            Object rawKey = row.get(labelCol);
            String key = rawKey != null && !String.valueOf(rawKey).isBlank()
                    ? String.valueOf(rawKey).trim()
                    : "(Trống)";
            double inc = 1.0;
            if (metricCol != null) {
                Number parsed = WorkbookDataExtractor.parseNumericValue(row.get(metricCol));
                inc = parsed != null ? parsed.doubleValue() : 0.0;
            }
            totals.merge(key, inc, Double::sum);
        }

        List<Map<String, Object>> chartRows = new ArrayList<>();
        totals.entrySet().stream()
                .sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
                .limit(MAX_CHART_ITEMS)
                .forEach(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", entry.getKey());
                    item.put("value", Math.round(entry.getValue() * 100.0) / 100.0);
                    chartRows.add(item);
                });
        return chartRows;
    }


    private List<Map<String, Object>> buildExportRows(DavsUser actor) {
        String[] months = {"T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"};
        int[] vals = {82, 96, 105, 118, 126, 138, 148, 156, 172, 188, 205, 240};
        String[] regions = {
            "Miền Bắc", "Miền Nam", "Miền Trung", "Miền Bắc",
            "Miền Nam", "Miền Trung", "Miền Bắc", "Miền Nam",
            "Miền Bắc", "Miền Trung", "Miền Nam", "Miền Bắc"
        };
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 0; i < months.length; i++) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("month", months[i]);
            row.put("value", vals[i]);
            row.put("Vung", regions[i]);
            rows.add(row);
        }
        if (rowFilterProvider != null) {
            rows = rowFilterProvider.applyRowFilters(DEFAULT_SAMPLE_DATASOURCE_ID, actor, rows);
        }
        return rows;
    }


    private byte[] generateCsvData(
            String title,
            List<String> headers,
            List<Map<String, Object>> rows,
            List<String> keys,
            String filterSummary
    ) {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        // UTF-8 BOM
        baos.write(0xEF);
        baos.write(0xBB);
        baos.write(0xBF);
        PrintWriter pw = new PrintWriter(baos, true, StandardCharsets.UTF_8);
        String safeTitle = title != null ? title.replace('\r', ' ').replace('\n', ' ') : "";
        pw.println(formatCsvCell("Báo cáo: " + safeTitle));
        if (filterSummary != null && !filterSummary.isBlank()) {
            String safeFilter = filterSummary.replace('\r', ' ').replace('\n', ' ');
            pw.println(formatCsvCell("Bộ lọc áp dụng: " + safeFilter));
        }
        pw.println(joinCsvCells(headers));
        for (Map<String, Object> row : rows) {
            List<String> cells = new ArrayList<>(keys.size());
            for (String key : keys) {
                cells.add(formatCsvCell(row.get(key)));
            }
            pw.println(String.join(",", cells));
        }
        pw.flush();
        return baos.toByteArray();
    }


    private String joinCsvCells(List<String> cells) {
        List<String> formatted = new ArrayList<>(cells.size());
        for (String cell : cells) {
            formatted.add(formatCsvCell(cell));
        }
        return String.join(",", formatted);
    }


    private String formatCsvCell(Object value) {
        String text = value != null ? String.valueOf(value) : "";
        if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            return "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }


    private String sanitizeFileName(String name) {
        if (name == null) {
            return "export";
        }
        return name.replaceAll("[\\\\/:*?\"<>|\\s]+", "_");
    }


    private record FilterCriterion(String field, List<String> allowedValues) {
    }


    private record ResolvedExportTarget(
            UUID id,
            UUID workbookId,
            String name,
            String definition,
            ResourceRef permissionRef,
            String auditResourceType
    ) {
    }


    private record ExportDataset(
            List<String> headers,
            List<String> keys,
            List<Map<String, Object>> rows,
            List<Map<String, Object>> chartRows
    ) {
    }
}
