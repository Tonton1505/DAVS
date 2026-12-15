package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.CreateDashboardRequest;
import vn.edu.davs.backend.dto.DashboardActionDto;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.DashboardTileDto;
import vn.edu.davs.backend.dto.DashboardViewDto;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.dto.SaveDashboardRequest;
import vn.edu.davs.backend.dto.SheetDto;
import vn.edu.davs.backend.enu.Bucket;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;
import vn.edu.davs.backend.service.RowFilterProvider;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

@Slf4j
@Service
public class DashboardServiceImpl implements DashboardService {

    private static final UUID DEFAULT_SAMPLE_DATASOURCE_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000101");

    private static final UUID DEFAULT_SAMPLE_WORKBOOK_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000201");

    private static final UUID DEFAULT_Q4_SAMPLE_WORKBOOK_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000401");

    private static final long MAX_LAZY_EXTRACT_BYTES = 20L * 1024 * 1024;

    private static final Set<Capability> DEFAULT_PROJECT_VIEWER_CAPABILITIES = EnumSet.of(
            Capability.VIEW,
            Capability.INTERACT,
            Capability.FILTER,
            Capability.DOWNLOAD,
            Capability.COMMENT
    );


    private final VizRepository vizRepository;

    private final IDashboardDao dashboardRepository;

    private final IWorkbookDao workbookRepository;

    private final PermissionService permissionService;

    private final AuditService auditService;

    private final ObjectMapper objectMapper;

    private final RowFilterProvider rowFilterProvider;

    private final StorageService storageService;

    private final PortalService portalService;


    @Autowired
    public DashboardServiceImpl(
            VizRepository vizRepository,
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            ObjectMapper objectMapper,
            RowFilterProvider rowFilterProvider,
            StorageService storageService,
            PortalService portalService
    ) {
        this.vizRepository = vizRepository;
        this.dashboardRepository = dashboardRepository;
        this.workbookRepository = workbookRepository;
        this.permissionService = permissionService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.rowFilterProvider = rowFilterProvider;
        this.storageService = storageService;
        this.portalService = portalService;
    }


    public DashboardServiceImpl(
            VizRepository vizRepository,
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            ObjectMapper objectMapper,
            RowFilterProvider rowFilterProvider,
            StorageService storageService
    ) {
        this(vizRepository, dashboardRepository, workbookRepository, permissionService,
                auditService, objectMapper, rowFilterProvider, storageService, null);
    }


    public DashboardServiceImpl(
            VizRepository vizRepository,
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            ObjectMapper objectMapper,
            RowFilterProvider rowFilterProvider
    ) {
        this(vizRepository, dashboardRepository, workbookRepository, permissionService,
                auditService, objectMapper, rowFilterProvider, null);
    }


    public DashboardServiceImpl(VizRepository vizRepository) {
        this(vizRepository, null, null, null, null, null, null, null);
    }


    public DashboardServiceImpl(
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            ObjectMapper objectMapper
    ) {
        this(null, dashboardRepository, workbookRepository, permissionService, auditService, objectMapper, null, null);
    }


    public DashboardServiceImpl(
            IDashboardDao dashboardRepository,
            IWorkbookDao workbookRepository,
            PermissionService permissionService,
            AuditService auditService,
            ObjectMapper objectMapper,
            RowFilterProvider rowFilterProvider
    ) {
        this(null, dashboardRepository, workbookRepository, permissionService,
                auditService, objectMapper, rowFilterProvider, null);
    }


    // =========================================================================
    // UC17: Dashboard Authoring & Layout
    // =========================================================================

    @Transactional(readOnly = true)
    @Override
    public List<DashboardDto> listDashboards(UUID workbookId) {
        return vizRepository.listDashboards(workbookId);
    }


    @Transactional(readOnly = true)
    @Override
    public DashboardDto getDashboard(UUID id) {
        return vizRepository.findDashboardById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
    }


