package vn.edu.davs.backend.viewer;


import vn.edu.davs.backend.service.impl.DashboardServiceImpl;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.DashboardActionDto;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.DashboardTileDto;
import vn.edu.davs.backend.dto.DashboardViewDto;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.dto.SheetDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ChartType;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.enu.SubjectType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;
import vn.edu.davs.backend.service.RowFilterProvider;
import vn.edu.davs.backend.service.impl.PermissionServiceImpl;
import vn.edu.davs.backend.service.impl.PortalServiceImpl;
import java.lang.reflect.Method;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DashboardViewTests {

    @Mock
    private IDashboardDao dashboardRepository;
    @Mock
    private IWorkbookDao workbookRepository;
    @Mock
    private PermissionService permissionService;
    @Mock
    private AuditService auditService;

    private DashboardService dashboardService;

    private final DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.vn", "Viewer User", SiteRole.VIEWER);
    private final UUID dashboardId = UUID.randomUUID();
    private final UUID workbookId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        dashboardService = new DashboardServiceImpl(
                dashboardRepository,
                workbookRepository,
                permissionService,
                auditService,
                new ObjectMapper()
        );
    }

    @Test
    void viewerCanViewDashboardAndReceiveEffectivePermissions() {
        DashboardDto dto = new DashboardDto(
                dashboardId, workbookId, "Tổng quan kinh doanh", "Mô tả", "{}", viewer.getId(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.VIEW), any(ResourceRef.class))).thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.INTERACT), any(ResourceRef.class))).thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.FILTER), any(ResourceRef.class))).thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), any(ResourceRef.class))).thenReturn(false);

        DashboardViewDto view = dashboardService.getDashboardView(dashboardId, viewer);

        assertThat(view).isNotNull();
        assertThat(view.name()).isEqualTo("Tổng quan kinh doanh");
        assertThat(view.canView()).isTrue();
        assertThat(view.canInteract()).isTrue();
        assertThat(view.canFilter()).isTrue();
        assertThat(view.canDownload()).isFalse();
        assertThat(view.dataAsOf()).isNotNull();
    }

    @Test
    void userWithoutViewPermissionIsForbiddenWithERR_PRJ_03() {
        DashboardDto dto = new DashboardDto(
                dashboardId, workbookId, "Báo cáo nội bộ", "Mô tả", "{}", UUID.randomUUID(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.VIEW), any(ResourceRef.class))).thenReturn(false);

        assertThatThrownBy(() -> dashboardService.getDashboardView(dashboardId, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);
    }

    @Test
    void executeQueryAppliesFiltersAndReturnsCorrectData() {
        when(permissionService.can(eq(viewer), eq(Capability.VIEW), any(ResourceRef.class))).thenReturn(true);

        QueryRequest req = new QueryRequest(
                dashboardId, null, Map.of("region", "Miền Bắc"), Map.of("topProducts", 5), null
        );

        QueryResultDto result = dashboardService.executeQuery(req, viewer);

        assertThat(result).isNotNull();
        assertThat(result.totalRows()).isEqualTo(5);
        assertThat(result.data()).allSatisfy(row -> assertThat(row.get("region")).isEqualTo("Miền Bắc"));
        int totalValue = result.data().stream().mapToInt(row -> ((Number) row.get("value")).intValue()).sum();
        assertThat(totalValue).isEqualTo(760);
        assertThat(result.appliedFilters()).containsEntry("region", "Miền Bắc");
        assertThat(result.dataAsOf()).isNotNull();
    }

    @Test
    void q4SampleDashboardPreservesInteractiveDefinitionWithoutOverwritingAsStaticFileCard() {
        UUID q4WbId = UUID.fromString("00000000-0000-0000-0000-000000000401");
        UUID q4DashId = UUID.fromString("00000000-0000-0000-0000-000000000501");
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Site Admin", SiteRole.SITE_ADMIN);
        String q4Def = "{\"title\":\"Tổng quan kinh doanh\",\"sheets\":[{\"id\":\"sheet-1\"}]}";
        DashboardDto q4Dash = new DashboardDto(
                q4DashId, q4WbId, "Tổng quan kinh doanh", "Dashboard Q4", q4Def,
                admin.getId(), Instant.now(), Instant.now()
        );
        IWorkbookDao.WorkbookRow q4WbRow = new IWorkbookDao.WorkbookRow(
                q4WbId, UUID.randomUUID(), "Default", "Báo cáo bán hàng Q4", "Dashboard Q4",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                0L, "Báo cáo bán hàng Q4.twb", Instant.now(), Instant.now()
        );

        when(dashboardRepository.findById(q4DashId)).thenReturn(Optional.of(q4Dash));
        when(workbookRepository.findById(q4WbId)).thenReturn(Optional.of(q4WbRow));
        when(permissionService.can(eq(admin), any(Capability.class), any(ResourceRef.class))).thenReturn(true);

        DashboardViewDto view = dashboardService.getDashboardView(q4DashId, admin);

        assertThat(view.definition()).isEqualTo(q4Def);
        assertThat(view.definition()).doesNotContain("\"previewType\":\"FILE\"");
    }

    @Test
    void getDashboardViewTransactionIsWritableForAuditLoggingAndSupportsWorkbooks() throws NoSuchMethodException {
        Method interfaceMethod = DashboardService.class.getDeclaredMethod("getDashboardView", UUID.class, DavsUser.class);
        Method implMethod = DashboardServiceImpl.class.getDeclaredMethod("getDashboardView", UUID.class, DavsUser.class);
        Transactional ifaceTx = interfaceMethod.getAnnotation(Transactional.class);
        Transactional implTx = implMethod.getAnnotation(Transactional.class);

        assertThat(ifaceTx).isNotNull();
        assertThat(ifaceTx.readOnly()).isFalse();
        assertThat(implTx).isNotNull();
        assertThat(implTx.readOnly()).isFalse();

        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Site Admin", SiteRole.SITE_ADMIN);
        UUID wbId = UUID.fromString("ed7a2861-5e27-48bd-85f5-1ed52608f015");
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                wbId, UUID.randomUUID(), "Default", "Online Retail", "Sales workbook",
                2, admin.getId(), admin.getFullName(), "IMPORTED", false,
                23715344L, "Online_Retail.xlsx", Instant.now(), Instant.now()
        );
        String wbDef = "{\"fileName\":\"Online_Retail.xlsx\",\"previewType\":\"TABULAR\","
                + "\"columns\":[\"InvoiceNo\",\"Country\"],\"totalRows\":100,"
                + "\"sampleRows\":[{\"InvoiceNo\":\"536365\",\"Country\":\"United Kingdom\"}],"
                + "\"primarySeries\":[{\"name\":\"United Kingdom\",\"value\":6}]}";

        when(dashboardRepository.findById(wbId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(wbId)).thenReturn(List.of());
        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(wbId)).thenReturn(Optional.of(wbDef));
        when(permissionService.can(eq(admin), any(Capability.class), eq(ResourceRef.workbook(wbId)))).thenReturn(true);

        DashboardViewDto view = dashboardService.getDashboardView(wbId, admin);

        assertThat(view.id()).isEqualTo(wbId);
        assertThat(view.workbookId()).isEqualTo(wbId);
        assertThat(view.name()).isEqualTo("Online Retail");
        assertThat(view.canDownload()).isTrue();
        assertThat(view.definition()).contains("Online_Retail.xlsx");

        ArgumentCaptor<AuditEvent> auditCaptor = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditService).log(auditCaptor.capture());
        assertThat(auditCaptor.getValue().action()).isEqualTo("DASHBOARD_VIEW");
        assertThat(auditCaptor.getValue().resourceType()).isEqualTo("WORKBOOK");
        assertThat(auditCaptor.getValue().resourceId()).isEqualTo(wbId.toString());
    }

    @Test
    void getDashboardViewPopulatesContractBFieldsAndSerializesExactJsonShape() throws Exception {
        VizRepository vizRepository = mock(VizRepository.class);
        IPortalDao portalDao = mock(IPortalDao.class);
        PortalService realPortalService = new PortalServiceImpl(portalDao, permissionService);
        ObjectMapper springMapper = new ObjectMapper().findAndRegisterModules();

        DashboardService service = new DashboardServiceImpl(
                vizRepository,
                dashboardRepository,
                workbookRepository,
                permissionService,
                auditService,
                springMapper,
                null,
                null,
                realPortalService
        );

        UUID sheetId = UUID.randomUUID();
        DashboardTileDto tile = new DashboardTileDto(
                "tile-1",
                sheetId,
                "Doanh số theo Quốc gia",
                "SHEET",
                0,
                0,
                6,
                4,
                null,
                true,
                Map.of("metric", "Quantity")
        );
        DashboardActionDto action = new DashboardActionDto(
                "act-1",
                "Lọc theo Quốc gia",
                "FILTER",
                sheetId,
                null,
                "SELECT",
                null,
                null,
                List.of("Country")
        );
        DashboardDto dash = new DashboardDto(
                dashboardId,
                workbookId,
                "Executive Overview",
                "Mô tả",
                "FIXED",
                1366,
                768,
                List.of(tile),
                List.of(action),
                "{}",
                viewer.getId(),
                Instant.now(),
                Instant.now()
        );
        SheetDto sheet = new SheetDto(
                sheetId,
                workbookId,
                "Doanh số theo Quốc gia",
                ChartType.BAR,
                Map.of("chartType", "BAR", "columns", List.of("Country")),
                null,
                Instant.now(),
                Instant.now()
        );

        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dash));
        when(permissionService.can(eq(viewer), eq(Capability.VIEW), eq(ResourceRef.dashboard(dashboardId))))
                .thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.INTERACT), eq(ResourceRef.dashboard(dashboardId))))
                .thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.FILTER), eq(ResourceRef.dashboard(dashboardId))))
                .thenReturn(true);
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), eq(ResourceRef.dashboard(dashboardId))))
                .thenReturn(false);
        when(permissionService.can(eq(viewer), eq(Capability.COMMENT), eq(ResourceRef.dashboard(dashboardId))))
                .thenReturn(true);
        when(portalDao.existsFavorite(viewer.getId(), ResourceType.DASHBOARD, dashboardId)).thenReturn(true);
        when(vizRepository.listSheets(workbookId)).thenReturn(List.of(sheet));

        DashboardViewDto view = service.getDashboardView(dashboardId, viewer);

        assertThat(view.isFavorite()).isTrue();
        assertThat(view.tiles()).hasSize(1);
        assertThat(view.tiles().get(0).useAsFilter()).isTrue();
        assertThat(view.sheets()).hasSize(1);
        assertThat(view.sheets().get(0).id()).isEqualTo(sheetId);
        assertThat(view.sheets().get(0).name()).isEqualTo("Doanh số theo Quốc gia");
        assertThat(view.sheets().get(0).config()).containsEntry("chartType", "BAR");
        assertThat(view.actions()).hasSize(1);
        assertThat(view.actions().get(0).name()).isEqualTo("Lọc theo Quốc gia");

        // Verify JSON shape matches Contract B item 5 under Spring Boot's Jackson modules
        String json = springMapper.writeValueAsString(view);
        JsonNode root = springMapper.readTree(json);
        assertThat(root.has("isFavorite")).isTrue();
        assertThat(root.get("isFavorite").asBoolean()).isTrue();
        assertThat(root.has("favorite")).isFalse();
        assertThat(root.get("tiles").get(0).get("tileType").asText()).isEqualTo("SHEET");
        assertThat(root.get("tiles").get(0).get("width").asInt()).isEqualTo(6);
        assertThat(root.get("tiles").get(0).get("height").asInt()).isEqualTo(4);
        assertThat(root.get("tiles").get(0).get("useAsFilter").asBoolean()).isTrue();
        assertThat(root.get("tiles").get(0).get("config").get("metric").asText()).isEqualTo("Quantity");

        JsonNode sheetNode = root.get("sheets").get(0);
        assertThat(sheetNode.size()).isEqualTo(3);
        assertThat(sheetNode.has("id")).isTrue();
        assertThat(sheetNode.has("name")).isTrue();
        assertThat(sheetNode.has("config")).isTrue();
        assertThat(sheetNode.has("definition")).isFalse();
        assertThat(root.get("actions").get(0).get("name").asText()).isEqualTo("Lọc theo Quốc gia");

        // Round-trip deserialization succeeds cleanly
        DashboardViewDto roundTripped = springMapper.readValue(json, DashboardViewDto.class);
        assertThat(roundTripped.isFavorite()).isTrue();
        assertThat(roundTripped.tiles()).hasSize(1);
        assertThat(roundTripped.sheets()).hasSize(1);
        assertThat(roundTripped.actions()).hasSize(1);
    }

    @Test
    void workbookFallbackViewPopulatesIsFavoriteAndSheetsAndDegradesSafelyOnPortalError() {
        VizRepository vizRepository = mock(VizRepository.class);
        PortalService failingPortalService = mock(PortalService.class);
        DashboardService service = new DashboardServiceImpl(
                vizRepository,
                dashboardRepository,
                workbookRepository,
                permissionService,
                auditService,
                new ObjectMapper(),
                null,
                null,
                failingPortalService
        );

        UUID wbId = UUID.randomUUID();
        UUID sheetId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                wbId, UUID.randomUUID(), "Default", "Retail", "Desc",
                1, viewer.getId(), "Viewer", "IMPORTED", false, 512L,
                "retail.xlsx", Instant.now(), Instant.now()
        );
        SheetDto sheet = new SheetDto(
                sheetId, wbId, "Sheet 1", ChartType.LINE,
                Map.of("chartType", "LINE"), null, Instant.now(), Instant.now()
        );

        when(dashboardRepository.findById(wbId)).thenReturn(Optional.empty());
        when(vizRepository.findDashboardById(wbId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(wbId)).thenReturn(List.of());
        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(wbId)).thenReturn(Optional.of("{\"previewType\":\"TABULAR\"}"));
        when(permissionService.can(eq(viewer), any(Capability.class), eq(ResourceRef.workbook(wbId))))
                .thenReturn(true);
        when(failingPortalService.isFavorite(viewer, ResourceType.WORKBOOK, wbId))
                .thenThrow(new RuntimeException("Simulated favorite check error"));
        when(vizRepository.listSheets(wbId)).thenReturn(List.of(sheet));

        DashboardViewDto view = service.getDashboardView(wbId, viewer);

        assertThat(view.isFavorite()).isFalse();
        assertThat(view.tiles()).isEmpty();
        assertThat(view.actions()).isEmpty();
        assertThat(view.sheets()).hasSize(1);
        assertThat(view.sheets().get(0).id()).isEqualTo(sheetId);
        assertThat(view.sheets().get(0).name()).isEqualTo("Sheet 1");
    }

    @Test
    void defaultProjectGrantsViewerReadCapabilitiesNeverWebEditAndRespectsExplicitDeniesWithRealPermissionEngine() {
        UUID projectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        List<PermissionRule> rules = new ArrayList<>();
        // Even if an erroneous ALLOW WEB_EDIT rule exists for VIEWER, SiteRole.VIEWER ceiling enforces false
        rules.add(PermissionRule.of(SubjectType.USER, viewer.getId(),
                ResourceRef.dashboard(dashboardId), Capability.WEB_EDIT, Effect.ALLOW));

        PermissionService realPermissionService = buildRealPermissionService(
                projectId, workbookId, dashboardId, ownerId, PermissionMode.INHERIT,
                rules, Map.of(viewer.getId(), Set.of(groupId))
        );
        IPortalDao portalDao = mock(IPortalDao.class);
        when(portalDao.isInDefaultProject(ResourceType.DASHBOARD, dashboardId)).thenReturn(true);
        PortalService realPortalService = new PortalServiceImpl(portalDao, realPermissionService);
        AuditService localAudit = mock(AuditService.class);

        DashboardService service = new DashboardServiceImpl(
                null,
                dashboardRepository,
                workbookRepository,
                realPermissionService,
                localAudit,
                new ObjectMapper(),
                null,
                null,
                realPortalService
        );
        DashboardDto dash = new DashboardDto(
                dashboardId, workbookId, "Default Dashboard", "Desc", "{}",
                ownerId, Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dash));

        DashboardViewDto openView = service.getDashboardView(dashboardId, viewer);
        assertThat(openView.canView()).isTrue();
        assertThat(openView.canInteract()).isTrue();
        assertThat(openView.canFilter()).isTrue();
        assertThat(openView.canDownload()).isTrue();
        assertThat(openView.canComment()).isTrue();
        assertThat(openView.canWebEdit()).isFalse();

        // Add group DENY FILTER on dashboard + user DENY DOWNLOAD inherited from workbook
        rules.add(PermissionRule.of(SubjectType.GROUP, groupId,
                ResourceRef.dashboard(dashboardId), Capability.FILTER, Effect.DENY));
        rules.add(PermissionRule.of(SubjectType.USER, viewer.getId(),
                ResourceRef.workbook(workbookId), Capability.DOWNLOAD, Effect.DENY));

        DashboardViewDto restrictedView = service.getDashboardView(dashboardId, viewer);
        assertThat(restrictedView.canView()).isTrue();
        assertThat(restrictedView.canFilter()).isFalse();
        assertThat(restrictedView.canDownload()).isFalse();
        assertThat(restrictedView.canWebEdit()).isFalse();

        // Add group DENY VIEW on Default project -> 403 ERR-PRJ-03 and no audit/recent write
        AuditService deniedAudit = mock(AuditService.class);
        IPortalDao deniedPortalDao = mock(IPortalDao.class);
        when(deniedPortalDao.isInDefaultProject(ResourceType.DASHBOARD, dashboardId)).thenReturn(true);
        rules.add(PermissionRule.of(SubjectType.GROUP, groupId,
                ResourceRef.project(projectId), Capability.VIEW, Effect.DENY));

        DashboardService deniedService = new DashboardServiceImpl(
                null,
                dashboardRepository,
                workbookRepository,
                realPermissionService,
                deniedAudit,
                new ObjectMapper(),
                null,
                null,
                new PortalServiceImpl(deniedPortalDao, realPermissionService)
        );

        assertThatThrownBy(() -> deniedService.getDashboardView(dashboardId, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);
        verify(deniedAudit, never()).log(any());
        verify(deniedPortalDao, never()).upsertRecentView(any(), any(), any());
    }

    @Test
    void defaultProjectDoesNotGrantWebEditToNonOwnerExplorerWhileOwnerAndAdminReceiveWebEdit() {
        UUID projectId = UUID.randomUUID();
        DavsUser ownerExplorer = DavsUser.of(UUID.randomUUID(), "owner@davs.vn", "Owner", SiteRole.EXPLORER);
        DavsUser otherExplorer = DavsUser.of(UUID.randomUUID(), "other@davs.vn", "Other", SiteRole.EXPLORER);
        DavsUser siteAdmin = DavsUser.of(UUID.randomUUID(), "admin@davs.vn", "Admin", SiteRole.SITE_ADMIN);

        PermissionService realPermissionService = buildRealPermissionService(
                projectId, workbookId, dashboardId, ownerExplorer.getId(), PermissionMode.INHERIT,
                List.of(), Map.of()
        );
        IPortalDao portalDao = mock(IPortalDao.class);
        when(portalDao.isInDefaultProject(ResourceType.DASHBOARD, dashboardId)).thenReturn(true);
        PortalService realPortalService = new PortalServiceImpl(portalDao, realPermissionService);

        DashboardService service = new DashboardServiceImpl(
                null,
                dashboardRepository,
                workbookRepository,
                realPermissionService,
                auditService,
                new ObjectMapper(),
                null,
                null,
                realPortalService
        );
        DashboardDto dash = new DashboardDto(
                dashboardId, workbookId, "Default Sales", "Desc", "{}",
                ownerExplorer.getId(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dash));

        DashboardViewDto nonOwnerView = service.getDashboardView(dashboardId, otherExplorer);
        assertThat(nonOwnerView.canView()).isTrue();
        assertThat(nonOwnerView.canFilter()).isTrue();
        assertThat(nonOwnerView.canDownload()).isTrue();
        assertThat(nonOwnerView.canWebEdit()).isFalse();

        DashboardViewDto ownerView = service.getDashboardView(dashboardId, ownerExplorer);
        assertThat(ownerView.canView()).isTrue();
        assertThat(ownerView.canWebEdit()).isTrue();

        DashboardViewDto adminView = service.getDashboardView(dashboardId, siteAdmin);
        assertThat(adminView.canView()).isTrue();
        assertThat(adminView.canWebEdit()).isTrue();
    }

    @Test
    void privateProjectEnforcesStrictAllowDenyAndLockedProjectRulesWithRealPermissionEngine() {
        UUID privateProjectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        DavsUser explorer = DavsUser.of(UUID.randomUUID(), "explorer@davs.vn", "Explorer", SiteRole.EXPLORER);

        List<PermissionRule> rules = List.of(
                PermissionRule.of(SubjectType.USER, explorer.getId(),
                        ResourceRef.project(privateProjectId), Capability.VIEW, Effect.ALLOW),
                PermissionRule.of(SubjectType.USER, explorer.getId(),
                        ResourceRef.project(privateProjectId), Capability.WEB_EDIT, Effect.ALLOW),
                PermissionRule.of(SubjectType.USER, explorer.getId(),
                        ResourceRef.project(privateProjectId), Capability.DOWNLOAD, Effect.DENY),
                // Child ALLOW DOWNLOAD must be ignored because parent project is LOCKED
                PermissionRule.of(SubjectType.USER, explorer.getId(),
                        ResourceRef.dashboard(dashboardId), Capability.DOWNLOAD, Effect.ALLOW)
        );
        PermissionService realPermissionService = buildRealPermissionService(
                privateProjectId, workbookId, dashboardId, ownerId, PermissionMode.LOCKED,
                rules, Map.of()
        );
        IPortalDao portalDao = mock(IPortalDao.class);
        when(portalDao.isInDefaultProject(ResourceType.DASHBOARD, dashboardId)).thenReturn(false);
        PortalService realPortalService = new PortalServiceImpl(portalDao, realPermissionService);

        DashboardService service = new DashboardServiceImpl(
                null,
                dashboardRepository,
                workbookRepository,
                realPermissionService,
                auditService,
                new ObjectMapper(),
                null,
                null,
                realPortalService
        );
        DashboardDto dash = new DashboardDto(
                dashboardId, workbookId, "Private Finance", "Desc", "{}",
                ownerId, Instant.now(), Instant.now()
        );
        IWorkbookDao.WorkbookRow misleadingNamedPrivateWb = new IWorkbookDao.WorkbookRow(
                workbookId, privateProjectId, "Default", "Private Finance WB", "Desc",
                1, ownerId, "Owner", "IMPORTED", false, 512L, "fin.xlsx", Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dash));
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(misleadingNamedPrivateWb));

        // Viewer without explicit ALLOW is forbidden even if project name happens to be "Default"
        assertThatThrownBy(() -> service.getDashboardView(dashboardId, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);

        DashboardViewDto explorerView = service.getDashboardView(dashboardId, explorer);
        assertThat(explorerView.canView()).isTrue();
        assertThat(explorerView.canWebEdit()).isTrue();
        assertThat(explorerView.canDownload()).isFalse();
    }

    @Test
    void executeQuerySyncsDefaultProjectPermissionsBlocksExplicitDenyAndPreservesRls() {
        UUID projectId = UUID.randomUUID();
        UUID ownerId = UUID.randomUUID();
        List<PermissionRule> rules = new ArrayList<>();
        PermissionService realPermissionService = buildRealPermissionService(
                projectId, workbookId, dashboardId, ownerId, PermissionMode.INHERIT,
                rules, Map.of()
        );
        IPortalDao portalDao = mock(IPortalDao.class);
        when(portalDao.isInDefaultProject(ResourceType.DASHBOARD, dashboardId)).thenReturn(true);
        when(portalDao.isInDefaultProject(ResourceType.WORKBOOK, workbookId)).thenReturn(true);
        PortalService realPortalService = new PortalServiceImpl(portalDao, realPermissionService);

        RowFilterProvider rlsProvider = new RowFilterProvider() {
            @Override
            public boolean isRlsEnabled(UUID datasourceId) {
                return true;
            }

            @Override
            public Map<String, List<String>> resolveRowFilters(UUID datasourceId, DavsUser actor) {
                return Map.of("Vung", List.of("Miền Bắc"));
            }

            @Override
            public List<Map<String, Object>> applyRowFilters(
                    UUID datasourceId,
                    DavsUser actor,
                    List<Map<String, Object>> rows
            ) {
                return rows.stream()
                        .filter(row -> "Miền Bắc".equals(row.get("Vung")))
                        .toList();
            }

            @Override
            public String buildSqlWhereClause(
                    UUID datasourceId,
                    DavsUser actor,
                    Map<String, String> allowedFieldMapping,
                    List<Object> sqlParams
            ) {
                return "";
            }
        };

        DashboardService service = new DashboardServiceImpl(
                null,
                dashboardRepository,
                workbookRepository,
                realPermissionService,
                auditService,
                new ObjectMapper(),
                rlsProvider,
                null,
                realPortalService
        );

        // VIEWER in Default project can query dashboard and still gets RLS-filtered rows
        QueryResultDto defaultResult = service.executeQuery(
                new QueryRequest(dashboardId, null, Map.of("region", "Tất cả vùng"), Map.of(), null),
                viewer
        );
        assertThat(defaultResult.data()).isNotEmpty();
        assertThat(defaultResult.data()).allMatch(r -> "Miền Bắc".equals(r.get("Vung")));

        // Explicit DENY VIEW on dashboard blocks executeQuery without falling back to workbook
        DashboardDto dash = new DashboardDto(
                dashboardId, workbookId, "Default Sales", "Desc", "{}",
                ownerId, Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dash));
        rules.add(PermissionRule.of(SubjectType.USER, viewer.getId(),
                ResourceRef.dashboard(dashboardId), Capability.VIEW, Effect.DENY));

        assertThatThrownBy(() -> service.executeQuery(
                new QueryRequest(dashboardId, null, Map.of(), Map.of(), null), viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);

        // Workbook fallback in Default project succeeds with RLS when no dashboard row exists
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, projectId, "Default", "Workbook", "Desc",
                1, ownerId, "Owner", "IMPORTED", false, 512L, "wb.xlsx", Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));

        QueryResultDto wbResult = service.executeQuery(
                new QueryRequest(workbookId, null, Map.of("region", "Tất cả vùng"), Map.of(), null),
                viewer
        );
        assertThat(wbResult.data()).isNotEmpty();
        assertThat(wbResult.data()).allMatch(r -> "Miền Bắc".equals(r.get("Vung")));

        // Explicit DENY VIEW on workbook blocks workbook fallback executeQuery
        rules.add(PermissionRule.of(SubjectType.USER, viewer.getId(),
                ResourceRef.workbook(workbookId), Capability.VIEW, Effect.DENY));
        assertThatThrownBy(() -> service.executeQuery(
                new QueryRequest(workbookId, null, Map.of(), Map.of(), null), viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);
    }

    private PermissionService buildRealPermissionService(
            UUID projectId,
            UUID wbId,
            UUID dashId,
            UUID ownerId,
            PermissionMode projectMode,
            List<PermissionRule> rules,
            Map<UUID, Set<UUID>> userGroups
    ) {
        PermissionRuleStore ruleStore = (resource, userId, groupIds) -> rules.stream()
                .filter(rule -> rule.resourceType() == resource.type()
                        && rule.resourceId().equals(resource.id())
                        && ((rule.subjectType() == SubjectType.USER && rule.subjectId().equals(userId))
                                || (rule.subjectType() == SubjectType.GROUP && groupIds.contains(rule.subjectId()))))
                .toList();
        GroupMembershipProvider groupProvider = userId -> userGroups.getOrDefault(userId, Set.of());

        ResourceMetadataResolver projectResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.PROJECT;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID id) {
                return projectId.equals(id)
                        ? Optional.of(ResourceMetadata.project(projectId, ownerId, null, projectMode))
                        : Optional.empty();
            }
        };
        ResourceMetadataResolver workbookResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.WORKBOOK;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID id) {
                return wbId.equals(id)
                        ? Optional.of(ResourceMetadata.of(
                                ResourceRef.workbook(wbId), ownerId, ResourceRef.project(projectId),
                                PermissionMode.INHERIT))
                        : Optional.empty();
            }
        };
        ResourceMetadataResolver dashboardResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.DASHBOARD;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID id) {
                return dashId.equals(id)
                        ? Optional.of(ResourceMetadata.of(
                                ResourceRef.dashboard(dashId), ownerId, ResourceRef.workbook(wbId),
                                PermissionMode.INHERIT))
                        : Optional.empty();
            }
        };
        return new PermissionServiceImpl(
                ruleStore,
                groupProvider,
                List.of(projectResolver, workbookResolver, dashboardResolver)
        );
    }
}
