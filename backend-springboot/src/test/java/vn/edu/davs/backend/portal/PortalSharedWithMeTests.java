package vn.edu.davs.backend.portal;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.core.MethodParameter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.impl.PortalDaoImpl;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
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
import vn.edu.davs.backend.service.impl.PermissionServiceImpl;
import vn.edu.davs.backend.service.impl.PortalServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PortalSharedWithMeTests {

    private final UUID adminId = UUID.randomUUID();
    private final DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer User", SiteRole.VIEWER);
    private final DavsUser otherUser = DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other User",
            SiteRole.EXPLORER);

    private final UUID projectId = UUID.randomUUID();
    private final UUID workbookByIdShare = UUID.randomUUID();
    private final UUID dashboardByEmailShare = UUID.randomUUID();
    private final UUID deletedWorkbookId = UUID.randomUUID();

    private InMemorySharedPortalDao portalDao;
    private List<PermissionRule> rules;
    private Map<ResourceRef, ResourceMetadata> metadata;
    private DavsUser currentActor;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        portalDao = new InMemorySharedPortalDao();
        rules = new ArrayList<>();
        metadata = new HashMap<>();

        metadata.put(ResourceRef.project(projectId), new ResourceMetadata(
                ResourceRef.project(projectId), adminId, null, PermissionMode.CUSTOM));
        metadata.put(ResourceRef.workbook(workbookByIdShare), new ResourceMetadata(
                ResourceRef.workbook(workbookByIdShare), adminId,
                ResourceRef.project(projectId), PermissionMode.INHERIT));
        metadata.put(ResourceRef.dashboard(dashboardByEmailShare), new ResourceMetadata(
                ResourceRef.dashboard(dashboardByEmailShare), adminId,
                ResourceRef.workbook(workbookByIdShare), PermissionMode.INHERIT));

        PermissionRuleStore ruleStore = (resource, uid, groupIds) -> rules.stream()
                .filter(r -> r.resourceType() == resource.type() && r.resourceId().equals(resource.id()))
                .filter(r -> (r.subjectType() == SubjectType.USER && r.subjectId().equals(uid))
                        || (r.subjectType() == SubjectType.GROUP && groupIds.contains(r.subjectId())))
                .toList();
        GroupMembershipProvider groupProvider = uid -> Set.of();

        PermissionServiceImpl realPermissionService = new PermissionServiceImpl(
                ruleStore,
                groupProvider,
                List.of(
                        resolverOf(ResourceType.PROJECT, metadata),
                        resolverOf(ResourceType.WORKBOOK, metadata),
                        resolverOf(ResourceType.DASHBOARD, metadata)
                )
        );

        PortalServiceImpl portalService = new PortalServiceImpl(portalDao, realPermissionService);
        currentActor = viewer;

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
    }

    @Test
    void sharedWithMeReturnsItemsSharedByUserIdAndEmailAndExcludesSoftDeleted() throws Exception {
        portalDao.putActiveResource(ResourceType.WORKBOOK, workbookByIdShare, "Online Retail", "Default");
        portalDao.putActiveResource(ResourceType.DASHBOARD, dashboardByEmailShare, "Sales KPI", "Sales");
        portalDao.putDeletedResource(ResourceType.WORKBOOK, deletedWorkbookId, "Deleted Report", "Default");

        Instant older = Instant.parse("2026-12-08T09:00:00Z");
        Instant newer = Instant.parse("2026-12-08T10:30:00Z");

        portalDao.addShare(
                ResourceType.WORKBOOK,
                workbookByIdShare,
                viewer.getId(),
                "viewer@davs.local",
                "Site Administrator",
                "INTERACT",
                "Xem báo cáo Q4",
                older
        );
        portalDao.addShare(
                ResourceType.DASHBOARD,
                dashboardByEmailShare,
                null,
                "Viewer@DAVS.Local",
                "Alice Creator",
                "VIEW",
                "Chia sẻ qua email",
                newer
        );
        portalDao.addShare(
                ResourceType.WORKBOOK,
                deletedWorkbookId,
                viewer.getId(),
                "viewer@davs.local",
                "Site Administrator",
                "VIEW",
                "Đã bị xóa mềm",
                newer.plusSeconds(60)
        );

        mockMvc.perform(get("/api/v1/shared-with-me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].resourceType").value("DASHBOARD"))
                .andExpect(jsonPath("$[0].resourceId").value(dashboardByEmailShare.toString()))
                .andExpect(jsonPath("$[0].name").value("Sales KPI"))
                .andExpect(jsonPath("$[0].projectName").value("Sales"))
                .andExpect(jsonPath("$[0].sharedBy").value("Alice Creator"))
                .andExpect(jsonPath("$[0].permissionLevel").value("VIEW"))
                .andExpect(jsonPath("$[0].message").value("Chia sẻ qua email"))
                .andExpect(jsonPath("$[0].sharedAt").exists())
                .andExpect(jsonPath("$[1].resourceType").value("WORKBOOK"))
                .andExpect(jsonPath("$[1].resourceId").value(workbookByIdShare.toString()))
                .andExpect(jsonPath("$[1].name").value("Online Retail"))
                .andExpect(jsonPath("$[1].sharedBy").value("Site Administrator"))
                .andExpect(jsonPath("$[1].permissionLevel").value("INTERACT"));

        currentActor = otherUser;
        mockMvc.perform(get("/api/v1/shared-with-me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void sharedWithMeFiltersOutResourcesWithExplicitDenyViewRule() throws Exception {
        portalDao.putActiveResource(ResourceType.WORKBOOK, workbookByIdShare, "Online Retail", "Default");
        portalDao.putActiveResource(ResourceType.DASHBOARD, dashboardByEmailShare, "Sales KPI", "Sales");

        portalDao.addShare(
                ResourceType.WORKBOOK,
                workbookByIdShare,
                viewer.getId(),
                "viewer@davs.local",
                "Site Administrator",
                "VIEW",
                null,
                Instant.parse("2026-12-08T09:00:00Z")
        );
        portalDao.addShare(
                ResourceType.DASHBOARD,
                dashboardByEmailShare,
                null,
                "viewer@davs.local",
                "Alice Creator",
                "VIEW",
                "Mở xem",
                Instant.parse("2026-12-08T10:00:00Z")
        );

        rules.add(new PermissionRule(
                UUID.randomUUID(),
                SubjectType.USER,
                viewer.getId(),
                ResourceType.DASHBOARD,
                dashboardByEmailShare,
                Capability.VIEW,
                Effect.DENY
        ));

        mockMvc.perform(get("/api/v1/shared-with-me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].resourceId").value(workbookByIdShare.toString()));

        rules.add(new PermissionRule(
                UUID.randomUUID(),
                SubjectType.USER,
                viewer.getId(),
                ResourceType.PROJECT,
                projectId,
                Capability.VIEW,
                Effect.DENY
        ));

        mockMvc.perform(get("/api/v1/shared-with-me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    @SuppressWarnings("unchecked")
    void portalDaoImplSharedWithMeSqlChecksRecipientIdEmailActiveDeletedAtAndHandlesBlankEmail() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        PortalDaoImpl daoImpl = new PortalDaoImpl(jdbcTemplate);

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(viewer.getId()), eq("viewer@davs.local")))
                .thenReturn(List.of());
        daoImpl.listSharedWithMe(viewer.getId(), "Viewer@DAVS.Local");

        ArgumentCaptor<String> withEmailSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(
                withEmailSql.capture(),
                any(RowMapper.class),
                eq(viewer.getId()),
                eq("viewer@davs.local")
        );
        assertThat(withEmailSql.getValue())
                .contains("FROM content_shares s")
                .contains("(s.recipient_id = ? OR lower(s.recipient_identifier) = ?)")
                .contains("DISTINCT ON")
                .contains("p.deleted_at IS NULL")
                .contains("w.deleted_at IS NULL")
                .contains("d.deleted_at IS NULL");

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(viewer.getId()))).thenReturn(List.of());
        daoImpl.listSharedWithMe(viewer.getId(), null);

        ArgumentCaptor<String> noEmailSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(noEmailSql.capture(), any(RowMapper.class), eq(viewer.getId()));
        assertThat(noEmailSql.getValue())
                .contains("WHERE s.recipient_id = ?")
                .doesNotContain("lower(s.recipient_identifier)");
    }

    private ResourceMetadataResolver resolverOf(
            ResourceType type,
            Map<ResourceRef, ResourceMetadata> store
    ) {
        return new ResourceMetadataResolver() {
            @Override
            public ResourceType supports() {
                return type;
            }

            @Override
            public Optional<ResourceMetadata> resolve(UUID resourceId) {
                return Optional.ofNullable(store.get(new ResourceRef(type, resourceId)));
            }
        };
    }

    private static final class InMemorySharedPortalDao implements IPortalDao {

        private record ResourceInfo(String name, String projectName, boolean deleted) {
        }

        private record ShareRow(
                ResourceType type,
                UUID resourceId,
                UUID recipientId,
                String recipientIdentifier,
                String sharedBy,
                String permissionLevel,
                String message,
                Instant sharedAt
        ) {
        }

        private final Map<ResourceRef, ResourceInfo> resources = new HashMap<>();
        private final List<ShareRow> shares = new ArrayList<>();

        void putActiveResource(ResourceType type, UUID id, String name, String projectName) {
            resources.put(new ResourceRef(type, id), new ResourceInfo(name, projectName, false));
        }

        void putDeletedResource(ResourceType type, UUID id, String name, String projectName) {
            resources.put(new ResourceRef(type, id), new ResourceInfo(name, projectName, true));
        }

        void addShare(
                ResourceType type,
                UUID resourceId,
                UUID recipientId,
                String recipientIdentifier,
                String sharedBy,
                String permissionLevel,
                String message,
                Instant sharedAt
        ) {
            shares.add(new ShareRow(
                    type, resourceId, recipientId, recipientIdentifier, sharedBy, permissionLevel, message, sharedAt));
        }

        @Override
        public boolean existsFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
            return false;
        }

        @Override
        public void insertFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
        }

        @Override
        public void deleteFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
        }

        @Override
        public boolean resourceExists(ResourceType resourceType, UUID resourceId) {
            ResourceInfo info = resources.get(new ResourceRef(resourceType, resourceId));
            return info != null && !info.deleted();
        }

        @Override
        public List<PortalResourceItemDto> listFavorites(UUID userId) {
            return List.of();
        }

        @Override
        public void upsertRecentView(UUID userId, ResourceType resourceType, UUID resourceId) {
        }

        @Override
        public List<PortalResourceItemDto> listRecents(UUID userId, int limit) {
            return List.of();
        }

        @Override
        public List<SharedWithMeItemDto> listSharedWithMe(UUID userId, String userEmail) {
            String normalizedEmail = userEmail != null ? userEmail.trim().toLowerCase(Locale.ROOT) : "";
            return shares.stream()
                    .filter(s -> (s.recipientId() != null && s.recipientId().equals(userId))
                            || (!normalizedEmail.isEmpty() && s.recipientIdentifier() != null
                                    && s.recipientIdentifier().trim().toLowerCase(Locale.ROOT)
                                            .equals(normalizedEmail)))
                    .filter(s -> {
                        ResourceInfo info = resources.get(new ResourceRef(s.type(), s.resourceId()));
                        return info != null && !info.deleted();
                    })
                    .sorted(Comparator.comparing(ShareRow::sharedAt).reversed())
                    .map(s -> {
                        ResourceInfo info = resources.get(new ResourceRef(s.type(), s.resourceId()));
                        return new SharedWithMeItemDto(
                                s.type().name(),
                                s.resourceId(),
                                info.name(),
                                info.projectName(),
                                s.sharedBy(),
                                s.permissionLevel(),
                                s.message(),
                                s.sharedAt()
                        );
                    })
                    .toList();
        }
    }
}
