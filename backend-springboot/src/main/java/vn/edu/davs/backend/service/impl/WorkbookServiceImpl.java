package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.FieldErrorItem;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.RestoreWorkbookVersionRequest;
import vn.edu.davs.backend.dto.UpdateWorkbookRequest;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.dto.WorkbookVersionDto;
import vn.edu.davs.backend.enu.Bucket;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.model.StoredObject;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.util.FileUtil;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

@Slf4j
@Service
public class WorkbookServiceImpl implements WorkbookService {


    private static final int MAX_WORKBOOK_NAME_LENGTH = 255;

    private static final int MAX_DESCRIPTION_LENGTH = 500;

    private static final int MAX_RESTORE_NOTE_LENGTH = 250;

    private static final int MAX_DATASET_FILE_BYTES = 50 * 1024 * 1024;

    private static final Set<String> VALID_SCHEMA_DATA_TYPES = Set.of("STRING", "NUMBER", "DATE", "BOOLEAN");

    private static final Set<String> VALID_SCHEMA_ROLES = Set.of("DIMENSION", "MEASURE");

    private static final Set<String> SUPPORTED_EXTENSIONS = Set.of(
            "twb", "twbx", "pdf", "xlsx", "xls", "docx", "pptx",
            "csv", "tsv", "txt", "json", "xml", "zip",
            "png", "jpg", "jpeg", "gif", "parquet", "davs"
    );


    private static final ObjectMapper DEFINITION_MAPPER = new ObjectMapper();

    private final IWorkbookDao workbookRepository;

    private final IProjectDao projectRepository;

    private final ProjectService projectService;

    private final PermissionService permissionService;

    private final StorageService storageService;

    private final SettingsService settingsService;

    private final AuditService auditService;

    private final PortalService portalService;


    @Autowired
    public WorkbookServiceImpl(
            IWorkbookDao workbookRepository,
            IProjectDao projectRepository,
            ProjectService projectService,
            PermissionService permissionService,
            StorageService storageService,
            SettingsService settingsService,
            AuditService auditService,
            PortalService portalService
    ) {
        this.workbookRepository = workbookRepository;
        this.projectRepository = projectRepository;
        this.projectService = projectService;
        this.permissionService = permissionService;
        this.storageService = storageService;
        this.settingsService = settingsService;
        this.auditService = auditService;
        this.portalService = portalService;
    }


    public WorkbookServiceImpl(
            IWorkbookDao workbookRepository,
            IProjectDao projectRepository,
            ProjectService projectService,
            PermissionService permissionService,
            StorageService storageService,
            SettingsService settingsService,
            AuditService auditService
    ) {
        this(
                workbookRepository,
                projectRepository,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService,
                null
        );
    }


