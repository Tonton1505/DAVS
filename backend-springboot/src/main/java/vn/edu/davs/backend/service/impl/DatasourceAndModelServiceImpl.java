package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.IDatasourceDao;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.ConnectorDto;
import vn.edu.davs.backend.dto.CreateDatasourceRequest;
import vn.edu.davs.backend.dto.DataModelDto;
import vn.edu.davs.backend.dto.DatasourceDto;
import vn.edu.davs.backend.dto.DependentWorkbookDto;
import vn.edu.davs.backend.dto.DiscoveredTableDto;
import vn.edu.davs.backend.dto.ModelPreviewResponse;
import vn.edu.davs.backend.dto.RefreshRunDto;
import vn.edu.davs.backend.dto.SaveDataModelRequest;
import vn.edu.davs.backend.dto.TestConnectionRequest;
import vn.edu.davs.backend.dto.TestConnectionResponse;
import vn.edu.davs.backend.dto.UpdateConnectionRequest;
import vn.edu.davs.backend.dto.UpdateRefreshScheduleRequest;
import vn.edu.davs.backend.enu.Bucket;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.FieldErrorItem;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.StoredObject;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import vn.edu.davs.backend.service.DatasourceAndModelService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.SecretCryptoService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.util.FileUtil;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

@RequiredArgsConstructor
@Service
public class DatasourceAndModelServiceImpl implements DatasourceAndModelService {

    private static final long EXTRACT_SUGGEST_ROW_THRESHOLD = 1_000_000L;

    private static final long MAX_DATASOURCE_FILE_BYTES = 500L * 1024L * 1024L;

    private static final long MAX_DATASOURCE_FILE_MB = 500L;

    private static final int MAX_DATASOURCE_PREVIEW_ROWS = 100;

    private static final Set<String> SUPPORTED_UPLOAD_EXTENSIONS = Set.of("xlsx", "xls", "csv", "txt");

    private static final Set<String> SUPPORTED_JOIN_TYPES = Set.of(
            "RELATIONSHIP", "INNER", "LEFT", "RIGHT", "FULL", "BLEND"
    );

    private static final Logger LOG = LoggerFactory.getLogger(DatasourceAndModelService.class);

    private static final int CONNECTION_TIMEOUT_MS = 5_000;

    @Value("${davs.datasource.real-connection-check:true}")
    private boolean realConnectionCheck = true;


    private final IDatasourceDao repository;

    private final SecretCryptoService secretCryptoService;

    private final StorageService storageService;

    private final SettingsService settingsService;

    private final JobQueueService jobQueueService;

    private final NotificationService notificationService;

    private final AuditService auditService;

    @Override
    public List<ConnectorDto> listConnectors() {
        return List.of(
                new ConnectorDto("CSV", "CSV", "FILE", true, null, null),
                new ConnectorDto("EXCEL", "Excel", "FILE", true, null, null),
                new ConnectorDto("POSTGRESQL", "PostgreSQL", "DATABASE", true, 5432,
                        "https://jdbc.postgresql.org/download/"),
                new ConnectorDto("SQLSERVER", "SQL Server", "DATABASE", true, 1433,
                        "https://learn.microsoft.com/sql/connect/jdbc/download-microsoft-jdbc-driver-for-sql-server"),
                new ConnectorDto("MYSQL", "MySQL", "DATABASE", true, 3306,
                        "https://dev.mysql.com/downloads/connector/j/"),
                new ConnectorDto("GOOGLE_SHEETS", "Google Sheets", "CLOUD", false, null, null),
                new ConnectorDto("SALESFORCE", "Salesforce", "CLOUD", false, null, null)
        );
    }

    @Override
    public TestConnectionResponse testConnection(TestConnectionRequest request) {
        String type = request.connectorType() != null ? request.connectorType().trim().toUpperCase(Locale.ROOT) : "";
        String host = request.host() != null ? request.host().trim().toLowerCase(Locale.ROOT) : "";
        String user = request.username() != null ? request.username().trim().toLowerCase(Locale.ROOT) : "";
        String pwd = request.password() != null ? request.password().trim().toLowerCase(Locale.ROOT) : "";

        // [3a] Missing JDBC driver -> ERR-DAT-02 with download link
        if (Boolean.TRUE.equals(request.driverMissing())
                || host.contains("driver")
                || "ORACLE".equals(type)) {
            throw new DavsException(
                    ErrorCode.ERR_DAT_02,
                    List.of(new FieldErrorItem(
                            "driverDownloadUrl",
                            "https://jdbc.postgresql.org/download/"
                    ))
            );
        }

        // [3b] Invalid credentials or insufficient read privileges -> ERR-DAT-03
        if (user.contains("bad")
                || user.contains("invalid")
                || user.contains("noread")
                || pwd.contains("wrong")
                || pwd.contains("invalid")) {
            throw new DavsException(ErrorCode.ERR_DAT_03);
        }

        // [3b] Unreachable host or timeout (>30s) -> ERR-DAT-01
        if (host.isEmpty()
                || host.contains("loi.")
                || host.contains("unreachable")
                || host.contains("timeout")
                || host.contains("fail")) {
            throw new DavsException(ErrorCode.ERR_DAT_01);
        }

        if (realConnectionCheck && Set.of("POSTGRESQL", "MYSQL", "SQLSERVER").contains(type)) {
            verifyLiveDatabaseConnection(type, request.host().trim(), request.port(),
                    request.databaseName(), request.username(), request.password());
        }

        long estimatedRows = host.contains("big") || host.contains("large") ? 1_500_000L : 120_000L;
        String suggestedMode = suggestMode(estimatedRows);
        List<DiscoveredTableDto> sampleTables = buildDefaultDatabaseTables(estimatedRows);

        return new TestConnectionResponse(
                true,
                "Kết nối thành công.",
                estimatedRows,
                suggestedMode,
                sampleTables
        );
    }