    @Transactional
    @Override
    public DashboardDto createDashboard(UUID workbookId, SaveDashboardRequest request) {
        String name = request.name().trim();
        // Duplicate dashboard name in workbook (ERR-VIZ-05)
        if (vizRepository.existsDashboardName(workbookId, name, null)) {
            throw new DavsException(ErrorCode.ERR_VIZ_05);
        }

        // Validate UC18 actions (BUS-VIZ-12, ERR-VIZ-07) before persisting
        DashboardActionServiceImpl.validateActions(request.actions());

        // BUS-VIZ-08: Warning if tiles > 10 (allowed to proceed, but logged/noted)
        return vizRepository.createDashboard(workbookId, request);
    }


    @Transactional
    @Override
    public DashboardDto updateDashboard(UUID id, SaveDashboardRequest request) {
        DashboardDto existing = getDashboard(id);
        String name = request.name().trim();

        // Duplicate dashboard name in workbook (ERR-VIZ-05)
        if (vizRepository.existsDashboardName(existing.workbookId(), name, id)) {
            throw new DavsException(ErrorCode.ERR_VIZ_05);
        }

        // Validate UC18 actions (BUS-VIZ-12, ERR-VIZ-07) before persisting
        DashboardActionServiceImpl.validateActions(request.actions());

        return vizRepository.updateDashboard(id, request);
    }


    @Transactional
    @Override
    public void deleteDashboard(UUID id) {
        getDashboard(id);
        vizRepository.deleteDashboard(id);
    }


    // =========================================================================
    // UC19: Dashboard Viewing, Effective Permissions & Interaction
    // =========================================================================

    @Transactional(readOnly = true)
    @Override
    public DashboardDto getById(UUID id) {
        return dashboardRepository.findById(id)
                .or(() -> vizRepository.findDashboardById(id))
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy dashboard"));
    }


    @Transactional(readOnly = true)
    @Override
    public List<DashboardDto> listByWorkbook(UUID workbookId, DavsUser actor) {
        return dashboardRepository.findByWorkbookId(workbookId);
    }


    @Transactional
    @Override
    public DashboardDto create(CreateDashboardRequest request, DavsUser actor) {
        UUID wbId = request.workbookId();
        IWorkbookDao.WorkbookRow wb = workbookRepository.findById(wbId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy workbook"));

        ResourceRef wbRef = new ResourceRef(ResourceType.WORKBOOK, wbId);
        if (!permissionService.can(actor, Capability.SAVE, wbRef)
                && !permissionService.can(actor, Capability.WEB_EDIT, wbRef)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn không có quyền tạo dashboard trong workbook này");
        }

        DashboardDto created = dashboardRepository.create(
                wbId,
                request.name(),
                request.description(),
                request.definition(),
                actor.getId()
        );

        auditService.log(AuditEvent.of("DASHBOARD_CREATE", actor.getId(), actor.getEmail(),
                "DASHBOARD", created.id().toString()));

        return created;
    }


    @Transactional
    @Override
    public DashboardViewDto getDashboardView(UUID dashboardId, DavsUser actor) {
        DashboardDto dashboard = dashboardRepository.findById(dashboardId)
                .or(() -> vizRepository != null ? vizRepository.findDashboardById(dashboardId) : java.util.Optional.empty())
                .orElse(null);

        if (dashboard == null && workbookRepository != null) {
            List<DashboardDto> wbDashboards = dashboardRepository.findByWorkbookId(dashboardId);
            if (wbDashboards != null && !wbDashboards.isEmpty()) {
                dashboard = wbDashboards.get(0);
            } else {
                IWorkbookDao.WorkbookRow wb = workbookRepository.findById(dashboardId).orElse(null);
                if (wb != null) {
                    return buildWorkbookDashboardView(wb, actor);
                }
            }
        }

        if (dashboard == null) {
            if (dashboardId != null) {
                throw new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy dashboard để xem");
            }
            dashboard = dashboardRepository.findFirstActive()
                    .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_03, "Không tìm thấy dashboard để xem"));
        }

        ResourceRef dRef = new ResourceRef(ResourceType.DASHBOARD, dashboard.id());
        boolean inDefaultProject = isInDefaultProjectSafely(ResourceType.DASHBOARD, dashboard.id());
        if (!hasCapability(actor, Capability.VIEW, dRef, inDefaultProject)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn không có quyền xem dashboard này");
        }