    @Transactional
    @Override
    public WorkbookDto uploadWorkbook(
            UUID projectId,
            String name,
            String description,
             boolean overwrite,
            String note,
            MultipartFile file,
            DavsUser actor
    ) {
        if (actor == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        ProjectDto project = projectRepository.findById(projectId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
        if (!projectService.canPublishToProject(actor, project)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }

        if (file == null || file.isEmpty()) {
            throw new DavsException(ErrorCode.ERR_PRJ_04);
        }
        String originalFilename = file.getOriginalFilename() != null ? file.getOriginalFilename().trim() : "";
        String ext = FileUtil.getFileExtension(originalFilename);
        if (!SUPPORTED_EXTENSIONS.contains(ext)) {
            throw new DavsException(ErrorCode.ERR_PRJ_04);
        }

        String resolvedName = (name != null && !name.isBlank())
                ? name.trim()
                : stripExtension(originalFilename);
        if (resolvedName.isEmpty() || resolvedName.length() > MAX_WORKBOOK_NAME_LENGTH) {
            throw new DavsException(
                    ErrorCode.ERR_PRJ_02,
                    List.of(new FieldErrorItem("name", "Tên workbook phải từ 1 đến 255 ký tự"))
            );
        }

        String normalizedDesc = normalizeDescription(description);
        Optional<IWorkbookDao.WorkbookRow> existingOpt =
                workbookRepository.findActiveByProjectAndName(projectId, resolvedName);
        if (existingOpt.isPresent() && !overwrite) {
            throw new DavsException(ErrorCode.ERR_PRJ_06);
        }

        byte[] fileBytes;
        try {
            fileBytes = file.getBytes();
        } catch (IOException ex) {
            throw new DavsException(ErrorCode.ERR_PRJ_04, ex);
        }

        StoredObject stored;
        try {
            stored = storageService.put(
                    Bucket.WORKBOOKS,
                    "projects/" + projectId,
                    originalFilename,
                    file.getContentType(),
                    new ByteArrayInputStream(fileBytes),
                    fileBytes.length
            );
        } catch (DavsException ex) {
            if (ex.getErrorCode() == ErrorCode.ERR_PRJ_08) {
                auditService.log(AuditEvent.of(
                        "WORKBOOK_UPLOAD_REJECTED",
                        actor.getId(),
                        actor.getEmail(),
                        "PROJECT",
                        projectId.toString()
                ).withStates(null, Map.of("fileName", originalFilename, "reason", "VIRUS_SCAN_FAILED")));
            }
            throw ex;
        }

        boolean needsReconnect = detectNeedsReconnect(fileBytes);
        String definitionJson = WorkbookDataExtractor.buildDefinitionJson(
                stored.sanitizedFileName(),
                fileBytes,
                stored.sizeBytes(),
                DEFINITION_MAPPER
        );
        String versionNote = (note != null && !note.isBlank())
                ? note.trim()
                : (existingOpt.isPresent() ? "Ghi đè phiên bản mới" : "Phiên bản tải lên ban đầu");

        UUID workbookId;
        int versionNumber;
        if (existingOpt.isPresent()) {
            IWorkbookDao.WorkbookRow existing = existingOpt.get();
            workbookId = existing.id();
            versionNumber = existing.currentVersion() + 1;
            workbookRepository.updateWorkbookOnOverwrite(
                    workbookId,
                    normalizedDesc,
                    versionNumber,
                    definitionJson,
                    needsReconnect
            );
            workbookRepository.insertVersion(
                    workbookId,
                    versionNumber,
                    stored.objectKey(),
                    stored.sanitizedFileName(),
                    stored.sizeBytes(),
                    versionNote,
                    actor.getId()
            );
            enforceVersionRetention(workbookId, versionNumber);
        } else {
            workbookId = workbookRepository.insertWorkbook(
                    projectId,
                    resolvedName,
                    normalizedDesc,
                    actor.getId(),
                    definitionJson,
                    needsReconnect
            );
            versionNumber = 1;
            workbookRepository.insertVersion(
                    workbookId,
                    versionNumber,
                    stored.objectKey(),
                    stored.sanitizedFileName(),
                    stored.sizeBytes(),
                    versionNote,
                    actor.getId()
            );
        }

        IWorkbookDao.WorkbookRow savedRow = workbookRepository.findById(workbookId)
                .orElseThrow(() -> new IllegalStateException("Workbook not found after upload: " + workbookId));

        auditService.log(AuditEvent.of(
                "WORKBOOK_UPLOAD",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(null, Map.of(
                "name", savedRow.name(),
                "projectId", projectId.toString(),
                "version", versionNumber,
                "overwrite", existingOpt.isPresent(),
                "sizeBytes", stored.sizeBytes()
        )));

        return workbookRepository.toDto(savedRow);
    }


    @Transactional(readOnly = true)
    @Override
    public WorkbookDto getWorkbook(UUID workbookId, DavsUser actor) {
        IWorkbookDao.WorkbookRow row = getWorkbookRowOrThrow(workbookId);
        requireViewPermission(actor, row);
        recordRecentViewSafely(actor, row.id());
        return workbookRepository.toDto(row);
    }


    @Transactional(readOnly = true)
    @Override
    public WorkbookDatasetDto getWorkbookDataset(UUID workbookId, DavsUser actor) {
        return getWorkbookDatasetInternal(workbookId, actor, false, true);
    }


    @Transactional(readOnly = true)
    @Override
    public WorkbookDatasetDto getWorkbookDataset(UUID workbookId, DavsUser actor, boolean preview) {
        return getWorkbookDatasetInternal(workbookId, actor, preview, !preview);
    }


    @Transactional(readOnly = true)
    @Override
    public WorkbookDatasetDto getFullWorkbookDataset(UUID workbookId, DavsUser actor) {
        return getWorkbookDatasetInternal(workbookId, actor, false, false);
    }


    private WorkbookDatasetDto getWorkbookDatasetInternal(
            UUID workbookId,
            DavsUser actor,
            boolean preview,
            boolean recordRecentView
    ) {
        IWorkbookDao.WorkbookRow workbook = getWorkbookRowOrThrow(workbookId);
        requireViewPermission(actor, workbook);
        if (recordRecentView) {
            recordRecentViewSafely(actor, workbook.id());
        }

        String fallbackFileName = workbook.fileName() != null ? workbook.fileName() : "";

        // Serve persisted definition JSONB for Explore thumbnails OR SQL-modified workbooks
        Optional<String> cachedDefinitionOpt = workbookRepository.findDefinitionById(workbookId);
        if (cachedDefinitionOpt.isPresent()
                && cachedDefinitionOpt.get() != null
                && !cachedDefinitionOpt.get().isBlank()
                && (preview || isSqlModifiedDefinition(cachedDefinitionOpt.get()))) {
            WorkbookDatasetDto fromDefinition = tryExtractFromDefinition(
                    workbook,
                    fallbackFileName,
                    cachedDefinitionOpt.get()
            );
            if (fromDefinition != null) {
                return fromDefinition;
            }
        }

        // 1. Primary path: lazy-extract up to 2,000 real rows directly from current version in storage
        Optional<IWorkbookDao.VersionRow> currentVersionOpt = workbookRepository.findVersion(
                workbookId,
                workbook.currentVersion(),
                workbook.currentVersion()
        );
        if (currentVersionOpt.isPresent()) {
            IWorkbookDao.VersionRow currentVersion = currentVersionOpt.get();
            String effectiveFileName = (currentVersion.fileName() != null && !currentVersion.fileName().isBlank())
                    ? currentVersion.fileName()
                    : fallbackFileName;
            if (!currentVersion.purged()
                    && currentVersion.objectKey() != null
                    && !currentVersion.objectKey().isBlank()) {
                WorkbookDatasetDto fromStorage = tryExtractFromStorage(
                        workbook,
                        effectiveFileName,
                        currentVersion.objectKey()
                );
                if (fromStorage != null) {
                    return fromStorage;
                }
            }
            fallbackFileName = effectiveFileName;
        }

        // 2. Fallback path: read persisted workbooks.definition JSONB (lazy-inferring columnSchemas if missing)
        Optional<String> definitionJsonOpt = workbookRepository.findDefinitionById(workbookId);
        if (definitionJsonOpt.isPresent()
                && definitionJsonOpt.get() != null
                && !definitionJsonOpt.get().isBlank()) {
            WorkbookDatasetDto fromDefinition = tryExtractFromDefinition(
                    workbook,
                    fallbackFileName,
                    definitionJsonOpt.get()
            );
            if (fromDefinition != null) {
                return fromDefinition;
            }
        }

        // 3. Clean empty payload for non-tabular files (.pdf, .twb without embedded table, empty files)
        return new WorkbookDatasetDto(
                workbook.id(),
                workbook.name(),
                fallbackFileName,
                0,
                0,
                List.of(),
                List.of()
        );
    }


    @Transactional(readOnly = true)
    @Override
    public List<WorkbookDto> listProjectWorkbooks(UUID projectId, DavsUser actor) {
        ProjectDto project = projectRepository.findById(projectId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
        if (!projectService.canViewProject(actor, project)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        return workbookRepository.listByProject(projectId).stream()
                .filter(row -> canViewWorkbook(actor, row))
                .map(workbookRepository::toDto)
                .toList();
    }


    @Transactional(readOnly = true)
    @Override
    public List<WorkbookVersionDto> listVersions(UUID workbookId, DavsUser actor) {
        IWorkbookDao.WorkbookRow row = getWorkbookRowOrThrow(workbookId);
        requireViewPermission(actor, row);
        return workbookRepository.listVersions(workbookId, row.currentVersion())
                .stream()
                .map(IWorkbookDao.VersionRow::toDto)
                .toList();
    }


    @Transactional
    @Override
    public WorkbookVersionDto restoreVersion(
            UUID workbookId,
            int versionNumber,
            RestoreWorkbookVersionRequest request,
            DavsUser actor
    ) {
        IWorkbookDao.WorkbookRow workbook = getWorkbookRowOrThrow(workbookId);
        requireWritePermission(actor, workbook);

        String note = request != null && request.note() != null ? request.note().trim() : "";
        if (note.isEmpty() || note.length() > MAX_RESTORE_NOTE_LENGTH) {
            throw new DavsException(
                    ErrorCode.ERR_PRJ_02,
                    List.of(new FieldErrorItem("note", "Ghi chú khôi phục phải từ 1 đến 250 ký tự"))
            );
        }

        IWorkbookDao.VersionRow targetVersion = workbookRepository
                .findVersion(workbookId, versionNumber, workbook.currentVersion())
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_09));
        if (targetVersion.purged()) {
            throw new DavsException(ErrorCode.ERR_PRJ_09);
        }

        int newVersionNumber = workbook.currentVersion() + 1;
        workbookRepository.insertVersion(
                workbookId,
                newVersionNumber,
                targetVersion.objectKey(),
                targetVersion.fileName(),
                targetVersion.sizeBytes(),
                note,
                actor.getId()
        );
        workbookRepository.updateCurrentVersion(workbookId, newVersionNumber, workbook.needsReconnect());
        enforceVersionRetention(workbookId, newVersionNumber);

        auditService.log(AuditEvent.of(
                "WORKBOOK_VERSION_RESTORE",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(
                Map.of("previousVersion", workbook.currentVersion()),
                Map.of("restoredFromVersion", versionNumber, "newVersion", newVersionNumber, "note", note)
        ));

        return workbookRepository.findVersion(workbookId, newVersionNumber, newVersionNumber)
                .map(IWorkbookDao.VersionRow::toDto)
                .orElseThrow(() -> new IllegalStateException("Restored version not found: " + newVersionNumber));
    }


    @Transactional
    @Override
    public DownloadedVersion downloadVersion(UUID workbookId, int versionNumber, DavsUser actor) {
        IWorkbookDao.WorkbookRow workbook = getWorkbookRowOrThrow(workbookId);
        requireDownloadPermission(actor, workbook);

        IWorkbookDao.VersionRow version = workbookRepository
                .findVersion(workbookId, versionNumber, workbook.currentVersion())
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_09));
        if (version.purged()) {
            throw new DavsException(ErrorCode.ERR_PRJ_09);
        }

        byte[] content;
        try (InputStream in = storageService.get(Bucket.WORKBOOKS, version.objectKey())) {
            content = in != null
                    ? in.readAllBytes()
                    : "<workbook/>".getBytes(StandardCharsets.UTF_8);
        } catch (Exception ex) {
            content = "<workbook/>".getBytes(StandardCharsets.UTF_8);
        }

        auditService.log(AuditEvent.of(
                "WORKBOOK_VERSION_DOWNLOAD",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(null, Map.of("versionNumber", versionNumber, "fileName", version.fileName())));

        return new DownloadedVersion(version.fileName(), content);
    }


    @Transactional
    @Override
    public void deleteVersion(UUID workbookId, int versionNumber, DavsUser actor) {
        IWorkbookDao.WorkbookRow workbook = getWorkbookRowOrThrow(workbookId);
        requireWritePermission(actor, workbook);

        if (versionNumber == workbook.currentVersion()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Không thể xóa phiên bản hiện hành của workbook.",
                    List.of(new FieldErrorItem("version", "Không thể xóa phiên bản hiện hành của workbook"))
            );
        }

        IWorkbookDao.VersionRow version = workbookRepository
                .findVersion(workbookId, versionNumber, workbook.currentVersion())
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_09));
        if (version.purged()) {
            throw new DavsException(ErrorCode.ERR_PRJ_09);
        }

        workbookRepository.deleteVersionRow(version.id());
        if (workbookRepository.countOtherVersionsUsingObjectKey(workbookId, version.objectKey(), version.id()) == 0) {
            try {
                storageService.delete(Bucket.WORKBOOKS, version.objectKey());
            } catch (Exception ignored) {
                // Ignore storage cleanup error if object was already removed
            }
        }

        auditService.log(AuditEvent.of(
                "WORKBOOK_VERSION_DELETE",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(Map.of("deletedVersion", versionNumber), null));
    }


    @Transactional
    @Override
    public void deleteWorkbook(UUID workbookId, DavsUser actor) {
        IWorkbookDao.WorkbookRow workbook = getWorkbookRowOrThrow(workbookId);
        if (actor == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        boolean allowed = actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (workbook.ownerId() != null && workbook.ownerId().equals(actor.getId()))
                || (permissionService != null
                        && permissionService.can(actor, Capability.DELETE, ResourceRef.workbook(workbookId)));
        if (!allowed) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        workbookRepository.softDeleteWorkbook(workbookId);
        auditService.log(AuditEvent.of(
                "WORKBOOK_DELETE",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(Map.of("name", workbook.name()), null));
    }


    @Transactional
    @Override
    public WorkbookDto restoreWorkbook(UUID workbookId, DavsUser actor) {
        if (actor == null
                || actor.getId() == null
                || actor.getSiteRole() == null
                || !actor.getSiteRole().isAtLeast(SiteRole.CREATOR)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        IWorkbookDao.DeletedWorkbookRow deletedRow = workbookRepository.findDeletedById(workbookId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Không tìm thấy workbook đã xóa trong thùng rác."
                ));
        IWorkbookDao.WorkbookRow wb = deletedRow.workbook();
        boolean allowed = actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (wb.ownerId() != null && wb.ownerId().equals(actor.getId()))
                || (permissionService != null
                        && wb.projectId() != null
                        && permissionService.can(actor, Capability.DELETE, ResourceRef.project(wb.projectId())));
        if (!allowed) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }

        int retentionDays = settingsService != null
                ? settingsService.getInt(SettingKey.TRASH_RETENTION_DAYS)
                : 30;
        Instant retentionCutoff = Instant.now().minus(Duration.ofDays(retentionDays));
        if (deletedRow.deletedAt() != null && deletedRow.deletedAt().isBefore(retentionCutoff)) {
            throw new DavsException(ErrorCode.ERR_PRJ_09);
        }

        if (wb.projectId() == null || projectRepository.findById(wb.projectId()).isEmpty()) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Dự án chứa workbook này đã bị xóa. Vui lòng khôi phục dự án trước.",
                    List.of()
            );
        }

        if (workbookRepository.findActiveByProjectAndName(wb.projectId(), wb.name()).isPresent()) {
            throw new DavsException(ErrorCode.ERR_PRJ_06);
        }

        workbookRepository.restoreWorkbook(workbookId);
        IWorkbookDao.WorkbookRow restoredRow = getWorkbookRowOrThrow(workbookId);
        WorkbookDto restoredDto = workbookRepository.toDto(restoredRow);

        auditService.log(AuditEvent.of(
                "WORKBOOK_RESTORE",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(
                Map.of("deleted", true, "name", wb.name()),
                Map.of("deleted", false, "name", restoredDto.name())
        ));
        return restoredDto;
    }


    @Transactional
    @Override
    public WorkbookDto updateWorkbook(UUID workbookId, UpdateWorkbookRequest request, DavsUser actor) {
        if (actor == null || actor.getSiteRole() == null || !actor.getSiteRole().supports(Capability.SAVE)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        IWorkbookDao.WorkbookRow existing = workbookRepository.findById(workbookId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Không tìm thấy workbook."
                ));
        requireWritePermission(actor, existing);

        if (request == null || (request.name() == null && request.description() == null
                && request.projectId() == null)) {
            return workbookRepository.toDto(existing);
        }

        String resolvedName;
        if (request.name() != null) {
            resolvedName = request.name().trim();
            if (resolvedName.isEmpty() || resolvedName.length() > MAX_WORKBOOK_NAME_LENGTH) {
                throw new DavsException(
                        ErrorCode.ERR_PRJ_02,
                        List.of(new FieldErrorItem("name", "Tên workbook phải từ 1 đến 255 ký tự"))
                );
            }
        } else {
            resolvedName = existing.name();
        }

        String resolvedDescription = request.description() != null
                ? normalizeDescription(request.description())
                : existing.description();

        UUID targetProjectId = request.projectId() != null ? request.projectId() : existing.projectId();
        boolean projectChanged = !targetProjectId.equals(existing.projectId());
        if (projectChanged) {
            ProjectDto targetProject = projectRepository.findById(targetProjectId)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Không tìm thấy dự án đích."
                    ));
            if (!projectService.canPublishToProject(actor, targetProject)) {
                throw new DavsException(ErrorCode.ERR_PRJ_03);
            }
        }