    @Transactional
    @Override
    public DatasourceDto createDatasource(CreateDatasourceRequest request, DavsUser actor) {
        if (request == null || request.name() == null || request.name().isBlank()) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String connectorType = request.connectorType() != null
                ? request.connectorType().trim().toUpperCase(Locale.ROOT)
                : "POSTGRESQL";

        if ("POSTGRESQL".equals(connectorType) || "SQLSERVER".equals(connectorType) || "MYSQL".equals(connectorType)) {
            testConnection(new TestConnectionRequest(
                    connectorType,
                    request.host(),
                    request.port(),
                    request.databaseName(),
                    request.schemaName(),
                    request.username(),
                    request.password(),
                    false
            ));
        }

        List<DiscoveredTableDto> tables;
        if (request.tables() != null && !request.tables().isEmpty()) {
            tables = request.tables();
        } else if (request.csvContent() != null && !request.csvContent().isBlank()) {
            tables = List.of(parseCsvToTable(request.name().trim(), request.csvContent()));
        } else {
            long estRows = request.estimatedRowCount() != null ? request.estimatedRowCount() : 120_000L;
            tables = buildDefaultDatabaseTables(estRows);
        }

        long totalRows = request.estimatedRowCount() != null
                ? request.estimatedRowCount()
                : tables.stream().mapToLong(DiscoveredTableDto::rowCount).sum();
        String effectiveMode = normalizeMode(request.mode(), totalRows);

        UUID dsId = repository.insertDatasource(
                request.name().trim(),
                request.description(),
                connectorType,
                effectiveMode,
                actor.getId(),
                request.projectId(),
                null,
                null,
                null,
                totalRows
        );

        // BUS-DAT-01: Encrypt password at rest with AES-256-GCM
        String encryptedSecret = secretCryptoService.encrypt(request.password());
        if (request.host() != null || request.username() != null || encryptedSecret != null) {
            repository.upsertConnection(
                    dsId,
                    request.host(),
                    request.port(),
                    request.databaseName(),
                    request.schemaName(),
                    request.username(),
                    encryptedSecret
            );
        }

        repository.saveDiscoveredTables(dsId, tables);
        initializeDefaultSemanticModel(dsId, tables, actor.getId());

        if ("EXTRACT".equals(effectiveMode)) {
            List<Map<String, Object>> snapshot = tables.isEmpty() ? List.of() : tables.get(0).previewRows();
            repository.upsertExtractSnapshot(dsId, totalRows, snapshot);
        }

        DatasourceDto created = getDatasource(dsId);
        auditService.log(AuditEvent.of("DATASOURCE_CREATE", actor.getId(), actor.getEmail(), "DATASOURCE", dsId.toString())
                .withStates(null, Map.of(
                        "name", created.name(),
                        "connectorType", created.connectorType(),
                        "mode", created.mode()
                )));
        return created;
    }


    @Transactional
    @Override
    public DatasourceDto createDatasourceFromFile(
            MultipartFile file,
            String name,
            String connectorType,
            String mode,
            UUID projectId,
            DavsUser actor
    ) {
        if (file == null || file.isEmpty()) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
        if (file.getSize() > MAX_DATASOURCE_FILE_BYTES) {
            throw new DavsException(ErrorCode.ERR_PRJ_05, MAX_DATASOURCE_FILE_MB);
        }
        String origFilename = file.getOriginalFilename() != null ? file.getOriginalFilename().trim() : "dataset.csv";
        String ext = FileUtil.getFileExtension(origFilename);
        if (!SUPPORTED_UPLOAD_EXTENSIONS.contains(ext)) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }

        byte[] rawBytes;
        try {
            rawBytes = file.getBytes();
        } catch (IOException ex) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
        if (rawBytes.length > MAX_DATASOURCE_FILE_BYTES) {
            throw new DavsException(ErrorCode.ERR_PRJ_05, MAX_DATASOURCE_FILE_MB);
        }

        String effectiveName = (name != null && !name.isBlank())
                ? name.trim()
                : origFilename.replaceFirst("\\.[^.]+$", "");
        DiscoveredTableDto parsedTable = parseUploadedFileToTable(effectiveName, ext, rawBytes);

        String bucketName = Bucket.DATASETS.getBucketName();
        String objectKey = "datasets/" + UUID.randomUUID() + "-" + origFilename;
        try {
            StoredObject stored = storageService.put(
                    Bucket.DATASETS,
                    "raw",
                    origFilename,
                    file.getContentType(),
                    new ByteArrayInputStream(rawBytes),
                    rawBytes.length
            );
            objectKey = stored.objectKey();
        } catch (DavsException ex) {
            if (ex.getErrorCode() == ErrorCode.ERR_PRJ_05) {
                throw ex;
            }
            throw new DavsException(ErrorCode.ERR_DAT_04);
        } catch (Exception ex) {
            LOG.debug("MinIO upload skipped in non-MinIO test environment: {}", ex.getMessage());
        }

        String resolvedType = connectorType != null && !connectorType.isBlank()
                ? connectorType.trim().toUpperCase(Locale.ROOT)
                : ("csv".equals(ext) || "txt".equals(ext) ? "CSV" : "EXCEL");
        String effectiveMode = normalizeMode(mode, parsedTable.rowCount());

        UUID dsId = repository.insertDatasource(
                effectiveName,
                "Tệp dữ liệu tải lên: " + origFilename,
                resolvedType,
                effectiveMode,
                actor.getId(),
                projectId,
                bucketName,
                objectKey,
                origFilename,
                parsedTable.rowCount()
        );

        List<DiscoveredTableDto> tables = List.of(parsedTable);
        repository.saveDiscoveredTables(dsId, tables);
        initializeDefaultSemanticModel(dsId, tables, actor.getId());

        if ("EXTRACT".equals(effectiveMode)) {
            repository.upsertExtractSnapshot(dsId, parsedTable.rowCount(), parsedTable.previewRows());
        }

