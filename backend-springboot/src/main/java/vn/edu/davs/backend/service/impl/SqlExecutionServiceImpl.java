package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.Normalizer;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.FieldErrorItem;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.ISqlQueryHistoryDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.SqlColumnSchemaDto;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto.ColumnSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.MySqlConnectionService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SqlExecutionService;
import vn.edu.davs.backend.service.SqlSafetyValidator;
import vn.edu.davs.backend.service.SqlSafetyValidator.SqlStatementType;
import vn.edu.davs.backend.service.SqlSafetyValidator.SqlValidationResult;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

/**
 * Executes validated SQL queries against either live MySQL connections or isolated
 * PostgreSQL temporary tables populated from uploaded Workbook datasets (Stage 4).
 */
@RequiredArgsConstructor
@Service
public class SqlExecutionServiceImpl implements SqlExecutionService {

    private static final Logger LOG = LoggerFactory.getLogger(SqlExecutionServiceImpl.class);

    private static final String WORKBOOK_TEMP_TABLE = "dataset";
    private static final int MAX_SELECT_ROWS = 1_000;
    private static final int MAX_WORKBOOK_SYNC_ROWS = 2_000;
    private static final int QUERY_TIMEOUT_SECONDS = 5;
    private static final Pattern SAFE_IDENTIFIER_PATTERN = Pattern.compile("^[a-zA-Z_][a-zA-Z0-9_]*$");
    private static final Pattern DML_TARGET_TABLE_PATTERN = Pattern.compile(
            "^(?:UPDATE|INSERT\\s+INTO|DELETE\\s+FROM)\\s+[`\"]?([a-zA-Z_][a-zA-Z0-9_]*)[`\"]?",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final ObjectMapper DEFINITION_MAPPER = new ObjectMapper();

    private final DataSource postgresDataSource;
    private final MySqlConnectionService mySqlConnectionService;
    private final WorkbookService workbookService;
    private final IWorkbookDao workbookDao;
    private final IProjectDao projectDao;
    private final ISqlQueryHistoryDao historyDao;
    private final PermissionService permissionService;
    private final SqlSafetyValidator safetyValidator;

    @Override
    @Transactional(readOnly = true)
    public List<SqlTableSchemaDto> getSchema(String sourceType, UUID sourceId, DavsUser actor) {
        String normalizedType = normalizeSourceType(sourceType);
        if ("MYSQL".equals(normalizedType)) {
            return mySqlConnectionService.inspectSchemas(sourceId, actor);
        }

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(sourceId, actor, true);
        return List.of(toWorkbookTableSchema(dataset));
    }

    @Override
    @Transactional
    public SqlExecuteResponse executeSql(SqlExecuteRequest request, DavsUser actor) {
        if (request == null || request.sourceId() == null) {
            throw new DavsException(ErrorCode.ERR_DAT_01);
        }
        String normalizedType = normalizeSourceType(request.sourceType());
        long startNs = System.nanoTime();

        SqlValidationResult validation;
        try {
            validation = safetyValidator.validateAndClassify(request.sql(), normalizedType);
        } catch (DavsException ex) {
            String status = ex.getErrorCode() == ErrorCode.ERR_PRJ_08 ? "BLOCKED" : "FAILED";
            recordHistorySafely(
                    actor.getId(),
                    normalizedType,
                    request.sourceId(),
                    "MYSQL".equals(normalizedType) ? request.sourceId() : null,
                    request.sql(),
                    "UNKNOWN",
                    0,
                    0,
                    elapsedMs(startNs),
                    status,
                    ex.getMessage()
            );
            throw ex;
        }

        try {
            SqlExecuteResponse response = "MYSQL".equals(normalizedType)
                    ? executeOnMySql(request, validation, actor, startNs)
                    : executeOnWorkbook(request, validation, actor, startNs);

            recordHistorySafely(
                    actor.getId(),
                    normalizedType,
                    request.sourceId(),
                    "MYSQL".equals(normalizedType) ? request.sourceId() : null,
                    validation.normalizedSql(),
                    response.statementType(),
                    response.totalRows(),
                    response.affectedRows(),
                    response.executionMs(),
                    "SUCCESS",
                    null
            );
            return response;
        } catch (DavsException ex) {
            String status = ex.getErrorCode() == ErrorCode.ERR_PRJ_08 ? "BLOCKED" : "FAILED";
            recordHistorySafely(
                    actor.getId(),
                    normalizedType,
                    request.sourceId(),
                    "MYSQL".equals(normalizedType) ? request.sourceId() : null,
                    validation.normalizedSql(),
                    validation.statementType().name(),
                    0,
                    0,
                    elapsedMs(startNs),
                    status,
                    ex.getMessage()
            );
            throw ex;
        }
    }

    @Override
    @Transactional
    public WorkbookDto saveAsDataset(SqlSaveAsDatasetRequest request, DavsUser actor) {
        if (request == null || request.name() == null || request.name().isBlank()) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }

        List<String> exportColumns;
        List<Map<String, Object>> exportRows;
        if (request.sourceId() != null
                && request.sourceType() != null
                && !request.sourceType().isBlank()
                && request.sql() != null
                && !request.sql().isBlank()) {
            SqlExecuteResponse executed = executeSql(
                    new SqlExecuteRequest(
                            request.sourceType(),
                            request.sourceId(),
                            request.tableName(),
                            request.sql()
                    ),
                    actor
            );
            exportColumns = executed.columns().stream().map(SqlColumnSchemaDto::name).toList();
            exportRows = executed.rows();
        } else {
            exportColumns = request.columns();
            exportRows = request.rows();
        }

        if (exportColumns == null || exportColumns.isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Không có cột dữ liệu để lưu thành dữ liệu sạch.",
                    List.of(new FieldErrorItem("columns", "Danh sách cột không được để trống"))
            );
        }