        IWorkbookDao.WorkbookRow wb = workbookRepository != null && dashboard.workbookId() != null
                ? workbookRepository.findById(dashboard.workbookId()).orElse(null)
                : null;
        String workbookName = wb != null ? wb.name() : "Workbook";
        String effectiveDefinition = resolveEffectiveDefinition(wb, dashboard.definition());

        boolean canView = true;
        boolean canInteract = hasCapability(actor, Capability.INTERACT, dRef, inDefaultProject);
        boolean canFilter = hasCapability(actor, Capability.FILTER, dRef, inDefaultProject);
        boolean canDownload = hasCapability(actor, Capability.DOWNLOAD, dRef, inDefaultProject);
        boolean canComment = hasCapability(actor, Capability.COMMENT, dRef, inDefaultProject);
        boolean canWebEdit = hasCapability(actor, Capability.WEB_EDIT, dRef, inDefaultProject);

        auditService.log(AuditEvent.of("DASHBOARD_VIEW", actor.getId(), actor.getEmail(),
                "DASHBOARD", dashboard.id().toString()));
        boolean isFavorite = isFavoriteSafely(actor, ResourceType.DASHBOARD, dashboard.id());
        recordRecentViewSafely(actor, ResourceType.DASHBOARD, dashboard.id());
        List<DashboardTileDto> tiles = dashboard.tiles() != null ? dashboard.tiles() : List.of();
        List<DashboardActionDto> actions = dashboard.actions() != null ? dashboard.actions() : List.of();
        List<DashboardViewDto.SheetSummary> sheets = loadWorkbookSheets(dashboard.workbookId());