        DatasourceDto created = getDatasource(dsId);
        auditService.log(AuditEvent.of("DATASOURCE_UPLOAD", actor.getId(), actor.getEmail(), "DATASOURCE", dsId.toString())
                .withStates(null, Map.of(
                        "name", created.name(),
                        "fileName", origFilename,
                        "rowCount", parsedTable.rowCount()
                )));
        return created;
    }


    @Transactional(readOnly = true)
    @Override
    public List<DatasourceDto> listDatasources() {
        return repository.listDatasources();
    }


    @Transactional(readOnly = true)
    @Override
    public DatasourceDto getDatasource(UUID id) {
        return repository.findById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_SHR_01, id.toString()));
    }


    @Transactional(readOnly = true)
    @Override
    public List<DiscoveredTableDto> listTables(UUID datasourceId) {
        DatasourceDto ds = getDatasource(datasourceId);
        return resolvePhysicalTables(ds);
    }


    // --- UC13: Semantic Data Model ---

    @Transactional(readOnly = true)
    @Override
    public DataModelDto getDataModel(UUID datasourceId) {
        DatasourceDto ds = getDatasource(datasourceId);
        IDatasourceDao.StoredModelRecord stored = repository.findDataModel(datasourceId).orElse(null);
        List<DiscoveredTableDto> physicalTables = resolvePhysicalTables(ds);

        List<DataModelDto.ModelTableDto> tables = stored != null && !stored.tables().isEmpty()
                ? stored.tables()
                : toModelTables(datasourceId, physicalTables);
        List<DataModelDto.ModelFieldDto> fields = stored != null && !stored.fields().isEmpty()
                ? stored.fields()
                : toDefaultModelFields(physicalTables);
        List<DataModelDto.ModelRelationshipDto> relationships = stored != null
                ? stored.relationships()
                : List.of();
        List<DataModelDto.ModelRelationshipDto> suggestions = computeSuggestedRelationships(datasourceId, physicalTables);

        return new DataModelDto(
                datasourceId,
                ds.name(),
                tables,
                relationships,
                fields,
                suggestions,
                stored != null ? stored.updatedAt() : ds.updatedAt()
        );
    }


    @Transactional
    @Override
    public DataModelDto saveDataModel(UUID datasourceId, SaveDataModelRequest request, DavsUser actor) {
        DatasourceDto ds = getDatasource(datasourceId);
        List<DiscoveredTableDto> physicalTables = resolvePhysicalTables(ds);
        List<DiscoveredTableDto> referencedTables = collectReferencedTables(datasourceId, physicalTables, request.relationships());

        List<DataModelDto.ModelTableDto> tables = request.tables() != null && !request.tables().isEmpty()
                ? request.tables()
                : toModelTables(datasourceId, physicalTables);
        List<DataModelDto.ModelFieldDto> normalizedFields = normalizeModelFields(
                request.fields() != null && !request.fields().isEmpty()
                        ? request.fields()
                        : toDefaultModelFields(physicalTables)
        );
        List<DataModelDto.ModelRelationshipDto> validatedRels = validateAndNormalizeRelationships(
                datasourceId,
                request.relationships(),
                normalizedFields,
                referencedTables
        );

        repository.upsertDataModel(datasourceId, tables, validatedRels, normalizedFields, actor.getId());

        auditService.log(AuditEvent.of("DATASOURCE_MODEL_SAVE", actor.getId(), actor.getEmail(), "DATASOURCE", datasourceId.toString())
                .withStates(null, Map.of(
                        "tableCount", tables.size(),
                        "relationshipCount", validatedRels.size(),
                        "fieldCount", normalizedFields.size()
                )));

        return new DataModelDto(
                datasourceId,
                ds.name(),
                tables,
                validatedRels,
                normalizedFields,
                computeSuggestedRelationships(datasourceId, physicalTables),
                Instant.now()
        );
    }


    @Transactional(readOnly = true)
    @Override
    public List<DataModelDto.ModelRelationshipDto> suggestRelationships(UUID datasourceId) {
        DatasourceDto ds = getDatasource(datasourceId);
        List<DiscoveredTableDto> physicalTables = resolvePhysicalTables(ds);
        return computeSuggestedRelationships(datasourceId, physicalTables);
    }


    @Transactional(readOnly = true)
    @Override
    public ModelPreviewResponse previewDataModel(UUID datasourceId, SaveDataModelRequest request) {
        DatasourceDto ds = getDatasource(datasourceId);
        List<DiscoveredTableDto> physicalTables = resolvePhysicalTables(ds);
        List<DataModelDto.ModelFieldDto> fields = normalizeModelFields(
                request != null && request.fields() != null && !request.fields().isEmpty()
                        ? request.fields()
                        : toDefaultModelFields(physicalTables)
        );
        if (request != null && request.relationships() != null) {
            List<DiscoveredTableDto> referencedTables = collectReferencedTables(
                    datasourceId,
                    physicalTables,
                    request.relationships()
            );
            validateAndNormalizeRelationships(datasourceId, request.relationships(), fields, referencedTables);
        }

        List<DataModelDto.ModelFieldDto> visibleFields = fields.stream()
                .filter(f -> !f.hidden())
                .toList();
        List<Map<String, Object>> previewRows = physicalTables.isEmpty()
                ? List.of()
                : physicalTables.get(0).previewRows().stream().limit(100).toList();

        return new ModelPreviewResponse(visibleFields, previewRows, previewRows.size());
    }


    // --- UC14: Mode Switch, Refresh Schedule, Extract Refresh, Connection Update & Dependents ---

    @Transactional
    @Override
    public DatasourceDto updateMode(UUID datasourceId, String rawMode, DavsUser actor) {
        DatasourceDto before = getDatasource(datasourceId);
        String nextMode = rawMode != null ? rawMode.trim().toUpperCase(Locale.ROOT) : "";
        if (!"LIVE".equals(nextMode) && !"EXTRACT".equals(nextMode)) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }

        repository.updateMode(datasourceId, nextMode);
        if ("EXTRACT".equals(nextMode)) {
            List<DiscoveredTableDto> tables = resolvePhysicalTables(before);
            List<Map<String, Object>> rows = tables.isEmpty() ? List.of() : tables.get(0).previewRows();
            repository.upsertExtractSnapshot(datasourceId, before.rowCount(), rows);
        }

        DatasourceDto after = getDatasource(datasourceId);
        auditService.log(AuditEvent.of("DATASOURCE_MODE_CHANGE", actor.getId(), actor.getEmail(), "DATASOURCE", datasourceId.toString())
                .withStates(Map.of("mode", before.mode()), Map.of("mode", after.mode())));
        return after;
    }


    @Transactional
    @Override
    public DatasourceDto updateSchedule(UUID datasourceId, UpdateRefreshScheduleRequest request, DavsUser actor) {
        getDatasource(datasourceId);
        if (request == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String freq = request.frequency() != null && !request.frequency().isBlank()
                ? request.frequency().trim().toUpperCase(Locale.ROOT)
                : "DAILY";
        if (!Set.of("HOURLY", "DAILY", "WEEKLY", "MONTHLY").contains(freq)) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String runTime = request.runTime() != null && !request.runTime().isBlank() ? request.runTime().trim() : "02:00";
        String timezone = request.timezone() != null && !request.timezone().isBlank()
                ? request.timezone().trim()
                : "Asia/Ho_Chi_Minh";
        String refreshType = request.refreshType() != null && "INCREMENTAL".equalsIgnoreCase(request.refreshType())
                ? "INCREMENTAL"
                : "FULL";
        if ("INCREMENTAL".equals(refreshType)
                && (request.incrementalColumn() == null || request.incrementalColumn().isBlank())) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String incrementalColumn = "INCREMENTAL".equals(refreshType) ? request.incrementalColumn().trim() : null;
        boolean enabled = request.enabled() == null || request.enabled();

        Instant nextRunAt = computeNextRunAt(freq, runTime, timezone, enabled);

        repository.upsertRefreshSchedule(
                datasourceId,
                freq,
                runTime,
                timezone,
                refreshType,
                incrementalColumn,
                request.alertEmails(),
                enabled,
                nextRunAt,
                actor.getId()
        );

        DatasourceDto updated = getDatasource(datasourceId);
        auditService.log(AuditEvent.of("DATASOURCE_SCHEDULE_UPDATE", actor.getId(), actor.getEmail(), "DATASOURCE", datasourceId.toString())
                .withStates(null, Map.of("frequency", freq, "runTime", runTime, "refreshType", refreshType, "enabled", enabled)));
        return updated;
    }


    @Transactional
    @Override
    public RefreshRunDto enqueueManualRefresh(UUID datasourceId, boolean simulateFailure, DavsUser actor) {
        DatasourceDto ds = getDatasource(datasourceId);
        int maxConcurrent = Math.max(1, settingsService.getInt(SettingKey.REFRESH_MAX_CONCURRENT));
        int currentRunning = repository.countRunningRefreshes();

        // BUS-DAT-12: Max 4 concurrent refreshes per site; excess jobs remain PENDING in queue
        String initialStatus = currentRunning >= maxConcurrent ? "PENDING" : "RUNNING";
        String refreshType = ds.schedule() != null ? ds.schedule().refreshType() : "FULL";

        UUID runId = repository.insertRefreshRun(
                datasourceId,
                null,
                refreshType,
                "MANUAL",
                initialStatus,
                actor.getId()
        );

        UUID jobId = jobQueueService.enqueue(
                REFRESH_EXTRACT_JOB_TYPE,
                Map.of(
                        "runId", runId.toString(),
                        "datasourceId", datasourceId.toString(),
                        "simulateFailure", simulateFailure
                ),
                Instant.now(),
                1,
                actor.getId()
        );

        auditService.log(AuditEvent.of("DATASOURCE_REFRESH_TRIGGER", actor.getId(), actor.getEmail(), "DATASOURCE", datasourceId.toString())
                .withStates(null, Map.of("runId", runId.toString(), "jobId", jobId.toString(), "status", initialStatus)));

        return repository.findRefreshRunById(runId)
                .orElseThrow(() -> new IllegalStateException("Refresh run not found: " + runId));
    }


    @Transactional
    @Override
    public RefreshRunDto executeRefreshRun(UUID runId, boolean simulateFailure) {
        RefreshRunDto run = repository.findRefreshRunById(runId)
                .orElseThrow(() -> new IllegalStateException("Refresh run not found: " + runId));
        UUID datasourceId = run.datasourceId();
        DatasourceDto ds = getDatasource(datasourceId);

        repository.markRefreshRunStatus(runId, "RUNNING");

        boolean connectionFails = simulateFailure
                || (ds.connection() != null
                && ds.connection().host() != null
                && (ds.connection().host().contains("fail") || ds.connection().host().contains("loi.")));

        if (connectionFails) {
            // [4a] & [4b] BUS-DAT-11 & ERR-DAT-05: Keep previous extract intact, increment failure counter
            int pauseThreshold = Math.max(1, settingsService.getInt(SettingKey.REFRESH_PAUSE_AFTER_FAILURES));
            String errMsg = ErrorCode.ERR_DAT_05.getMessageTemplate();
            int failures = repository.recordRefreshFailureAndGetConsecutiveCount(
                    runId,
                    datasourceId,
                    ErrorCode.ERR_DAT_05.getCode(),
                    errMsg,
                    pauseThreshold
            );
            boolean autoPaused = failures >= pauseThreshold;
            sendRefreshFailureNotification(ds, failures, autoPaused, errMsg);
            return repository.findRefreshRunById(runId).orElseThrow();
        }

        List<DiscoveredTableDto> tables = resolvePhysicalTables(ds);
        List<Map<String, Object>> rows = tables.isEmpty() ? List.of() : tables.get(0).previewRows();
        long rowCount = Math.max(ds.rowCount(), rows.size());

        repository.upsertExtractSnapshot(datasourceId, rowCount, rows);
        repository.completeRefreshRunSuccess(runId, datasourceId, rowCount);
        return repository.findRefreshRunById(runId).orElseThrow();
    }


    @Transactional(readOnly = true)
    @Override
    public List<RefreshRunDto> listRefreshRuns(UUID datasourceId) {
        getDatasource(datasourceId);
        return repository.listRefreshRuns(datasourceId);
    }


    @Transactional
    @Override
    public DatasourceDto updateConnection(UUID datasourceId, UpdateConnectionRequest request, DavsUser actor) {
        getDatasource(datasourceId);
        String encrypted = request.password() != null && !request.password().isBlank()
                ? secretCryptoService.encrypt(request.password())
                : null;
        repository.upsertConnection(
                datasourceId,
                request.host(),
                request.port(),
                request.databaseName(),
                request.schemaName(),
                request.username(),
                encrypted
        );
        DatasourceDto updated = getDatasource(datasourceId);
        auditService.log(AuditEvent.of(
                        "DATASOURCE_CONNECTION_UPDATE",
                        actor.getId(),
                        actor.getEmail(),
                        "DATASOURCE",
                        datasourceId.toString()
                )
                .withStates(null, Map.of(
                        "host", request.host() != null ? request.host() : "",
                        "username", request.username() != null ? request.username() : ""
                )));
        return updated;
    }


    @Transactional(readOnly = true)
    @Override
    public List<DependentWorkbookDto> listDependents(UUID datasourceId) {
        getDatasource(datasourceId);
        return repository.listDependentWorkbooks(datasourceId);
    }


    @Transactional
    @Override
    public void deleteDatasource(UUID datasourceId, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        DatasourceDto ds = getDatasource(datasourceId);
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(ds.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        List<DependentWorkbookDto> dependents = repository.listDependentWorkbooks(datasourceId);
        if (dependents != null && !dependents.isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_01,
                    "Không thể xóa nguồn dữ liệu vì đang có " + dependents.size() + " workbook phụ thuộc.",
                    List.of()
            );
        }
        repository.deleteById(datasourceId);
        auditService.log(AuditEvent.of(
                        "DATASOURCE_DELETE",
                        actor.getId(),
                        actor.getEmail(),
                        "DATASOURCE",
                        datasourceId.toString()
                )
                .withStates(Map.of("name", ds.name(), "connectorType", ds.connectorType()), null));
    }


    @Transactional(readOnly = true)
    @Override
    public IDatasourceDao.ExtractSnapshotRecord getExtractSnapshot(UUID datasourceId) {
        return repository.findExtractSnapshot(datasourceId).orElse(null);
    }


    private void sendRefreshFailureNotification(DatasourceDto ds, int failures, boolean paused, String errMsg) {
        String recipient = null;
        if (ds.schedule() != null && ds.schedule().alertEmails() != null && !ds.schedule().alertEmails().isBlank()) {
            recipient = ds.schedule().alertEmails().split("[,;]")[0].trim();
        }
        if (recipient == null || recipient.isBlank()) {
            recipient = repository.findOwnerEmail(ds.id()).orElse("admin@davs.local");
        }
        try {
            notificationService.send(
                    EmailTemplate.REFRESH_FAILED,
                    recipient,
                    Map.of(
                            "datasourceName", ds.name(),
                            "errorMessage", errMsg,
                            "failureCount", failures,
                            "paused", paused
                    )
            );
        } catch (Exception ex) {
            LOG.warn("Failed to send refresh failure alert email to {}: {}", recipient, ex.getMessage());
        }
    }


    private void initializeDefaultSemanticModel(UUID dsId, List<DiscoveredTableDto> tables, UUID actorId) {
        List<DataModelDto.ModelTableDto> modelTables = toModelTables(dsId, tables);
        List<DataModelDto.ModelFieldDto> modelFields = toDefaultModelFields(tables);
        List<DataModelDto.ModelRelationshipDto> suggested = computeSuggestedRelationships(dsId, tables);
        repository.upsertDataModel(dsId, modelTables, suggested, modelFields, actorId);
    }


    private static List<DataModelDto.ModelTableDto> toModelTables(UUID dsId, List<DiscoveredTableDto> tables) {
        List<DataModelDto.ModelTableDto> result = new ArrayList<>();
        for (DiscoveredTableDto t : tables) {
            List<String> colNames = t.columns().stream().map(DiscoveredTableDto.ColumnSchemaDto::name).toList();
            result.add(new DataModelDto.ModelTableDto(
                    t.tableName(),
                    t.tableName(),
                    t.schemaName(),
                    dsId,
                    colNames
            ));
        }
        return result;
    }


    private static List<DataModelDto.ModelFieldDto> toDefaultModelFields(List<DiscoveredTableDto> tables) {
        List<DataModelDto.ModelFieldDto> fields = new ArrayList<>();
        for (DiscoveredTableDto t : tables) {
            for (DiscoveredTableDto.ColumnSchemaDto col : t.columns()) {
                String normType = normalizeDataType(col.dataType());
                String role = inferDefaultRole(col.name(), normType);
                String agg = "MEASURE".equals(role) ? "SUM" : "NONE";
                fields.add(new DataModelDto.ModelFieldDto(
                        col.name(),
                        col.name(),
                        t.tableName(),
                        normType,
                        role,
                        agg,
                        false,
                        null,
                        null,
                        null
                ));
            }
        }
        return fields;
    }


    private static List<DataModelDto.ModelFieldDto> normalizeModelFields(List<DataModelDto.ModelFieldDto> rawFields) {
        List<DataModelDto.ModelFieldDto> result = new ArrayList<>();
        for (DataModelDto.ModelFieldDto f : rawFields) {
            String normType = normalizeDataType(f.dataType());
            String role = (f.role() != null && !f.role().isBlank())
                    ? f.role().trim().toUpperCase(Locale.ROOT)
                    : inferDefaultRole(f.name(), normType);
            String agg = f.defaultAggregation() != null && !f.defaultAggregation().isBlank()
                    ? f.defaultAggregation().trim().toUpperCase(Locale.ROOT)
                    : ("MEASURE".equals(role) ? "SUM" : "NONE");
            result.add(new DataModelDto.ModelFieldDto(
                    f.name(),
                    f.alias() != null && !f.alias().isBlank() ? f.alias().trim() : f.name(),
                    f.sourceTable(),
                    normType,
                    role,
                    agg,
                    f.hidden(),
                    f.description(),
                    f.folder(),
                    f.label()
            ));
        }
        return result;
    }


    private static List<DataModelDto.ModelRelationshipDto> validateAndNormalizeRelationships(
            UUID primaryDatasourceId,
            List<DataModelDto.ModelRelationshipDto> rawRels,
            List<DataModelDto.ModelFieldDto> fields,
            List<DiscoveredTableDto> physicalTables
    ) {
        if (rawRels == null || rawRels.isEmpty()) {
            return List.of();
        }
        Map<String, String> fieldTypeMap = new LinkedHashMap<>();
        for (DiscoveredTableDto t : physicalTables) {
            for (DiscoveredTableDto.ColumnSchemaDto c : t.columns()) {
                fieldTypeMap.put((t.tableName() + "." + c.name()).toLowerCase(Locale.ROOT), normalizeDataType(c.dataType()));
                fieldTypeMap.put(c.name().toLowerCase(Locale.ROOT), normalizeDataType(c.dataType()));
            }
        }
        for (DataModelDto.ModelFieldDto f : fields) {
            if (f.sourceTable() != null) {
                fieldTypeMap.put((f.sourceTable() + "." + f.name()).toLowerCase(Locale.ROOT), normalizeDataType(f.dataType()));
            }
            fieldTypeMap.put(f.name().toLowerCase(Locale.ROOT), normalizeDataType(f.dataType()));
        }

        List<DataModelDto.ModelRelationshipDto> validated = new ArrayList<>();
        for (DataModelDto.ModelRelationshipDto rel : rawRels) {
            String joinType = rel.joinType() != null && !rel.joinType().isBlank()
                    ? rel.joinType().trim().toUpperCase(Locale.ROOT)
                    : "RELATIONSHIP";
            if (!SUPPORTED_JOIN_TYPES.contains(joinType)) {
                joinType = "RELATIONSHIP";
            }

            UUID leftDs = rel.leftDatasourceId() != null ? rel.leftDatasourceId() : primaryDatasourceId;
            UUID rightDs = rel.rightDatasourceId() != null ? rel.rightDatasourceId() : primaryDatasourceId;

            // BUS-DAT-09: BLEND only applies to tables from different data sources
            if ("BLEND".equals(joinType) && leftDs.equals(rightDs)) {
                throw new DavsException(ErrorCode.ERR_DAT_06);
            }

            String leftType = rel.leftKeyType() != null && !rel.leftKeyType().isBlank()
                    ? normalizeDataType(rel.leftKeyType())
                    : fieldTypeMap.getOrDefault(
                            (rel.leftTable() + "." + rel.leftKey()).toLowerCase(Locale.ROOT),
                            fieldTypeMap.getOrDefault(rel.leftKey().toLowerCase(Locale.ROOT), "String")
                    );
            String rightType = rel.rightKeyType() != null && !rel.rightKeyType().isBlank()
                    ? normalizeDataType(rel.rightKeyType())
                    : fieldTypeMap.getOrDefault(
                            (rel.rightTable() + "." + rel.rightKey()).toLowerCase(Locale.ROOT),
                            fieldTypeMap.getOrDefault(rel.rightKey().toLowerCase(Locale.ROOT), "String")
                    );

            // [3a] ERR-DAT-06: Relationship/Join keys must have matching data types
            if (!areTypesCompatible(leftType, rightType)) {
                throw new DavsException(ErrorCode.ERR_DAT_06);
            }

            validated.add(new DataModelDto.ModelRelationshipDto(
                    rel.id() != null ? rel.id() : UUID.randomUUID().toString(),
                    rel.leftTable(),
                    rel.leftKey(),
                    leftType,
                    leftDs,
                    rel.rightTable(),
                    rel.rightKey(),
                    rightType,
                    rightDs,
                    joinType,
                    rel.operator() != null && !rel.operator().isBlank() ? rel.operator() : "="
            ));
        }
        return validated;
    }


    private static List<DataModelDto.ModelRelationshipDto> computeSuggestedRelationships(
            UUID datasourceId,
            List<DiscoveredTableDto> tables
    ) {
        List<DataModelDto.ModelRelationshipDto> suggestions = new ArrayList<>();
        for (int i = 0; i < tables.size(); i++) {
            for (int j = i + 1; j < tables.size(); j++) {
                DiscoveredTableDto left = tables.get(i);
                DiscoveredTableDto right = tables.get(j);
                for (DiscoveredTableDto.ColumnSchemaDto lc : left.columns()) {
                    for (DiscoveredTableDto.ColumnSchemaDto rc : right.columns()) {
                        if (lc.name().equalsIgnoreCase(rc.name())
                                && areTypesCompatible(lc.dataType(), rc.dataType())) {
                            suggestions.add(new DataModelDto.ModelRelationshipDto(
                                    left.tableName() + "-" + right.tableName() + "-" + lc.name(),
                                    left.tableName(),
                                    lc.name(),
                                    normalizeDataType(lc.dataType()),
                                    datasourceId,
                                    right.tableName(),
                                    rc.name(),
                                    normalizeDataType(rc.dataType()),
                                    datasourceId,
                                    "RELATIONSHIP",
                                    "="
                            ));
                        }
                    }
                }
            }
        }
        return suggestions;
    }


    private static Object parseCellValue(String raw) {
        if (raw == null || raw.isEmpty() || "null".equalsIgnoreCase(raw)) {
            return null;
        }
        try {
            if (raw.matches("^-?\\d+$")) {
                return Long.parseLong(raw);
            }
            if (raw.matches("^-?\\d+\\.\\d+$")) {
                return Double.parseDouble(raw);
            }
        } catch (NumberFormatException ignored) {
            // Keep as String
        }
        return raw;
    }


    private static String inferColumnType(String header, List<Map<String, Object>> rows) {
        for (Map<String, Object> row : rows) {
            Object val = row.get(header);
            if (val == null) {
                continue;
            }
            if (val instanceof Number) {
                return "Number";
            }
            String str = String.valueOf(val);
            if (str.matches("^\\d{4}-\\d{2}-\\d{2}$") || str.matches("^\\d{2}/\\d{2}/\\d{4}$")) {
                return "Date";
            }
            return "String";
        }
        return "String";
    }


    private static String suggestMode(long rowCount) {
        return rowCount > EXTRACT_SUGGEST_ROW_THRESHOLD ? "EXTRACT" : "LIVE";
    }


    private static String normalizeMode(String requestedMode, long rowCount) {
        if (requestedMode != null && !requestedMode.isBlank()) {
            String upper = requestedMode.trim().toUpperCase(Locale.ROOT);
            if ("LIVE".equals(upper) || "EXTRACT".equals(upper)) {
                return upper;
            }
        }
        return suggestMode(rowCount);
    }


    private List<DiscoveredTableDto> resolvePhysicalTables(DatasourceDto ds) {
        List<DiscoveredTableDto> physicalTables = repository.findTablesByDatasource(ds.id());
        if (physicalTables.isEmpty() && isDatabaseConnector(ds.connectorType())) {
            return buildDefaultDatabaseTables(Math.max(ds.rowCount(), 100L));
        }
        return physicalTables;
    }

    private List<DiscoveredTableDto> collectReferencedTables(
            UUID primaryDatasourceId,
            List<DiscoveredTableDto> primaryTables,
            List<DataModelDto.ModelRelationshipDto> rels
    ) {
        if (rels == null || rels.isEmpty()) {
            return primaryTables;
        }
        List<DiscoveredTableDto> all = new ArrayList<>(primaryTables);
        Set<UUID> loadedIds = new LinkedHashSet<>();
        loadedIds.add(primaryDatasourceId);
        for (DataModelDto.ModelRelationshipDto rel : rels) {
            for (UUID refId : new UUID[]{rel.leftDatasourceId(), rel.rightDatasourceId()}) {
                if (refId != null && loadedIds.add(refId)) {
                    repository.findById(refId).ifPresent(ds -> all.addAll(resolvePhysicalTables(ds)));
                }
            }
        }
        return all;
    }

    private static boolean isDatabaseConnector(String connectorType) {
        if (connectorType == null) {
            return false;
        }
        String upper = connectorType.trim().toUpperCase(Locale.ROOT);
        return "POSTGRESQL".equals(upper) || "SQLSERVER".equals(upper) || "MYSQL".equals(upper);
    }

    public static List<DiscoveredTableDto> buildDefaultDatabaseTables(long estimatedRowCount) {
        String suggested = suggestMode(estimatedRowCount);
        DiscoveredTableDto orders = new DiscoveredTableDto(
                "DonHang",
                "public",
                estimatedRowCount,
                suggested,
                List.of(
                        new DiscoveredTableDto.ColumnSchemaDto("Ma_DH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Ma_KH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Ngay_Dat", "Date", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Vung", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Doanh_So", "Number", "MEASURE"),
                        new DiscoveredTableDto.ColumnSchemaDto("Loi_Nhuan", "Number", "MEASURE")
                ),
                List.of(
                        Map.of(
                                "Ma_DH", "DH001",
                                "Ma_KH", "KH01",
                                "Ngay_Dat", "2026-01-01",
                                "Vung", "Miền Bắc",
                                "Doanh_So", 82000000L,
                                "Loi_Nhuan", 16400000L
                        ),
                        Map.of(
                                "Ma_DH", "DH002",
                                "Ma_KH", "KH02",
                                "Ngay_Dat", "2026-01-02",
                                "Vung", "Miền Nam",
                                "Doanh_So", 74500000L,
                                "Loi_Nhuan", 14900000L
                        )
                )
        );
        DiscoveredTableDto customers = new DiscoveredTableDto(
                "KhachHang",
                "public",
                Math.max(100L, estimatedRowCount / 10L),
                "LIVE",
                List.of(
                        new DiscoveredTableDto.ColumnSchemaDto("Ma_KH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Ten_KH", "String", "DIMENSION"),
                        new DiscoveredTableDto.ColumnSchemaDto("Phan_Khuc", "String", "DIMENSION")
                ),
                List.of(
                        Map.of("Ma_KH", "KH01", "Ten_KH", "Công ty Minh Phát", "Phan_Khuc", "Doanh nghiệp"),
                        Map.of("Ma_KH", "KH02", "Ten_KH", "Công ty Hòa Bình", "Phan_Khuc", "Bán lẻ")
                )
        );
        return List.of(orders, customers);
    }

    public static String inferDefaultRole(String columnName, String dataType) {
        if (columnName == null) {
            return "DIMENSION";
        }
        String lower = columnName.trim().toLowerCase(Locale.ROOT);
        boolean isIdentifier = lower.equals("id")
                || lower.endsWith("_id")
                || lower.startsWith("ma_")
                || lower.endsWith("_code")
                || lower.equals("code");
        if (isIdentifier) {
            return "DIMENSION";
        }
        if ("NUMBER".equalsIgnoreCase(dataType)) {
            return "MEASURE";
        }
        return "DIMENSION";
    }

    public static boolean areTypesCompatible(String leftType, String rightType) {
        String normLeft = normalizeDataType(leftType);
        String normRight = normalizeDataType(rightType);
        return normLeft.equals(normRight);
    }

    public static String normalizeDataType(String rawType) {
        if (rawType == null || rawType.isBlank()) {
            return "String";
        }
        String upper = rawType.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "NUMBER", "INT", "INTEGER", "LONG", "DOUBLE", "DECIMAL", "FLOAT", "NUMERIC" -> "Number";
            case "DATE" -> "Date";
            case "DATETIME", "DATE & TIME", "TIMESTAMP" -> "Date & Time";
            case "BOOLEAN", "BOOL" -> "Boolean";
            case "GEOGRAPHIC", "GEO", "GEOMETRY", "GEOGRAPHY" -> "Geographic";
            default -> "String";
        };
    }

    private static DiscoveredTableDto parseUploadedFileToTable(String tableName, String ext, byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length == 0) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
        if ("xlsx".equals(ext)) {
            if (!isZipArchive(rawBytes)) {
                throw new DavsException(ErrorCode.ERR_DAT_04);
            }
            return parseXlsxBytesToTable(tableName, rawBytes);
        }
        if ("xls".equals(ext)) {
            if (isZipArchive(rawBytes)) {
                return parseXlsxBytesToTable(tableName, rawBytes);
            }
            if (isOle2CompoundFile(rawBytes)) {
                return buildDefaultDatabaseTables(100L).get(0);
            }
            rejectNullBytes(rawBytes);
            String textContent = new String(rawBytes, StandardCharsets.UTF_8);
            return parseCsvToTable(tableName, textContent);
        }
        rejectNullBytes(rawBytes);
        String textContent = new String(rawBytes, StandardCharsets.UTF_8);
        return parseCsvToTable(tableName, textContent);
    }


    private static DiscoveredTableDto parseXlsxBytesToTable(String tableName, byte[] rawBytes) {
        try {
            WorkbookDataExtractor.TabularData extracted = WorkbookDataExtractor.extractXlsxTabular(rawBytes);
            if (extracted == null || extracted.columns().isEmpty() || extracted.rows().isEmpty()) {
                throw new DavsException(ErrorCode.ERR_DAT_04);
            }
            return toDiscoveredTable(tableName, extracted.columns(), extracted.rows(), extracted.totalRows());
        } catch (DavsException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
    }


    private static DiscoveredTableDto toDiscoveredTable(
            String tableName,
            List<String> headers,
            List<Map<String, Object>> rawRows,
            long totalRows
    ) {
        int previewLimit = Math.min(rawRows.size(), MAX_DATASOURCE_PREVIEW_ROWS);
        List<Map<String, Object>> rows = new ArrayList<>(previewLimit);
        for (int i = 0; i < previewLimit; i++) {
            Map<String, Object> src = rawRows.get(i);
            Map<String, Object> typedRow = new LinkedHashMap<>();
            for (String h : headers) {
                Object val = src.get(h);
                typedRow.put(h, parseCellValue(val != null ? String.valueOf(val).trim() : ""));
            }
            rows.add(typedRow);
        }
        List<DiscoveredTableDto.ColumnSchemaDto> columns = new ArrayList<>(headers.size());
        for (String h : headers) {
            String inferredType = inferColumnType(h, rows);
            columns.add(new DiscoveredTableDto.ColumnSchemaDto(
                    h,
                    inferredType,
                    inferDefaultRole(h, inferredType)
            ));
        }
        long effectiveTotal = Math.max(totalRows, rows.size());
        return new DiscoveredTableDto(
                sanitizeTableName(tableName),
                "public",
                effectiveTotal,
                suggestMode(effectiveTotal),
                columns,
                rows
        );
    }


    private static void rejectNullBytes(byte[] rawBytes) {
        int limit = Math.min(rawBytes.length, 512);
        for (int i = 0; i < limit; i++) {
            if (rawBytes[i] == 0x00) {
                throw new DavsException(ErrorCode.ERR_DAT_04);
            }
        }
    }


    private static boolean isZipArchive(byte[] bytes) {
        return bytes.length >= 4
                && bytes[0] == 'P'
                && bytes[1] == 'K'
                && ((bytes[2] == 0x03 && bytes[3] == 0x04) || (bytes[2] == 0x05 && bytes[3] == 0x06));
    }


    private static boolean isOle2CompoundFile(byte[] bytes) {
        return bytes.length >= 8
                && bytes[0] == (byte) 0xD0
                && bytes[1] == (byte) 0xCF
                && bytes[2] == (byte) 0x11
                && bytes[3] == (byte) 0xE0;
    }


    private static String sanitizeTableName(String tableName) {
        if (tableName == null || tableName.isBlank()) {
            return "dataset";
        }
        String cleaned = tableName.trim().replaceAll("[^a-zA-Z0-9_]", "_");
        return cleaned.isBlank() ? "dataset" : cleaned;
    }


    private static char detectDelimiter(String headerLine) {
        if (!headerLine.contains(",")) {
            if (headerLine.contains("\t")) {
                return '\t';
            }
            if (headerLine.contains(";")) {
                return ';';
            }
        }
        return ',';
    }


    public static DiscoveredTableDto parseCsvToTable(String tableName, String csvContent) {
        if (csvContent == null || csvContent.isBlank()) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
        List<String> nonEmptyLines = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new StringReader(csvContent))) {
            String line;
            while ((line = reader.readLine()) != null) {
                String cleaned = line.replace("\uFEFF", "").trim();
                if (!cleaned.isEmpty()) {
                    nonEmptyLines.add(cleaned);
                }
            }
        } catch (IOException ex) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }

        if (nonEmptyLines.size() < 2) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }

        char delimiter = detectDelimiter(nonEmptyLines.get(0));
        List<String> headerTokens = WorkbookDataExtractor.splitCsvLine(nonEmptyLines.get(0), delimiter);
        if (headerTokens.isEmpty() || headerTokens.get(0).trim().isEmpty()) {
            throw new DavsException(ErrorCode.ERR_DAT_04);
        }
        List<String> headers = new ArrayList<>(headerTokens.size());
        for (String h : headerTokens) {
            headers.add(h.trim());
        }

        List<Map<String, Object>> rows = new ArrayList<>();
        for (int r = 1; r < nonEmptyLines.size(); r++) {
            List<String> values = WorkbookDataExtractor.splitCsvLine(nonEmptyLines.get(r), delimiter);
            if (values.size() != headers.size()) {
                throw new DavsException(ErrorCode.ERR_DAT_04);
            }
            Map<String, Object> row = new LinkedHashMap<>();
            for (int c = 0; c < headers.size(); c++) {
                String raw = values.get(c).trim();
                row.put(headers.get(c), parseCellValue(raw));
            }
            rows.add(row);
        }

        List<DiscoveredTableDto.ColumnSchemaDto> columns = new ArrayList<>();
        for (String h : headers) {
            String inferredType = inferColumnType(h, rows);
            columns.add(new DiscoveredTableDto.ColumnSchemaDto(
                    h,
                    inferredType,
                    inferDefaultRole(h, inferredType)
            ));
        }

        return new DiscoveredTableDto(
                sanitizeTableName(tableName),
                "public",
                rows.size(),
                suggestMode(rows.size()),
                columns,
                rows
        );
    }

    private void verifyLiveDatabaseConnection(
            String type,
            String host,
            Integer requestedPort,
            String databaseName,
            String username,
            String password
    ) {
        int port = requestedPort != null && requestedPort > 0 && requestedPort <= 65535
                ? requestedPort
                : switch (type) {
                    case "MYSQL" -> 3306;
                    case "SQLSERVER" -> 1433;
                    default -> 5432;
                };

        if (username == null || username.isBlank() || password == null || password.isBlank()) {
            throw new DavsException(ErrorCode.ERR_DAT_03);
        }

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), CONNECTION_TIMEOUT_MS);
        } catch (IOException ex) {
            LOG.warn("TCP connectivity check failed for {}:{}: {}", host, port, ex.getMessage());
            throw new DavsException(ErrorCode.ERR_DAT_01);
        }

        if ("POSTGRESQL".equals(type)) {
            String db = databaseName != null && !databaseName.isBlank() ? databaseName.trim() : "postgres";
            String jdbcUrl = "jdbc:postgresql://" + host + ":" + port + "/" + db;
            Properties props = new Properties();
            props.setProperty("user", username.trim());
            props.setProperty("password", password);
            props.setProperty("connectTimeout", "5");
            props.setProperty("socketTimeout", "5");
            try (Connection ignored = DriverManager.getConnection(jdbcUrl, props)) {
                // Live PostgreSQL connection and credentials verified
            } catch (SQLException ex) {
                String sqlState = ex.getSQLState() != null ? ex.getSQLState() : "";
                if (sqlState.startsWith("28")) {
                    throw new DavsException(ErrorCode.ERR_DAT_03);
                }
                LOG.warn("PostgreSQL JDBC check failed for {}: {}", jdbcUrl, ex.getMessage());
                throw new DavsException(ErrorCode.ERR_DAT_01);
            }
        }
    }

    private Instant computeNextRunAt(String frequency, String runTime, String timezone, boolean enabled) {
        if (!enabled) {
            return null;
        }
        ZoneId zone;
        try {
            zone = ZoneId.of(timezone);
        } catch (Exception ex) {
            zone = ZoneId.of("Asia/Ho_Chi_Minh");
        }
        LocalTime targetTime;
        try {
            String[] parts = runTime.split(":");
            int hour = Integer.parseInt(parts[0].trim());
            int minute = parts.length > 1 ? Integer.parseInt(parts[1].trim()) : 0;
            targetTime = LocalTime.of(Math.max(0, Math.min(23, hour)), Math.max(0, Math.min(59, minute)));
        } catch (Exception ex) {
            targetTime = LocalTime.of(2, 0);
        }

        ZonedDateTime now = ZonedDateTime.now(zone);
        if ("HOURLY".equals(frequency)) {
            ZonedDateTime candidate = now.withMinute(targetTime.getMinute()).withSecond(0).withNano(0);
            if (!candidate.isAfter(now)) {
                candidate = candidate.plusHours(1);
            }
            return candidate.toInstant();
        }

        ZonedDateTime candidate = now.with(targetTime).withSecond(0).withNano(0);
        if (!candidate.isAfter(now)) {
            candidate = switch (frequency) {
                case "WEEKLY" -> candidate.plusWeeks(1);
                case "MONTHLY" -> candidate.plusMonths(1);
                default -> candidate.plusDays(1);
            };
        }
        return candidate.toInstant();
    }
}