        UUID targetProjectId = resolveTargetProjectId(request.projectId());
        String cleanName = request.name().trim();
        String fileBaseName = cleanName.replaceAll("[/\\\\:*?\"<>|]+", "_").trim();
        if (fileBaseName.isEmpty()) {
            fileBaseName = "sql_clean_dataset";
        }
        String fileName = fileBaseName.toLowerCase(Locale.ROOT).endsWith(".csv")
                ? fileBaseName
                : fileBaseName + ".csv";

        String csvContent = toCsvString(exportColumns, exportRows != null ? exportRows : List.of());
        byte[] bom = new byte[]{(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};
        byte[] payloadBytes = csvContent.getBytes(StandardCharsets.UTF_8);
        byte[] csvBytesWithBom = new byte[bom.length + payloadBytes.length];
        System.arraycopy(bom, 0, csvBytesWithBom, 0, bom.length);
        System.arraycopy(payloadBytes, 0, csvBytesWithBom, bom.length, payloadBytes.length);

        String description = request.description() != null && !request.description().isBlank()
                ? request.description().trim()
                : "Dữ liệu sạch xuất từ SQL Query Workspace";
        boolean overwrite = Boolean.TRUE.equals(request.overwrite());
        MultipartFile filePart = new ByteArrayMultipartFile("file", fileName, "text/csv", csvBytesWithBom);

        return workbookService.uploadWorkbook(
                targetProjectId,
                cleanName,
                description,
                overwrite,
                "Lưu kết quả SQL Workspace",
                filePart,
                actor
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<SqlQueryHistoryDto> listHistory(DavsUser actor, int limit) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        return historyDao.listRecentByUser(actor.getId(), limit);
    }

    private SqlExecuteResponse executeOnMySql(
            SqlExecuteRequest request,
            SqlValidationResult validation,
            DavsUser actor,
            long startNs
    ) {
        try (Connection conn = mySqlConnectionService.openSavedConnection(request.sourceId(), actor);
             Statement stmt = conn.createStatement()) {
            stmt.setQueryTimeout(QUERY_TIMEOUT_SECONDS);
            stmt.setMaxRows(MAX_SELECT_ROWS);

            if (validation.statementType() == SqlStatementType.SELECT) {
                String boundedSql = safetyValidator.applySelectRowLimit(validation.normalizedSql(), MAX_SELECT_ROWS);
                QueryTabularResult result = runSelectStatement(stmt, boundedSql, Map.of());
                long ms = elapsedMs(startNs);
                return new SqlExecuteResponse(
                        validation.statementType().name(),
                        result.columns(),
                        result.rows(),
                        result.rows().size(),
                        0,
                        ms,
                        List.of(),
                        "Thực thi truy vấn thành công (" + result.rows().size() + " dòng)."
                );
            }

            int affected = stmt.executeUpdate(validation.normalizedSql());
            QueryTabularResult refreshedTable = QueryTabularResult.empty();
            String refreshTarget = resolveRefreshTargetTable(request.tableName(), validation.normalizedSql());
            if (refreshTarget != null) {
                refreshedTable = runSelectStatement(stmt, "SELECT * FROM `" + refreshTarget + "` LIMIT 200", Map.of());
            }
            List<SqlTableSchemaDto> updatedSchema = mySqlConnectionService.inspectSchemas(request.sourceId(), actor);
            long ms = elapsedMs(startNs);
            return new SqlExecuteResponse(
                    validation.statementType().name(),
                    refreshedTable.columns(),
                    refreshedTable.rows(),
                    refreshedTable.rows().size(),
                    affected,
                    ms,
                    updatedSchema,
                    "Đã cập nhật dữ liệu MySQL (" + affected + " dòng bị ảnh hưởng)."
            );
        } catch (SQLException ex) {
            throw translateQueryException(ex);
        }
    }

    private SqlExecuteResponse executeOnWorkbook(
            SqlExecuteRequest request,
            SqlValidationResult validation,
            DavsUser actor,
            long startNs
    ) {
        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(request.sourceId(), actor, true);
        if (validation.statementType() != SqlStatementType.SELECT) {
            requireWorkbookWritePermission(request.sourceId(), actor);
        }

        List<ColumnMapping> mappings = buildColumnMappings(dataset.columnSchemas());
        if (mappings.isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Workbook này chưa có cột dữ liệu dạng bảng để chạy SQL.",
                    List.of(new FieldErrorItem("sourceId", "Workbook chưa có dữ liệu bảng"))
            );
        }

        Map<String, String> sqlNameToDisplayName = new LinkedHashMap<>();
        for (ColumnMapping m : mappings) {
            sqlNameToDisplayName.put(m.sqlName(), m.displayName());
        }

        String adaptedSql = adaptSqlForPostgresTempTable(validation.normalizedSql(), mappings);

        try (Connection conn = postgresDataSource.getConnection()) {
            boolean originalAutoCommit = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                createAndPopulateTempTable(conn, mappings, dataset.rows());

                try (Statement stmt = conn.createStatement()) {
                    stmt.setQueryTimeout(QUERY_TIMEOUT_SECONDS);
                    stmt.setMaxRows(MAX_SELECT_ROWS);

                    if (validation.statementType() == SqlStatementType.SELECT) {
                        String boundedSql = safetyValidator.applySelectRowLimit(adaptedSql, MAX_SELECT_ROWS);
                        QueryTabularResult result = runSelectStatement(stmt, boundedSql, sqlNameToDisplayName);
                        conn.commit();
                        long ms = elapsedMs(startNs);
                        return new SqlExecuteResponse(
                                validation.statementType().name(),
                                result.columns(),
                                result.rows(),
                                result.rows().size(),
                                0,
                                ms,
                                List.of(toWorkbookTableSchema(dataset)),
                                "Thực thi truy vấn thành công (" + result.rows().size() + " dòng)."
                        );
                    }

                    int affected = stmt.executeUpdate(adaptedSql);
                    QueryTabularResult fullUpdated = runSelectStatement(
                            stmt,
                            "SELECT * FROM " + WORKBOOK_TEMP_TABLE + " LIMIT " + MAX_WORKBOOK_SYNC_ROWS,
                            sqlNameToDisplayName
                    );
                    conn.commit();

                    persistUpdatedWorkbookRows(dataset, fullUpdated.rows());
                    WorkbookDatasetDto refreshed = workbookService.getWorkbookDataset(request.sourceId(), actor, true);
                    long ms = elapsedMs(startNs);
                    return new SqlExecuteResponse(
                            validation.statementType().name(),
                            fullUpdated.columns(),
                            fullUpdated.rows(),
                            fullUpdated.rows().size(),
                            affected,
                            ms,
                            List.of(toWorkbookTableSchema(refreshed)),
                            "Đã cập nhật bảng dữ liệu (" + affected + " dòng bị ảnh hưởng)."
                    );
                }
            } catch (Exception ex) {
                try {
                    conn.rollback();
                } catch (SQLException ignored) {
                    // Best-effort rollback on failed SQL statement
                }
                if (ex instanceof SQLException sqlEx) {
                    throw translateQueryException(sqlEx);
                }
                if (ex instanceof DavsException davsEx) {
                    throw davsEx;
                }
                throw DavsException.withMessage(
                        ErrorCode.ERR_VIZ_01,
                        "Lỗi thực thi SQL trên dữ liệu bảng: " + ex.getMessage(),
                        List.of(new FieldErrorItem("sql", ex.getMessage()))
                );
            } finally {
                try {
                    conn.setAutoCommit(originalAutoCommit);
                } catch (SQLException ignored) {
                    // Restore autoCommit best-effort
                }
            }
        } catch (SQLException ex) {
            throw translateQueryException(ex);
        }
    }

    private void requireWorkbookWritePermission(UUID workbookId, DavsUser actor) {
        IWorkbookDao.WorkbookRow row = workbookDao.findById(workbookId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
        if (actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (row.ownerId() != null && row.ownerId().equals(actor.getId()))) {
            return;
        }
        if (permissionService != null
                && permissionService.can(actor, Capability.SAVE, ResourceRef.workbook(workbookId))) {
            return;
        }
        throw new DavsException(ErrorCode.ERR_PRJ_03);
    }

    private void createAndPopulateTempTable(
            Connection conn,
            List<ColumnMapping> mappings,
            List<Map<String, Object>> rows
    ) throws SQLException {
        StringBuilder createSql = new StringBuilder("CREATE TEMP TABLE " + WORKBOOK_TEMP_TABLE + " (");
        for (int i = 0; i < mappings.size(); i++) {
            if (i > 0) {
                createSql.append(", ");
            }
            ColumnMapping col = mappings.get(i);
            createSql.append('"').append(col.sqlName()).append("\" ").append(col.pgSqlType());
        }
        createSql.append(") ON COMMIT DROP");

        try (Statement ddl = conn.createStatement()) {
            ddl.execute(createSql.toString());
        }

        if (rows == null || rows.isEmpty()) {
            return;
        }

        StringBuilder insertSql = new StringBuilder("INSERT INTO " + WORKBOOK_TEMP_TABLE + " (");
        StringBuilder placeholders = new StringBuilder();
        for (int i = 0; i < mappings.size(); i++) {
            if (i > 0) {
                insertSql.append(", ");
                placeholders.append(", ");
            }
            insertSql.append('"').append(mappings.get(i).sqlName()).append('"');
            placeholders.append('?');
        }
        insertSql.append(") VALUES (").append(placeholders).append(')');

        try (PreparedStatement ps = conn.prepareStatement(insertSql.toString())) {
            int count = 0;
            for (Map<String, Object> row : rows) {
                if (count >= MAX_WORKBOOK_SYNC_ROWS) {
                    break;
                }
                for (int i = 0; i < mappings.size(); i++) {
                    ColumnMapping col = mappings.get(i);
                    Object rawVal = row != null ? row.get(col.displayName()) : null;
                    bindParameter(ps, i + 1, col, rawVal);
                }
                ps.addBatch();
                count++;
                if (count % 250 == 0) {
                    ps.executeBatch();
                }
            }
            ps.executeBatch();
        }
    }

    private static void bindParameter(
            PreparedStatement ps,
            int paramIdx,
            ColumnMapping col,
            Object rawVal
    ) throws SQLException {
        if (rawVal == null) {
            ps.setNull(paramIdx, col.jdbcSqlType());
            return;
        }
        if ("DOUBLE PRECISION".equals(col.pgSqlType())) {
            if (rawVal instanceof Number num) {
                ps.setDouble(paramIdx, num.doubleValue());
                return;
            }
            String text = rawVal.toString().trim();
            if (text.isEmpty()) {
                ps.setNull(paramIdx, Types.DOUBLE);
                return;
            }
            try {
                ps.setDouble(paramIdx, Double.parseDouble(text.replace(",", "")));
            } catch (NumberFormatException ex) {
                ps.setNull(paramIdx, Types.DOUBLE);
            }
            return;
        }
        if ("BOOLEAN".equals(col.pgSqlType())) {
            if (rawVal instanceof Boolean boolVal) {
                ps.setBoolean(paramIdx, boolVal);
            } else {
                ps.setBoolean(paramIdx, Boolean.parseBoolean(rawVal.toString().trim()));
            }
            return;
        }
        ps.setString(paramIdx, rawVal.toString());
    }

    private QueryTabularResult runSelectStatement(
            Statement stmt,
            String sql,
            Map<String, String> sqlNameToDisplayName
    ) throws SQLException {
        try (ResultSet rs = stmt.executeQuery(sql)) {
            ResultSetMetaData meta = rs.getMetaData();
            int colCount = meta.getColumnCount();
            List<SqlColumnSchemaDto> columns = new ArrayList<>(colCount);
            List<String> keys = new ArrayList<>(colCount);

            for (int i = 1; i <= colCount; i++) {
                String label = meta.getColumnLabel(i);
                if (label == null || label.isBlank()) {
                    label = meta.getColumnName(i);
                }
                String displayKey = sqlNameToDisplayName.getOrDefault(label.toLowerCase(Locale.ROOT), label);
                String typeName = meta.getColumnTypeName(i);
                boolean nullable = meta.isNullable(i) != ResultSetMetaData.columnNoNulls;
                columns.add(new SqlColumnSchemaDto(
                        displayKey,
                        typeName != null ? typeName.toUpperCase(Locale.ROOT) : "TEXT",
                        nullable
                ));
                keys.add(displayKey);
            }

            List<Map<String, Object>> rows = new ArrayList<>();
            while (rs.next() && rows.size() < MAX_SELECT_ROWS) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 1; i <= colCount; i++) {
                    Object value = rs.getObject(i);
                    row.put(keys.get(i - 1), value);
                }
                rows.add(row);
            }
            return new QueryTabularResult(columns, rows);
        }
    }

    private void persistUpdatedWorkbookRows(WorkbookDatasetDto original, List<Map<String, Object>> updatedRows) {
        List<String> orderedCols = original.columnSchemas().stream()
                .map(ColumnSchemaDto::name)
                .toList();
        String csvPayload = toCsvString(orderedCols, updatedRows);
        String effectiveFileName = original.fileName() != null && !original.fileName().isBlank()
                ? (original.fileName().toLowerCase(Locale.ROOT).endsWith(".csv")
                        ? original.fileName()
                        : original.fileName() + ".csv")
                : "sql_dataset.csv";
        byte[] csvBytes = csvPayload.getBytes(StandardCharsets.UTF_8);
        String baseJson = WorkbookDataExtractor.buildDefinitionJson(
                effectiveFileName,
                csvBytes,
                csvBytes.length,
                DEFINITION_MAPPER
        );
        String enrichedJson = baseJson;
        try {
            JsonNode parsed = DEFINITION_MAPPER.readTree(baseJson);
            if (parsed instanceof ObjectNode obj) {
                obj.set("datasetRows", DEFINITION_MAPPER.valueToTree(updatedRows));
                obj.put("totalRows", updatedRows.size());
                obj.put("sqlModified", true);
                enrichedJson = DEFINITION_MAPPER.writeValueAsString(obj);
            }
        } catch (Exception ex) {
            LOG.debug("Could not embed datasetRows into definition JSON: {}", ex.getMessage());
        }
        workbookDao.updateDefinitionJson(original.workbookId(), enrichedJson);
    }

    private static String toCsvString(List<String> columns, List<Map<String, Object>> rows) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < columns.size(); i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(escapeCsvCell(columns.get(i)));
        }
        sb.append('\n');
        for (Map<String, Object> row : rows) {
            for (int i = 0; i < columns.size(); i++) {
                if (i > 0) {
                    sb.append(',');
                }
                Object val = row != null ? row.get(columns.get(i)) : null;
                sb.append(escapeCsvCell(val != null ? String.valueOf(val) : ""));
            }
            sb.append('\n');
        }
        return sb.toString();
    }

    private static String escapeCsvCell(String value) {
        if (value == null) {
            return "";
        }
        if (value.contains(",") || value.contains("\"") || value.contains("\n") || value.contains("\r")) {
            return "\"" + value.replace("\"", "\"\"") + "\"";
        }
        return value;
    }

    static List<ColumnMapping> buildColumnMappings(List<ColumnSchemaDto> schemas) {
        if (schemas == null || schemas.isEmpty()) {
            return List.of();
        }
        Set<String> usedSqlNames = new LinkedHashSet<>();
        List<ColumnMapping> mappings = new ArrayList<>(schemas.size());
        for (ColumnSchemaDto schema : schemas) {
            String displayName = schema.name();
            String sqlName = toSafeSqlColumnName(displayName, usedSqlNames);
            String upperType = schema.dataType() != null ? schema.dataType().toUpperCase(Locale.ROOT) : "STRING";
            String pgType;
            int jdbcType;
            if ("NUMBER".equals(upperType)) {
                pgType = "DOUBLE PRECISION";
                jdbcType = Types.DOUBLE;
            } else if ("BOOLEAN".equals(upperType)) {
                pgType = "BOOLEAN";
                jdbcType = Types.BOOLEAN;
            } else {
                pgType = "TEXT";
                jdbcType = Types.VARCHAR;
            }
            mappings.add(new ColumnMapping(displayName, sqlName, pgType, jdbcType));
        }
        return mappings;
    }

    static String adaptSqlForPostgresTempTable(String sql, List<ColumnMapping> mappings) {
        Map<String, String> exactLowerMap = new LinkedHashMap<>();
        for (ColumnMapping m : mappings) {
            exactLowerMap.put(m.displayName().toLowerCase(Locale.ROOT), m.sqlName());
        }

        StringBuilder sb = new StringBuilder(sql.length());
        int len = sql.length();
        int i = 0;
        while (i < len) {
            char c = sql.charAt(i);
            if (c == '\'') {
                int end = findEndOfSingleQuote(sql, i);
                sb.append(sql, i, end);
                i = end;
                continue;
            }
            if (c == '`' || c == '"') {
                int end = findEndOfIdentifierQuote(sql, i, c);
                String ident = sql.substring(i + 1, end);
                String mapped = exactLowerMap.getOrDefault(ident.toLowerCase(Locale.ROOT), ident);
                sb.append('"').append(mapped.replace("\"", "\"\"")).append('"');
                i = end + 1;
                continue;
            }
            sb.append(c);
            i++;
        }
        return sb.toString();
    }

    private static int findEndOfSingleQuote(String sql, int startIdx) {
        int i = startIdx + 1;
        int len = sql.length();
        while (i < len) {
            char c = sql.charAt(i);
            char next = i + 1 < len ? sql.charAt(i + 1) : '\0';
            if (c == '\\' && next != '\0') {
                i += 2;
                continue;
            }
            if (c == '\'' && next == '\'') {
                i += 2;
                continue;
            }
            if (c == '\'') {
                return i + 1;
            }
            i++;
        }
        return len;
    }

    private static int findEndOfIdentifierQuote(String sql, int startIdx, char quoteChar) {
        int i = startIdx + 1;
        int len = sql.length();
        while (i < len) {
            char c = sql.charAt(i);
            char next = i + 1 < len ? sql.charAt(i + 1) : '\0';
            if (c == quoteChar && next == quoteChar) {
                i += 2;
                continue;
            }
            if (c == quoteChar) {
                return i;
            }
            i++;
        }
        return len - 1;
    }

    private static String resolveRefreshTargetTable(String requestedTable, String normalizedSql) {
        if (requestedTable != null && SAFE_IDENTIFIER_PATTERN.matcher(requestedTable.trim()).matches()) {
            return requestedTable.trim();
        }
        if (normalizedSql != null) {
            java.util.regex.Matcher matcher = DML_TARGET_TABLE_PATTERN.matcher(normalizedSql.trim());
            if (matcher.find()) {
                return matcher.group(1);
            }
        }
        return null;
    }

    private static String toSafeSqlColumnName(String raw, Set<String> usedSqlNames) {
        String source = raw == null ? "col" : raw.trim().replace('đ', 'd').replace('Đ', 'D');
        String ascii = DIACRITICS_PATTERN.matcher(Normalizer.normalize(source, Normalizer.Form.NFD)).replaceAll("");
        String base = ascii.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]+", "_");
        base = base.replaceAll("^_+|_+$", "");
        if (base.isEmpty() || Character.isDigit(base.charAt(0))) {
            base = "col_" + base;
        }
        String candidate = base;
        int suffix = 2;
        while (!usedSqlNames.add(candidate)) {
            candidate = base + "_" + suffix;
            suffix++;
        }
        return candidate;
    }

    private static SqlTableSchemaDto toWorkbookTableSchema(WorkbookDatasetDto dataset) {
        List<SqlColumnSchemaDto> cols = dataset.columnSchemas().stream()
                .map(c -> new SqlColumnSchemaDto(c.name(), c.dataType(), true))
                .toList();
        return new SqlTableSchemaDto(WORKBOOK_TEMP_TABLE, dataset.totalRows(), cols);
    }

    private static String normalizeSourceType(String rawType) {
        if (rawType == null || rawType.isBlank()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Loại nguồn dữ liệu phải là WORKBOOK hoặc MYSQL.",
                    List.of(new FieldErrorItem("sourceType", "WORKBOOK hoặc MYSQL"))
            );
        }
        String upper = rawType.trim().toUpperCase(Locale.ROOT);
        if (!"WORKBOOK".equals(upper) && !"MYSQL".equals(upper)) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Loại nguồn dữ liệu phải là WORKBOOK hoặc MYSQL.",
                    List.of(new FieldErrorItem("sourceType", "WORKBOOK hoặc MYSQL"))
            );
        }
        return upper;
    }

    private static DavsException translateQueryException(SQLException ex) {
        String detail = ex.getMessage() != null ? ex.getMessage() : "Lỗi cú pháp SQL";
        return DavsException.withMessage(
                ErrorCode.ERR_VIZ_01,
                "Lỗi thực thi câu lệnh SQL: " + detail,
                List.of(new FieldErrorItem("sql", detail))
        );
    }

    private void recordHistorySafely(
            UUID userId,
            String sourceType,
            UUID sourceId,
            UUID connectionId,
            String sqlText,
            String statementType,
            int rowCount,
            int affectedRows,
            long executionMs,
            String status,
            String errorMessage
    ) {
        try {
            historyDao.insertHistory(
                    userId,
                    sourceType,
                    sourceId,
                    connectionId,
                    sqlText,
                    statementType,
                    rowCount,
                    affectedRows,
                    executionMs,
                    status,
                    errorMessage
            );
        } catch (Exception ex) {
            LOG.debug("Skipping sql_query_history insert: {}", ex.getMessage());
        }
    }

    private static long elapsedMs(long startNs) {
        return Math.max(1L, (System.nanoTime() - startNs) / 1_000_000L);
    }

    private UUID resolveTargetProjectId(UUID requestedProjectId) {
        if (requestedProjectId != null) {
            return requestedProjectId;
        }
        List<ProjectDto> active = projectDao.listActiveProjects();
        return active.stream()
                .filter(ProjectDto::isDefault)
                .map(ProjectDto::id)
                .findFirst()
                .orElseGet(() -> active.stream()
                        .map(ProjectDto::id)
                        .findFirst()
                        .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02)));
    }

    private static final class ByteArrayMultipartFile implements MultipartFile {

        private final String name;
        private final String originalFilename;
        private final String contentType;
        private final byte[] content;

        private ByteArrayMultipartFile(String name, String originalFilename, String contentType, byte[] content) {
            this.name = name;
            this.originalFilename = originalFilename;
            this.contentType = contentType;
            this.content = content != null ? content : new byte[0];
        }

        @Override
        public String getName() {
            return name;
        }

        @Override
        public String getOriginalFilename() {
            return originalFilename;
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return content.length == 0;
        }

        @Override
        public long getSize() {
            return content.length;
        }

        @Override
        public byte[] getBytes() {
            return content.clone();
        }

        @Override
        public InputStream getInputStream() {
            return new ByteArrayInputStream(content);
        }

        @Override
        public void transferTo(File dest) throws IOException {
            Files.write(dest.toPath(), content);
        }
    }

    record ColumnMapping(String displayName, String sqlName, String pgSqlType, int jdbcSqlType) {
    }

    private record QueryTabularResult(List<SqlColumnSchemaDto> columns, List<Map<String, Object>> rows) {
        static QueryTabularResult empty() {
            return new QueryTabularResult(List.of(), List.of());
        }
    }
}