        return new DashboardViewDto(
                dashboard.id(),
                dashboard.workbookId(),
                workbookName,
                dashboard.name(),
                dashboard.description(),
                effectiveDefinition,
                Instant.now(),
                canView,
                canInteract,
                canFilter,
                canDownload,
                canComment,
                canWebEdit,
                Collections.emptyMap(),
                isFavorite,
                tiles,
                sheets,
                actions
        );
    }

    private DashboardViewDto buildWorkbookDashboardView(IWorkbookDao.WorkbookRow wb, DavsUser actor) {
        ResourceRef wbRef = ResourceRef.workbook(wb.id());
        boolean inDefaultProject = isInDefaultProjectSafely(ResourceType.WORKBOOK, wb.id());
        if (!hasCapability(actor, Capability.VIEW, wbRef, inDefaultProject)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn không có quyền xem workbook này");
        }
        boolean canInteract = hasCapability(actor, Capability.INTERACT, wbRef, inDefaultProject);
        boolean canFilter = hasCapability(actor, Capability.FILTER, wbRef, inDefaultProject);
        boolean canDownload = hasCapability(actor, Capability.DOWNLOAD, wbRef, inDefaultProject);
        boolean canComment = hasCapability(actor, Capability.COMMENT, wbRef, inDefaultProject);
        boolean canWebEdit = hasCapability(actor, Capability.WEB_EDIT, wbRef, inDefaultProject);

        auditService.log(AuditEvent.of("DASHBOARD_VIEW", actor.getId(), actor.getEmail(),
                "WORKBOOK", wb.id().toString()));
        boolean isFavorite = isFavoriteSafely(actor, ResourceType.WORKBOOK, wb.id());
        recordRecentViewSafely(actor, ResourceType.WORKBOOK, wb.id());

        String wbDef = resolveEffectiveDefinition(wb, null);
        List<DashboardViewDto.SheetSummary> sheets = loadWorkbookSheets(wb.id());

        return new DashboardViewDto(
                wb.id(),
                wb.id(),
                wb.name(),
                wb.name(),
                wb.description(),
                wbDef,
                wb.updatedAt() != null ? wb.updatedAt() : Instant.now(),
                true,
                canInteract,
                canFilter,
                canDownload,
                canComment,
                canWebEdit,
                Collections.emptyMap(),
                isFavorite,
                List.of(),
                sheets,
                List.of()
        );
    }

    private boolean hasCapability(
            DavsUser actor,
            Capability capability,
            ResourceRef ref,
            boolean inDefaultProject
    ) {
        if (actor == null || actor.getSiteRole() == null || capability == null || ref == null) {
            return false;
        }
        if (!actor.getSiteRole().supports(capability)) {
            return false;
        }
        if (permissionService == null) {
            return false;
        }
        if (permissionService.can(actor, capability, ref)) {
            return true;
        }
        if (inDefaultProject && DEFAULT_PROJECT_VIEWER_CAPABILITIES.contains(capability)) {
            return !permissionService.hasExplicitDeny(actor, capability, ref);
        }
        return false;
    }

    private boolean isInDefaultProjectSafely(ResourceType type, UUID resourceId) {
        if (portalService == null || type == null || resourceId == null) {
            return false;
        }
        try {
            return portalService.isInDefaultProject(type, resourceId);
        } catch (Exception ex) {
            log.debug("Could not check default project flag for {} {}: {}", type, resourceId, ex.getMessage());
            return false;
        }
    }

    private boolean isFavoriteSafely(DavsUser actor, ResourceType type, UUID resourceId) {
        if (portalService == null || actor == null || actor.getId() == null || type == null || resourceId == null) {
            return false;
        }
        try {
            return portalService.isFavorite(actor, type, resourceId);
        } catch (Exception ex) {
            log.debug("Could not check favorite status for {} {}: {}", type, resourceId, ex.getMessage());
            return false;
        }
    }

    private List<DashboardViewDto.SheetSummary> loadWorkbookSheets(UUID workbookId) {
        if (vizRepository == null || workbookId == null) {
            return List.of();
        }
        List<SheetDto> rawSheets = vizRepository.listSheets(workbookId);
        if (rawSheets == null || rawSheets.isEmpty()) {
            return List.of();
        }
        List<DashboardViewDto.SheetSummary> summaries = new ArrayList<>(rawSheets.size());
        for (SheetDto sheet : rawSheets) {
            if (sheet != null && sheet.id() != null) {
                summaries.add(new DashboardViewDto.SheetSummary(
                        sheet.id(),
                        sheet.name(),
                        sheet.config()
                ));
            }
        }
        return summaries;
    }

    private void recordRecentViewSafely(DavsUser actor, ResourceType type, UUID resourceId) {
        if (portalService == null || actor == null || actor.getId() == null || type == null || resourceId == null) {
            return;
        }
        try {
            portalService.recordRecentView(actor, type, resourceId);
        } catch (Exception ex) {
            log.debug("Could not record recent view for {} {}: {}", type, resourceId, ex.getMessage());
        }
    }

    private String resolveEffectiveDefinition(IWorkbookDao.WorkbookRow wb, String currentDef) {
        if (hasWorkbookPreviewDefinition(currentDef)) {
            return currentDef;
        }
        if (wb == null) {
            return currentDef != null ? currentDef : "{}";
        }
        if (workbookRepository != null) {
            String fromDb = workbookRepository.findDefinitionById(wb.id()).orElse(null);
            if (hasWorkbookPreviewDefinition(fromDb)) {
                return fromDb;
            }
            if (storageService != null
                    && !DEFAULT_SAMPLE_WORKBOOK_ID.equals(wb.id())
                    && !DEFAULT_Q4_SAMPLE_WORKBOOK_ID.equals(wb.id())) {
                Optional<IWorkbookDao.VersionRow> versionOpt = workbookRepository.findVersion(
                        wb.id(),
                        wb.currentVersion(),
                        wb.currentVersion()
                );
                if (versionOpt.isPresent()) {
                    IWorkbookDao.VersionRow version = versionOpt.get();
                    if (version.objectKey() != null
                            && !version.objectKey().isBlank()
                            && version.sizeBytes() > 0
                            && version.sizeBytes() <= MAX_LAZY_EXTRACT_BYTES) {
                        try (InputStream is = storageService.get(Bucket.WORKBOOKS, version.objectKey())) {
                            byte[] bytes = is.readAllBytes();
                            ObjectMapper mapper = objectMapper != null ? objectMapper : new ObjectMapper();
                            String extracted = WorkbookDataExtractor.buildDefinitionJson(
                                    version.fileName() != null ? version.fileName() : wb.fileName(),
                                    bytes,
                                    version.sizeBytes(),
                                    mapper
                            );
                            if (hasWorkbookPreviewDefinition(extracted)) {
                                return extracted;
                            }
                        } catch (Exception ex) {
                            log.debug("Lazy workbook extraction skipped for {}: {}", wb.id(), ex.getMessage());
                        }
                    }
                }
            }
        }
        if (DEFAULT_SAMPLE_WORKBOOK_ID.equals(wb.id())
                || DEFAULT_Q4_SAMPLE_WORKBOOK_ID.equals(wb.id())) {
            return currentDef != null ? currentDef : "{}";
        }
        String safeFileName = wb.fileName() != null ? wb.fileName().replace("\"", "") : "";
        return "{\"fileName\":\"" + safeFileName
                + "\",\"sizeBytes\":" + wb.sizeBytes()
                + ",\"previewType\":\"FILE\"}";
    }

    private boolean hasWorkbookPreviewDefinition(String definition) {
        if (definition == null) {
            return false;
        }
        String trimmed = definition.trim();
        if (trimmed.isEmpty() || "{}".equals(trimmed)) {
            return false;
        }
        return trimmed.contains("\"previewType\"") || trimmed.contains("\"primarySeries\"");
    }


    @Transactional(readOnly = true)
    @Override
    public QueryResultDto executeQuery(QueryRequest request, DavsUser actor) {
        if (request == null) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Dữ liệu truy vấn không được để trống.",
                    List.of()
            );
        }
        if (request.dashboardId() != null) {
            UUID targetId = request.dashboardId();
            ResourceRef dRef = ResourceRef.dashboard(targetId);
            boolean inDefaultDashboard = isInDefaultProjectSafely(ResourceType.DASHBOARD, targetId);
            boolean allowed = hasCapability(actor, Capability.VIEW, dRef, inDefaultDashboard);
            if (!allowed && dashboardRepository != null && workbookRepository != null
                    && dashboardRepository.findById(targetId).isEmpty()
                    && workbookRepository.findById(targetId).isPresent()) {
                boolean inDefaultWb = isInDefaultProjectSafely(ResourceType.WORKBOOK, targetId);
                allowed = hasCapability(actor, Capability.VIEW, ResourceRef.workbook(targetId), inDefaultWb);
            }
            if (!allowed) {
                throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn không có quyền truy cập dữ liệu dashboard");
            }
        }

        Map<String, Object> filters = request.filters() != null ? request.filters() : Collections.emptyMap();
        Map<String, Object> parameters = request.parameters() != null ? request.parameters() : Collections.emptyMap();

        String region = String.valueOf(filters.getOrDefault("region", "Tất cả vùng"));
        int topProducts = 10;
        if (parameters.containsKey("topProducts")) {
            try {
                topProducts = Integer.parseInt(String.valueOf(parameters.get("topProducts")));
            } catch (Exception ignored) {
            }
        }

        double multiplier = 1.0;
        if ("Miền Nam".equalsIgnoreCase(region)) {
            multiplier = 0.72;
        } else if ("Miền Bắc".equalsIgnoreCase(region)) {
            multiplier = 0.63;
        } else if ("Miền Trung".equalsIgnoreCase(region)) {
            multiplier = 0.85;
        }

        List<Map<String, Object>> data = new ArrayList<>();
        int[] baseMonthly = {82, 96, 105, 118, 126, 138, 148, 156, 172, 188, 205, 240};
        String[] months = {"T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"};
        String[] sampleRegions = {
            "Miền Bắc", "Miền Nam", "Miền Trung", "Miền Bắc",
            "Miền Nam", "Miền Trung", "Miền Bắc", "Miền Nam",
            "Miền Bắc", "Miền Trung", "Miền Nam", "Miền Bắc"
        };

        for (int i = 0; i < months.length; i++) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("month", months[i]);
            row.put("value", Math.round(baseMonthly[i] * multiplier));
            row.put("region", "Tất cả vùng".equalsIgnoreCase(region) ? sampleRegions[i] : region);
            row.put("Vung", "Tất cả vùng".equalsIgnoreCase(region) ? sampleRegions[i] : region);
            data.add(row);
        }

        if (rowFilterProvider != null) {
            data = rowFilterProvider.applyRowFilters(DEFAULT_SAMPLE_DATASOURCE_ID, actor, data);
        }

        return new QueryResultDto(
                data,
                data.size(),
                Instant.now(),
                filters,
                false
        );
    }
}