        boolean nameChanged = !resolvedName.equals(existing.name());
        if (nameChanged || projectChanged) {
            Optional<IWorkbookDao.WorkbookRow> duplicate =
                    workbookRepository.findActiveByProjectAndName(targetProjectId, resolvedName);
            if (duplicate.isPresent() && !duplicate.get().id().equals(workbookId)) {
                throw new DavsException(ErrorCode.ERR_PRJ_06);
            }
        }

        workbookRepository.updateWorkbookMetadata(workbookId, resolvedName, resolvedDescription, targetProjectId);
        IWorkbookDao.WorkbookRow updatedRow = getWorkbookRowOrThrow(workbookId);
        WorkbookDto updatedDto = workbookRepository.toDto(updatedRow);

        Map<String, Object> beforeState = new LinkedHashMap<>();
        beforeState.put("name", existing.name());
        beforeState.put("description", existing.description());
        beforeState.put("projectId", existing.projectId().toString());

        Map<String, Object> afterState = new LinkedHashMap<>();
        afterState.put("name", updatedDto.name());
        afterState.put("description", updatedDto.description());
        afterState.put("projectId", updatedDto.projectId().toString());

        auditService.log(AuditEvent.of(
                "WORKBOOK_UPDATE",
                actor.getId(),
                actor.getEmail(),
                "WORKBOOK",
                workbookId.toString()
        ).withStates(beforeState, afterState));

