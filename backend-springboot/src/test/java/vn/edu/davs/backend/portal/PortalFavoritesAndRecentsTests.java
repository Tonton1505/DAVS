package vn.edu.davs.backend.portal;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.impl.PortalDaoImpl;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.PermissionMode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.enu.SubjectType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceMetadata;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.rest.impl.PortalRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.PortalService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.impl.DashboardServiceImpl;
import vn.edu.davs.backend.service.impl.PermissionServiceImpl;
import vn.edu.davs.backend.service.impl.PortalServiceImpl;
import vn.edu.davs.backend.service.impl.WorkbookServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class PortalFavoritesAndRecentsTests {

    @Mock
    private PermissionService permissionService;

    private InMemoryPortalDao portalDao;
    private PortalService portalService;
    private MockMvc mockMvc;
    private DavsUser currentActor;

    private final DavsUser userA = DavsUser.of(UUID.randomUUID(), "alice@davs.vn", "Alice", SiteRole.EXPLORER);
    private final DavsUser userB = DavsUser.of(UUID.randomUUID(), "bob@davs.vn", "Bob", SiteRole.VIEWER);
    private final UUID workbookId = UUID.randomUUID();
    private final UUID dashboardId = UUID.randomUUID();
    private final UUID projectId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        portalDao = new InMemoryPortalDao();
        portalDao.putResource(
                ResourceType.WORKBOOK,
                workbookId,
                "Online Retail",
                "Default",
                Instant.parse("2026-12-06T10:00:00Z")
        );
        portalDao.putResource(
                ResourceType.DASHBOARD,
                dashboardId,
                "Executive Overview",
                "Sales",
                Instant.parse("2026-12-06T11:00:00Z")
        );
        portalDao.putResource(
                ResourceType.PROJECT,
                projectId,
                "Marketing",
                "Root",
                Instant.parse("2026-12-06T09:00:00Z")
        );

        portalService = new PortalServiceImpl(portalDao, permissionService);
        currentActor = userA;

        mockMvc = MockMvcBuilders.standaloneSetup(new PortalRestImpl(portalService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                                && DavsUser.class.isAssignableFrom(parameter.getParameterType());
                    }

                    @Override
                    public Object resolveArgument(
                            MethodParameter parameter,
                            ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest,
                            WebDataBinderFactory binderFactory
                    ) {
                        return currentActor;
                    }
                })
                .build();

        lenient().when(permissionService.can(any(), eq(Capability.VIEW), any(ResourceRef.class))).thenReturn(true);
    }

    @Test
    void toggleFavoriteAddsRemovesAndIsolatesByUser() throws Exception {
        String body = """
                {
                  "resourceType": "WORKBOOK",
                  "resourceId": "%s"
                }
                """.formatted(workbookId);

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.favorited").value(true));

        mockMvc.perform(get("/api/v1/favorites"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].resourceType").value("WORKBOOK"))
                .andExpect(jsonPath("$[0].resourceId").value(workbookId.toString()))
                .andExpect(jsonPath("$[0].name").value("Online Retail"))
                .andExpect(jsonPath("$[0].projectName").value("Default"))
                .andExpect(jsonPath("$[0].updatedAt").exists());

        currentActor = userB;
        mockMvc.perform(get("/api/v1/favorites"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));

        currentActor = userA;
        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.favorited").value(false));

        mockMvc.perform(get("/api/v1/favorites"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void toggleFavoriteRejectsUnsupportedOrInvalidResourceTypeAndMissingResourceId() throws Exception {
        String datasourceBody = """
                {
                  "resourceType": "DATASOURCE",
                  "resourceId": "%s"
                }
                """.formatted(workbookId);

        MvcResult datasourceResult = mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(datasourceBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"))
                .andReturn();
        assertThat(datasourceResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("PROJECT, WORKBOOK hoặc DASHBOARD");

        String invalidBody = """
                {
                  "resourceType": "INVALID_TYPE",
                  "resourceId": "%s"
                }
                """.formatted(workbookId);

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"));

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resourceType\":\"WORKBOOK\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void toggleFavoriteChecksExistenceAndViewPermission() throws Exception {
        UUID missingId = UUID.randomUUID();
        String missingBody = """
                {
                  "resourceType": "WORKBOOK",
                  "resourceId": "%s"
                }
                """.formatted(missingId);

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(missingBody))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR-HTTP-404"));

        when(permissionService.can(userB, Capability.VIEW, new ResourceRef(ResourceType.DASHBOARD, dashboardId)))
                .thenReturn(false);

        currentActor = userB;
        String forbiddenBody = """
                {
                  "resourceType": "DASHBOARD",
                  "resourceId": "%s"
                }
                """.formatted(dashboardId);

        mockMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forbiddenBody))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
    }

    @Test
    void listFavoritesAndRecentsFilterDeniedResourcesRespectOrderAndClampLimit() throws Exception {
        portalService.recordRecentView(userA, ResourceType.PROJECT, projectId);
        Thread.sleep(5);
        portalService.recordRecentView(userA, ResourceType.WORKBOOK, workbookId);
        Thread.sleep(5);
        portalService.recordRecentView(userA, ResourceType.DASHBOARD, dashboardId);

        when(permissionService.can(userA, Capability.VIEW, ResourceRef.dashboard(dashboardId))).thenReturn(false);

        mockMvc.perform(get("/api/v1/recents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].resourceType").value("WORKBOOK"))
                .andExpect(jsonPath("$[0].resourceId").value(workbookId.toString()))
                .andExpect(jsonPath("$[0].name").value("Online Retail"))
                .andExpect(jsonPath("$[0].projectName").value("Default"))
                .andExpect(jsonPath("$[0].updatedAt").exists())
                .andExpect(jsonPath("$[0].viewedAt").exists())
                .andExpect(jsonPath("$[1].resourceId").value(projectId.toString()));

        mockMvc.perform(get("/api/v1/recents").param("limit", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].resourceId").value(workbookId.toString()));

        currentActor = userB;
        mockMvc.perform(get("/api/v1/recents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        IPortalDao spyDao = mock(IPortalDao.class);
        PortalServiceImpl serviceWithMock = new PortalServiceImpl(spyDao, permissionService);
        when(spyDao.listRecentRows(userA.getId(), 100)).thenReturn(List.of(
                new IPortalDao.PortalResourceRow(
                        new PortalResourceItemDto("WORKBOOK", workbookId, "Online Retail", "Default",
                                Instant.now(), Instant.now()),
                        false
                ),
                new IPortalDao.PortalResourceRow(
                        new PortalResourceItemDto("PROJECT", projectId, "Marketing", "Root",
                                Instant.now(), Instant.now()),
                        false
                )
        ));
        assertThat(serviceWithMock.listRecents(userA, 500)).hasSize(2);
        assertThat(serviceWithMock.listRecents(userA, 1)).hasSize(1);
        verify(spyDao, org.mockito.Mockito.times(2)).listRecentRows(userA.getId(), 100);
    }

    @Test
    void defaultProjectResourcesAllowNonAdminFavoritesAndRecentsUnlessExplicitlyDeniedWithRealPermissionService()
            throws Exception {
        UUID adminId = UUID.randomUUID();
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);
        DavsUser explorer = DavsUser.of(UUID.randomUUID(), "explorer@davs.local", "Explorer", SiteRole.EXPLORER);
        DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        UUID restrictedGroupId = UUID.randomUUID();

        UUID defaultProjectId = UUID.randomUUID();
        UUID defaultWorkbookId = UUID.randomUUID();
        UUID defaultDashboardId = UUID.randomUUID();
        UUID privateProjectId = UUID.randomUUID();
        UUID privateWorkbookId = UUID.randomUUID();

        List<PermissionRule> rules = new ArrayList<>();
        PermissionRuleStore realRuleStore = (resource, uid, groupIds) -> rules.stream()
                .filter(r -> r.resourceType() == resource.type() && r.resourceId().equals(resource.id()))
                .filter(r -> (r.subjectType() == SubjectType.USER && r.subjectId().equals(uid))
                        || (r.subjectType() == SubjectType.GROUP && groupIds.contains(r.subjectId())))
                .toList();
        GroupMembershipProvider realGroupProvider = uid ->
                viewer.getId().equals(uid) ? Set.of(restrictedGroupId) : Set.of();

        Map<ResourceRef, ResourceMetadata> metadata = new HashMap<>();
        metadata.put(ResourceRef.project(defaultProjectId), new ResourceMetadata(
                ResourceRef.project(defaultProjectId), adminId, null, PermissionMode.CUSTOM));
        metadata.put(ResourceRef.workbook(defaultWorkbookId), new ResourceMetadata(
                ResourceRef.workbook(defaultWorkbookId), adminId,
                ResourceRef.project(defaultProjectId), PermissionMode.INHERIT));
        metadata.put(ResourceRef.dashboard(defaultDashboardId), new ResourceMetadata(
                ResourceRef.dashboard(defaultDashboardId), adminId,
                ResourceRef.workbook(defaultWorkbookId), PermissionMode.INHERIT));
        metadata.put(ResourceRef.project(privateProjectId), new ResourceMetadata(
                ResourceRef.project(privateProjectId), adminId, null, PermissionMode.CUSTOM));
        metadata.put(ResourceRef.workbook(privateWorkbookId), new ResourceMetadata(
                ResourceRef.workbook(privateWorkbookId), adminId,
                ResourceRef.project(privateProjectId), PermissionMode.INHERIT));

        PermissionServiceImpl realPermissionService = new PermissionServiceImpl(
                realRuleStore,
                realGroupProvider,
                List.of(
                        resolverOf(ResourceType.PROJECT, metadata),
                        resolverOf(ResourceType.WORKBOOK, metadata),
                        resolverOf(ResourceType.DASHBOARD, metadata)
                )
        );

        InMemoryPortalDao realFlowDao = new InMemoryPortalDao();
        Instant updatedAt = Instant.parse("2026-12-08T10:00:00Z");
        realFlowDao.putResource(ResourceType.PROJECT, defaultProjectId, "Default", null, updatedAt, true);
        realFlowDao.putResource(ResourceType.WORKBOOK, defaultWorkbookId, "Online Retail", "Default", updatedAt, true);
        realFlowDao.putResource(ResourceType.DASHBOARD, defaultDashboardId, "Retail Overview", "Default", updatedAt,
                true);
        realFlowDao.putResource(ResourceType.PROJECT, privateProjectId, "Private Finance", null, updatedAt, false);
        realFlowDao.putResource(ResourceType.WORKBOOK, privateWorkbookId, "Secret Budget", "Private Finance",
                updatedAt, false);

        PortalServiceImpl realPortalService = new PortalServiceImpl(realFlowDao, realPermissionService);
        DavsUser[] activePrincipal = new DavsUser[] {viewer};
        MockMvc realMvc = MockMvcBuilders.standaloneSetup(new PortalRestImpl(realPortalService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                                && DavsUser.class.isAssignableFrom(parameter.getParameterType());
                    }

                    @Override
                    public Object resolveArgument(
                            MethodParameter parameter,
                            ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest,
                            WebDataBinderFactory binderFactory
                    ) {
                        return activePrincipal[0];
                    }
                })
                .build();

        // 1. Viewer / Explorer / Creator can favorite & list Default project, Workbook, and Dashboard with empty rules
        for (DavsUser nonAdmin : List.of(viewer, explorer, creator)) {
            activePrincipal[0] = nonAdmin;
            realMvc.perform(post("/api/v1/favorites/toggle")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"resourceType\":\"PROJECT\",\"resourceId\":\"" + defaultProjectId + "\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.favorited").value(true));

            realMvc.perform(post("/api/v1/favorites/toggle")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"resourceType\":\"WORKBOOK\",\"resourceId\":\"" + defaultWorkbookId + "\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.favorited").value(true));

            realMvc.perform(post("/api/v1/favorites/toggle")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"resourceType\":\"DASHBOARD\",\"resourceId\":\"" + defaultDashboardId + "\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.favorited").value(true));

            realPortalService.recordRecentView(nonAdmin, ResourceType.WORKBOOK, defaultWorkbookId);
            realPortalService.recordRecentView(nonAdmin, ResourceType.WORKBOOK, privateWorkbookId);

            realMvc.perform(get("/api/v1/favorites"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(3));

            realMvc.perform(get("/api/v1/recents"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].resourceId").value(defaultWorkbookId.toString()));
        }

        // 2. Viewer is still denied (403 ERR-PRJ-03) on a non-default private workbook without ALLOW rule
        activePrincipal[0] = viewer;
        realMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resourceType\":\"WORKBOOK\",\"resourceId\":\"" + privateWorkbookId + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        // 3. Explicit DENY VIEW (on Default project via group) overrides Default visibility for Viewer
        rules.add(new PermissionRule(
                UUID.randomUUID(),
                SubjectType.GROUP,
                restrictedGroupId,
                ResourceType.PROJECT,
                defaultProjectId,
                Capability.VIEW,
                Effect.DENY
        ));

        realMvc.perform(get("/api/v1/favorites"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        realMvc.perform(get("/api/v1/recents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // Unfavoriting existing star still succeeds, then re-favoriting under DENY VIEW is rejected with 403
        realMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resourceType\":\"WORKBOOK\",\"resourceId\":\"" + defaultWorkbookId + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.favorited").value(false));

        realMvc.perform(post("/api/v1/favorites/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resourceType\":\"WORKBOOK\",\"resourceId\":\"" + defaultWorkbookId + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        // Explorer (not in restrictedGroupId) is unaffected by Viewer's group DENY rule
        activePrincipal[0] = explorer;
        realMvc.perform(get("/api/v1/favorites"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void listRecentsAndFavoritesAvoidNPlusOneByCachingGroupAndParentLookupsAndStoppingEarly() throws Exception {
        UUID adminId = UUID.randomUUID();
        UUID defaultProjectId = UUID.randomUUID();
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer-perf@davs.local", "Viewer Perf", SiteRole.VIEWER);

        AtomicInteger groupLookupCount = new AtomicInteger();
        AtomicInteger projectMetaLookupCount = new AtomicInteger();
        AtomicInteger workbookMetaLookupCount = new AtomicInteger();
        AtomicInteger projectRuleLookupCount = new AtomicInteger();

        Map<ResourceRef, ResourceMetadata> metadata = new HashMap<>();
        metadata.put(ResourceRef.project(defaultProjectId), new ResourceMetadata(
                ResourceRef.project(defaultProjectId), adminId, null, PermissionMode.CUSTOM));

        InMemoryPortalDao perfDao = new InMemoryPortalDao();
        Instant baseTime = Instant.parse("2026-12-08T10:00:00Z");
        List<UUID> workbookIds = new ArrayList<>();
        for (int i = 0; i < 25; i++) {
            UUID wbId = UUID.randomUUID();
            workbookIds.add(wbId);
            metadata.put(ResourceRef.workbook(wbId), new ResourceMetadata(
                    ResourceRef.workbook(wbId), adminId,
                    ResourceRef.project(defaultProjectId), PermissionMode.INHERIT));
            perfDao.putResource(ResourceType.WORKBOOK, wbId, "Workbook " + i, "Default", baseTime, true);
            perfDao.upsertRecentView(viewer.getId(), ResourceType.WORKBOOK, wbId);
            if (i < 10) {
                perfDao.insertFavorite(viewer.getId(), ResourceType.WORKBOOK, wbId);
            }
        }

        GroupMembershipProvider countingGroupProvider = uid -> {
            groupLookupCount.incrementAndGet();
            return Set.of();
        };
        PermissionRuleStore countingRuleStore = (resource, uid, groupIds) -> {
            if (ResourceRef.project(defaultProjectId).equals(resource)) {
                projectRuleLookupCount.incrementAndGet();
            }
            return List.of();
        };
        ResourceMetadataResolver countingProjectResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.PROJECT;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID resourceId) {
                projectMetaLookupCount.incrementAndGet();
                return Optional.ofNullable(metadata.get(ResourceRef.project(resourceId)));
            }
        };
        ResourceMetadataResolver countingWorkbookResolver = new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return ResourceType.WORKBOOK;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID resourceId) {
                workbookMetaLookupCount.incrementAndGet();
                return Optional.ofNullable(metadata.get(ResourceRef.workbook(resourceId)));
            }
        };

        PermissionServiceImpl realPermissionService = new PermissionServiceImpl(
                countingRuleStore,
                countingGroupProvider,
                List.of(countingProjectResolver, countingWorkbookResolver)
        );
        PortalServiceImpl perfPortalService = new PortalServiceImpl(perfDao, realPermissionService);

        List<PortalResourceItemDto> recents = perfPortalService.listRecents(viewer, 5);
        assertThat(recents).hasSize(5);
        assertThat(groupLookupCount.get()).isEqualTo(1);
        assertThat(projectMetaLookupCount.get()).isEqualTo(1);
        assertThat(projectRuleLookupCount.get()).isEqualTo(1);
        assertThat(workbookMetaLookupCount.get()).isEqualTo(5);

        List<PortalResourceItemDto> favorites = perfPortalService.listFavorites(viewer);
        assertThat(favorites).hasSize(10);
        assertThat(groupLookupCount.get()).isEqualTo(2);
        assertThat(projectMetaLookupCount.get()).isEqualTo(2);
        assertThat(projectRuleLookupCount.get()).isEqualTo(2);
        assertThat(workbookMetaLookupCount.get()).isEqualTo(15);
    }

    @Test
    void openingWorkbookOrDatasetRecordsRecentViewSafelyOnlyWhenAuthorized() {
        IWorkbookDao mockWorkbookDao = mock(IWorkbookDao.class);
        IProjectDao mockProjectDao = mock(IProjectDao.class);
        ProjectService mockProjectService = mock(ProjectService.class);
        StorageService mockStorageService = mock(StorageService.class);
        SettingsService mockSettingsService = mock(SettingsService.class);
        AuditService mockAuditService = mock(AuditService.class);
        PortalService mockPortalService = mock(PortalService.class);

        WorkbookServiceImpl wbService = new WorkbookServiceImpl(
                mockWorkbookDao,
                mockProjectDao,
                mockProjectService,
                permissionService,
                mockStorageService,
                mockSettingsService,
                mockAuditService,
                mockPortalService
        );

        UUID wbId = UUID.randomUUID();
        UUID prjId = UUID.randomUUID();
        Instant now = Instant.now();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                wbId, prjId, "Default", "Studio Workbook", "Desc",
                1, userA.getId(), "Alice", "IMPORTED", false, 1024L,
                "studio.csv", now, now
        );
        WorkbookDto wbDto = new WorkbookDto(
                wbId, prjId, "Default", "Studio Workbook", "Desc",
                1, userA.getId(), "Alice", "IMPORTED", false, 1024L,
                "studio.csv", List.of(), now, now
        );
        when(mockWorkbookDao.findById(wbId)).thenReturn(Optional.of(wbRow));
        when(mockWorkbookDao.toDto(wbRow)).thenReturn(wbDto);
        when(mockWorkbookDao.findVersion(wbId, 1, 1)).thenReturn(Optional.empty());
        when(mockWorkbookDao.findDefinitionById(wbId)).thenReturn(Optional.empty());

        assertThat(wbService.getWorkbook(wbId, userA)).isEqualTo(wbDto);
        verify(mockPortalService).recordRecentView(userA, ResourceType.WORKBOOK, wbId);

        assertThat(wbService.getWorkbookDataset(wbId, userA)).isNotNull();
        verify(mockPortalService, org.mockito.Mockito.times(2))
                .recordRecentView(userA, ResourceType.WORKBOOK, wbId);

        // Preview mode (Explore thumbnail) must NOT pollute user_recent_views (NN-GD3-02)
        assertThat(wbService.getWorkbookDataset(wbId, userA, true)).isNotNull();
        verify(mockPortalService, org.mockito.Mockito.times(2))
                .recordRecentView(userA, ResourceType.WORKBOOK, wbId);

        doThrow(new RuntimeException("Simulated recent-view failure"))
                .when(mockPortalService)
                .recordRecentView(userA, ResourceType.WORKBOOK, wbId);
        assertThat(wbService.getWorkbook(wbId, userA)).isEqualTo(wbDto);
        assertThat(wbService.getWorkbookDataset(wbId, userA)).isNotNull();

        ProjectDto privateProject = new ProjectDto(
                prjId, "Private", "Desc", null, userA.getId(), "CUSTOMIZABLE", false, 1, now, now
        );
        when(mockProjectDao.findById(prjId)).thenReturn(Optional.of(privateProject));
        when(permissionService.can(userB, Capability.VIEW, ResourceRef.workbook(wbId))).thenReturn(false);

        assertThatThrownBy(() -> wbService.getWorkbook(wbId, userB))
                .isInstanceOf(DavsException.class);
        assertThatThrownBy(() -> wbService.getWorkbookDataset(wbId, userB))
                .isInstanceOf(DavsException.class);
        verify(mockPortalService, never()).recordRecentView(eq(userB), any(), any());
    }

    private ResourceMetadataResolver resolverOf(
            ResourceType type,
            Map<ResourceRef, ResourceMetadata> metadata
    ) {
        return new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return type;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID resourceId) {
                return Optional.ofNullable(metadata.get(new ResourceRef(type, resourceId)));
            }
        };
    }

    @Test
    void dashboardViewRecordsRecentViewForDashboardAndWorkbookFallbackOnlyWhenAuthorized() throws NoSuchMethodException {
        IDashboardDao dashboardDao = mock(IDashboardDao.class);
        IWorkbookDao workbookDao = mock(IWorkbookDao.class);
        AuditService auditService = mock(AuditService.class);
        PortalService mockPortalService = mock(PortalService.class);

        DashboardServiceImpl dashboardService = new DashboardServiceImpl(
                null,
                dashboardDao,
                workbookDao,
                permissionService,
                auditService,
                new ObjectMapper(),
                null,
                null,
                mockPortalService
        );

        DashboardDto dashDto = new DashboardDto(
                dashboardId, workbookId, "Executive Overview", "Mô tả", "{}",
                userA.getId(), Instant.now(), Instant.now()
        );
        when(dashboardDao.findById(dashboardId)).thenReturn(Optional.of(dashDto));
        when(permissionService.can(eq(userA), any(Capability.class), any(ResourceRef.class))).thenReturn(true);

        dashboardService.getDashboardView(dashboardId, userA);
        verify(mockPortalService).recordRecentView(userA, ResourceType.DASHBOARD, dashboardId);

        UUID fallbackWorkbookId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                fallbackWorkbookId, projectId, "Default", "Sales Workbook", "Mô tả",
                1, userA.getId(), "Alice", "IMPORTED", false, 1024L,
                "sales.twb", Instant.now(), Instant.now()
        );
        when(dashboardDao.findById(fallbackWorkbookId)).thenReturn(Optional.empty());
        when(dashboardDao.findByWorkbookId(fallbackWorkbookId)).thenReturn(List.of());
        when(workbookDao.findById(fallbackWorkbookId)).thenReturn(Optional.of(wbRow));
        when(workbookDao.findDefinitionById(fallbackWorkbookId)).thenReturn(Optional.of("{\"previewType\":\"TABLE\"}"));

        dashboardService.getDashboardView(fallbackWorkbookId, userA);
        verify(mockPortalService).recordRecentView(userA, ResourceType.WORKBOOK, fallbackWorkbookId);

        doThrow(new RuntimeException("Simulated DB error"))
                .when(mockPortalService)
                .recordRecentView(userA, ResourceType.DASHBOARD, dashboardId);
        assertThat(dashboardService.getDashboardView(dashboardId, userA)).isNotNull();

        when(permissionService.can(userB, Capability.VIEW, ResourceRef.dashboard(dashboardId))).thenReturn(false);
        assertThatThrownBy(() -> dashboardService.getDashboardView(dashboardId, userB))
                .isInstanceOf(DavsException.class);
        verify(mockPortalService, never()).recordRecentView(eq(userB), any(), any());

        Method recordMethod = PortalServiceImpl.class.getMethod(
                "recordRecentView", DavsUser.class, ResourceType.class, UUID.class);
        Transactional txAnnotation = recordMethod.getAnnotation(Transactional.class);
        assertThat(txAnnotation).isNotNull();
        assertThat(txAnnotation.propagation()).isEqualTo(Propagation.REQUIRES_NEW);
    }

    @Test
    @SuppressWarnings("unchecked")
    void portalDaoImplSqlContractsUseUpsertAndActiveDeletedAtFilters() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        PortalDaoImpl daoImpl = new PortalDaoImpl(jdbcTemplate);

        daoImpl.upsertRecentView(userA.getId(), ResourceType.WORKBOOK, workbookId);
        ArgumentCaptor<String> upsertSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).update(upsertSqlCaptor.capture(), eq(userA.getId()), eq("WORKBOOK"), eq(workbookId));
        assertThat(upsertSqlCaptor.getValue())
                .containsIgnoringCase("INSERT INTO user_recent_views")
                .containsIgnoringCase("ON CONFLICT (user_id, resource_type, resource_id)")
                .containsIgnoringCase("DO UPDATE SET viewed_at = now()");

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(userA.getId()))).thenReturn(List.of());
        daoImpl.listFavorites(userA.getId());
        ArgumentCaptor<String> favSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(favSqlCaptor.capture(), any(RowMapper.class), eq(userA.getId()));
        assertThat(favSqlCaptor.getValue())
                .contains("p.deleted_at IS NULL")
                .contains("w.deleted_at IS NULL")
                .contains("d.deleted_at IS NULL")
                .contains("in_default_project");

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(userA.getId()), anyInt())).thenReturn(List.of());
        daoImpl.listRecents(userA.getId(), 20);
        ArgumentCaptor<String> recSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(recSqlCaptor.capture(), any(RowMapper.class), eq(userA.getId()), eq(20));
        assertThat(recSqlCaptor.getValue())
                .contains("p.deleted_at IS NULL")
                .contains("w.deleted_at IS NULL")
                .contains("d.deleted_at IS NULL")
                .contains("in_default_project")
                .containsIgnoringCase("ORDER BY r.viewed_at DESC");

        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), eq(workbookId))).thenReturn(1);
        assertThat(daoImpl.isInDefaultProject(ResourceType.WORKBOOK, workbookId)).isTrue();
        ArgumentCaptor<String> defaultSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).queryForObject(defaultSqlCaptor.capture(), eq(Integer.class), eq(workbookId));
        assertThat(defaultSqlCaptor.getValue()).contains("p.is_default = TRUE");
    }

    private static final class InMemoryPortalDao implements IPortalDao {

        private record ResourceKey(ResourceType type, UUID id) {
        }

        private record ResourceInfo(
                ResourceType type,
                UUID id,
                String name,
                String projectName,
                Instant updatedAt,
                boolean inDefaultProject
        ) {
        }

        private record UserResourceKey(UUID userId, ResourceType type, UUID resourceId) {
        }

        private final Map<ResourceKey, ResourceInfo> resources = new HashMap<>();
        private final Map<UserResourceKey, Instant> favorites = new LinkedHashMap<>();
        private final Map<UserResourceKey, Instant> recents = new LinkedHashMap<>();

        void putResource(ResourceType type, UUID id, String name, String projectName, Instant updatedAt) {
            putResource(type, id, name, projectName, updatedAt, false);
        }

        void putResource(
                ResourceType type,
                UUID id,
                String name,
                String projectName,
                Instant updatedAt,
                boolean inDefaultProject
        ) {
            resources.put(
                    new ResourceKey(type, id),
                    new ResourceInfo(type, id, name, projectName, updatedAt, inDefaultProject)
            );
        }

        @Override
        public boolean isInDefaultProject(ResourceType resourceType, UUID resourceId) {
            ResourceInfo info = resources.get(new ResourceKey(resourceType, resourceId));
            return info != null && info.inDefaultProject();
        }

        @Override
        public boolean existsFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
            return favorites.containsKey(new UserResourceKey(userId, resourceType, resourceId));
        }

        @Override
        public void insertFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
            favorites.putIfAbsent(new UserResourceKey(userId, resourceType, resourceId), Instant.now());
        }

        @Override
        public void deleteFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
            favorites.remove(new UserResourceKey(userId, resourceType, resourceId));
        }

        @Override
        public boolean resourceExists(ResourceType resourceType, UUID resourceId) {
            return resources.containsKey(new ResourceKey(resourceType, resourceId));
        }

        @Override
        public List<PortalResourceItemDto> listFavorites(UUID userId) {
            List<Map.Entry<UserResourceKey, Instant>> entries = new ArrayList<>();
            for (Map.Entry<UserResourceKey, Instant> entry : favorites.entrySet()) {
                if (userId.equals(entry.getKey().userId())) {
                    entries.add(entry);
                }
            }
            entries.sort(Map.Entry.<UserResourceKey, Instant>comparingByValue().reversed());
            List<PortalResourceItemDto> result = new ArrayList<>();
            for (Map.Entry<UserResourceKey, Instant> entry : entries) {
                UserResourceKey key = entry.getKey();
                ResourceInfo info = resources.get(new ResourceKey(key.type(), key.resourceId()));
                if (info != null) {
                    result.add(new PortalResourceItemDto(
                            info.type().name(),
                            info.id(),
                            info.name(),
                            info.projectName(),
                            info.updatedAt(),
                            recents.get(key)
                    ));
                }
            }
            return result;
        }

        @Override
        public void upsertRecentView(UUID userId, ResourceType resourceType, UUID resourceId) {
            recents.put(new UserResourceKey(userId, resourceType, resourceId), Instant.now());
        }

        @Override
        public List<PortalResourceItemDto> listRecents(UUID userId, int limit) {
            List<Map.Entry<UserResourceKey, Instant>> entries = new ArrayList<>();
            for (Map.Entry<UserResourceKey, Instant> entry : recents.entrySet()) {
                if (userId.equals(entry.getKey().userId())) {
                    entries.add(entry);
                }
            }
            entries.sort(Comparator.comparing((Map.Entry<UserResourceKey, Instant> e) -> e.getValue()).reversed());
            List<PortalResourceItemDto> result = new ArrayList<>();
            for (Map.Entry<UserResourceKey, Instant> entry : entries) {
                if (result.size() >= limit) {
                    break;
                }
                UserResourceKey key = entry.getKey();
                ResourceInfo info = resources.get(new ResourceKey(key.type(), key.resourceId()));
                if (info != null) {
                    result.add(new PortalResourceItemDto(
                            info.type().name(),
                            info.id(),
                            info.name(),
                            info.projectName(),
                            info.updatedAt(),
                            entry.getValue()
                    ));
                }
            }
            return result;
        }
    }
}