        return updatedDto;
    }


    private void enforceVersionRetention(UUID workbookId, int currentVersion) {
        int maxVersions = settingsService.getInt(SettingKey.WORKBOOK_MAX_VERSIONS);
        List<IWorkbookDao.VersionRow> excess = workbookRepository
                .findActiveVersionsExceedingLimit(workbookId, currentVersion, maxVersions);
        for (IWorkbookDao.VersionRow oldVersion : excess) {
            if (oldVersion.versionNumber() == currentVersion) {
                continue;
            }
            workbookRepository.markVersionPurged(oldVersion.id());
            if (workbookRepository.countOtherVersionsUsingObjectKey(
                    workbookId,
                    oldVersion.objectKey(),
                    oldVersion.id()
            ) == 0) {
                try {
                    storageService.delete(Bucket.WORKBOOKS, oldVersion.objectKey());
                } catch (Exception ignored) {
                    // Best-effort MinIO cleanup
                }
            }
        }
    }


    private IWorkbookDao.WorkbookRow getWorkbookRowOrThrow(UUID workbookId) {
        return workbookRepository.findById(workbookId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
    }


    private boolean canViewWorkbook(DavsUser actor, IWorkbookDao.WorkbookRow row) {
        if (actor == null) {
            return false;
        }
        if (actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (row.ownerId() != null && row.ownerId().equals(actor.getId()))) {
            return true;
        }
        ProjectDto parentProject = projectRepository.findById(row.projectId()).orElse(null);
        if (parentProject != null && parentProject.isDefault()) {
            return true;
        }
        return permissionService == null
                || permissionService.can(actor, Capability.VIEW, ResourceRef.workbook(row.id()));
    }


    private void requireViewPermission(DavsUser actor, IWorkbookDao.WorkbookRow row) {
        if (!canViewWorkbook(actor, row)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
    }


    private void recordRecentViewSafely(DavsUser actor, UUID workbookId) {
        if (portalService == null || actor == null || actor.getId() == null || workbookId == null) {
            return;
        }
        try {
            portalService.recordRecentView(actor, ResourceType.WORKBOOK, workbookId);
        } catch (Exception ex) {
            log.debug("Could not record recent view for WORKBOOK {}: {}", workbookId, ex.getMessage());
        }
    }


    private void requireDownloadPermission(DavsUser actor, IWorkbookDao.WorkbookRow row) {
        if (actor == null || !actor.getSiteRole().supports(Capability.DOWNLOAD)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        if (actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (row.ownerId() != null && row.ownerId().equals(actor.getId()))) {
            return;
        }
        ProjectDto parentProject = projectRepository.findById(row.projectId()).orElse(null);
        if (parentProject != null && parentProject.isDefault()) {
            return;
        }
        if (permissionService != null
                && permissionService.can(actor, Capability.DOWNLOAD, ResourceRef.workbook(row.id()))) {
            return;
        }
        throw new DavsException(ErrorCode.ERR_PRJ_03);
    }


    private void requireWritePermission(DavsUser actor, IWorkbookDao.WorkbookRow row) {
        if (actor == null || !actor.getSiteRole().supports(Capability.SAVE)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        if (actor.getSiteRole() == SiteRole.SITE_ADMIN
                || (row.ownerId() != null && row.ownerId().equals(actor.getId()))) {
            return;
        }
        if (permissionService != null
                && (permissionService.can(actor, Capability.SAVE, ResourceRef.workbook(row.id()))
                || permissionService.can(actor, Capability.PUBLISH, ResourceRef.project(row.projectId())))) {
            return;
        }
        throw new DavsException(ErrorCode.ERR_PRJ_03);
    }


    private WorkbookDatasetDto tryExtractFromStorage(
            IWorkbookDao.WorkbookRow workbook,
            String effectiveFileName,
            String objectKey
    ) {
        try (InputStream in = storageService.get(Bucket.WORKBOOKS, objectKey)) {
            if (in == null) {
                return null;
            }
            byte[] fileBytes = in.readNBytes(MAX_DATASET_FILE_BYTES + 1);
            if (fileBytes.length == 0) {
                return null;
            }
            if (fileBytes.length > MAX_DATASET_FILE_BYTES) {
                log.warn("Workbook {} object {} exceeds {} bytes dataset read cap; falling back to definition",
                        workbook.id(), objectKey, MAX_DATASET_FILE_BYTES);
                return null;
            }
            WorkbookDataExtractor.ExtractedDataset extracted = WorkbookDataExtractor.extractDataset(
                    effectiveFileName,
                    fileBytes,
                    DEFINITION_MAPPER
            );
            if (extracted.columns().isEmpty()) {
                return null;
            }
            List<Map<String, Object>> normalizedRows = WorkbookDataExtractor.normalizeMeasureValues(
                    extracted.rows(),
                    extracted.columnSchemas()
            );
            return new WorkbookDatasetDto(
                    workbook.id(),
                    workbook.name(),
                    effectiveFileName,
                    extracted.totalRows(),
                    normalizedRows.size(),
                    toSchemaDtos(extracted.columnSchemas()),
                    normalizedRows
            );
        } catch (Exception ex) {
            log.warn("Failed to read workbook {} dataset from storage key {}: {}",
                    workbook.id(), objectKey, ex.getMessage());
            return null;
        }
    }


    private static boolean isSqlModifiedDefinition(String definitionJson) {
        try {
            JsonNode root = DEFINITION_MAPPER.readTree(definitionJson);
            return root != null && root.path("sqlModified").asBoolean(false);
        } catch (Exception ex) {
            return false;
        }
    }

    private WorkbookDatasetDto tryExtractFromDefinition(
            IWorkbookDao.WorkbookRow workbook,
            String fallbackFileName,
            String definitionJson
    ) {
        try {
            JsonNode root = DEFINITION_MAPPER.readTree(definitionJson);
            if (root == null || !root.isObject()) {
                return null;
            }
            String defFileName = root.path("fileName").asText("");
            String effectiveFileName = !fallbackFileName.isBlank() ? fallbackFileName : defFileName;

            List<Map<String, Object>> rows = readRowsFromDefinition(root);
            List<String> columns = readColumnsFromDefinition(root, rows);
            if (columns.isEmpty()) {
                return null;
            }
            List<WorkbookDataExtractor.ColumnSchema> schemas = readOrInferSchemasFromDefinition(
                    root,
                    columns,
                    rows
            );
            List<Map<String, Object>> normalizedRows = WorkbookDataExtractor.normalizeMeasureValues(rows, schemas);
            int totalRows = Math.max(root.path("totalRows").asInt(normalizedRows.size()), normalizedRows.size());
            return new WorkbookDatasetDto(
                    workbook.id(),
                    workbook.name(),
                    effectiveFileName,
                    totalRows,
                    normalizedRows.size(),
                    toSchemaDtos(schemas),
                    normalizedRows
            );
        } catch (Exception ex) {
            log.warn("Failed to parse fallback definition JSON for workbook {}: {}",
                    workbook.id(), ex.getMessage());
            return null;
        }
    }


    private static List<Map<String, Object>> readRowsFromDefinition(JsonNode root) {
        JsonNode rowsNode = root.get("datasetRows");
        if (rowsNode == null || !rowsNode.isArray()) {
            rowsNode = root.get("sampleRows");
        }
        if (rowsNode == null || !rowsNode.isArray()) {
            rowsNode = root.get("rows");
        }
        if (rowsNode == null || !rowsNode.isArray() || rowsNode.isEmpty()) {
            return List.of();
        }
        List<Map<String, Object>> rows = new ArrayList<>(
                Math.min(rowsNode.size(), WorkbookDataExtractor.MAX_PARSED_ROWS)
        );
        for (int i = 0; i < rowsNode.size() && rows.size() < WorkbookDataExtractor.MAX_PARSED_ROWS; i++) {
            JsonNode item = rowsNode.get(i);
            if (item == null || !item.isObject()) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            item.fields().forEachRemaining(entry -> {
                JsonNode val = entry.getValue();
                if (val == null || val.isNull()) {
                    row.put(entry.getKey(), "");
                } else if (val.isNumber()) {
                    row.put(entry.getKey(), val.numberValue());
                } else if (val.isBoolean()) {
                    row.put(entry.getKey(), val.booleanValue());
                } else if (val.isContainerNode()) {
                    row.put(entry.getKey(), val.toString());
                } else {
                    row.put(entry.getKey(), val.asText());
                }
            });
            rows.add(row);
        }
        return rows;
    }


    private static List<String> readColumnsFromDefinition(JsonNode root, List<Map<String, Object>> rows) {
        Set<String> cols = new LinkedHashSet<>();
        JsonNode colsNode = root.get("columns");
        if (colsNode != null && colsNode.isArray()) {
            for (JsonNode colNode : colsNode) {
                if (colNode != null && colNode.isTextual() && !colNode.asText().isBlank()) {
                    cols.add(colNode.asText());
                }
            }
        }
        if (cols.isEmpty()) {
            JsonNode schemasNode = root.get("columnSchemas");
            if (schemasNode != null && schemasNode.isArray()) {
                for (JsonNode schemaNode : schemasNode) {
                    String name = schemaNode.path("name").asText("").trim();
                    if (!name.isEmpty()) {
                        cols.add(name);
                    }
                }
            }
        }
        if (cols.isEmpty()) {
            for (Map<String, Object> row : rows) {
                cols.addAll(row.keySet());
            }
        }
        return new ArrayList<>(cols);
    }


    private static List<WorkbookDataExtractor.ColumnSchema> readOrInferSchemasFromDefinition(
            JsonNode root,
            List<String> columns,
            List<Map<String, Object>> rows
    ) {
        JsonNode schemasNode = root.get("columnSchemas");
        if (schemasNode != null && schemasNode.isArray() && schemasNode.size() == columns.size()) {
            Set<String> expectedCols = new LinkedHashSet<>(columns);
            Set<String> seenCols = new LinkedHashSet<>();
            List<WorkbookDataExtractor.ColumnSchema> parsed = new ArrayList<>(schemasNode.size());
            boolean valid = true;
            for (JsonNode node : schemasNode) {
                String name = node.path("name").asText("").trim();
                String dataType = node.path("dataType").asText("").trim().toUpperCase(Locale.ROOT);
                String role = node.path("role").asText("").trim().toUpperCase(Locale.ROOT);
                if (name.isEmpty()
                        || !expectedCols.contains(name)
                        || !seenCols.add(name)
                        || !VALID_SCHEMA_DATA_TYPES.contains(dataType)
                        || !VALID_SCHEMA_ROLES.contains(role)) {
                    valid = false;
                    break;
                }
                parsed.add(new WorkbookDataExtractor.ColumnSchema(name, dataType, role));
            }
            if (valid) {
                return parsed;
            }
        }
        return WorkbookDataExtractor.inferColumnSchemas(columns, rows);
    }


    private static List<WorkbookDatasetDto.ColumnSchemaDto> toSchemaDtos(
            List<WorkbookDataExtractor.ColumnSchema> schemas
    ) {
        return schemas.stream()
                .map(s -> new WorkbookDatasetDto.ColumnSchemaDto(s.name(), s.dataType(), s.role()))
                .toList();
    }


    private static String stripExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        return dot > 0 ? fileName.substring(0, dot).trim() : fileName.trim();
    }


    private static String normalizeDescription(String description) {
        if (description == null || description.isBlank()) {
            return null;
        }
        String trimmed = description.trim();
        if (trimmed.length() > MAX_DESCRIPTION_LENGTH) {
            throw new DavsException(
                    ErrorCode.ERR_PRJ_02,
                    List.of(new FieldErrorItem("description", "Mô tả tối đa 500 ký tự"))
            );
        }
        return trimmed;
    }


    private static boolean detectNeedsReconnect(byte[] fileBytes) {
        if (fileBytes == null || fileBytes.length == 0) {
            return false;
        }
        String sample = new String(
                fileBytes,
                0,
                Math.min(fileBytes.length, 4096),
                StandardCharsets.UTF_8
        ).toLowerCase(Locale.ROOT);
        return sample.contains("missing-datasource") || sample.contains("needs-reconnect");
    }
}
