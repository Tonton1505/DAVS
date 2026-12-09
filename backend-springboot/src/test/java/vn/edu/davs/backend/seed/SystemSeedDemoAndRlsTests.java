package vn.edu.davs.backend.seed;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import vn.edu.davs.backend.config.SeedProperties;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IRowFilterDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.RowFilterService;
import vn.edu.davs.backend.service.impl.DashboardServiceImpl;
import vn.edu.davs.backend.service.impl.RowFilterServiceImpl;
import vn.edu.davs.backend.service.impl.SystemSeedServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Stage 3 (5.3.3) tests verifying idempotent demo account seeding (Admin, Creator, Viewer),
 * sample RLS policy seeding, and role-based RLS data isolation on dashboard queries.
 */
class SystemSeedDemoAndRlsTests {

    private static final UUID SAMPLE_DS_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000101");

    @Test
    void seedDemoUsersCreatesCreatorAndViewerAndIdempotentRlsPolicyWhenMissing() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        PasswordEncoder encoder = new BCryptPasswordEncoder(4);
        SeedProperties props = new SeedProperties();
        props.setEnabled(true);
        props.setDemoUsersEnabled(true);

        UUID creatorId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();

        // Admin already exists
        when(jdbcTemplate.queryForObject(
                contains("site_role = 'SITE_ADMIN'"), eq(Integer.class))).thenReturn(1);
        // Creator & Viewer neither active nor soft-deleted -> inserted fresh
        when(jdbcTemplate.queryForList(anyString(), eq(UUID.class), eq("creator@davs.local")))
                .thenReturn(List.of());
        when(jdbcTemplate.queryForList(anyString(), eq(UUID.class), eq("viewer@davs.local")))
                .thenReturn(List.of());
        when(jdbcTemplate.queryForObject(
                contains("INSERT INTO users"), eq(UUID.class),
                eq("creator@davs.local"), anyString(), eq("Demo Creator"), eq("CREATOR")))
                .thenReturn(creatorId);
        when(jdbcTemplate.queryForObject(
                contains("INSERT INTO users"), eq(UUID.class),
                eq("viewer@davs.local"), anyString(), eq("Demo Viewer"), eq("VIEWER")))
                .thenReturn(viewerId);
        // Sample datasource exists
        when(jdbcTemplate.queryForObject(
                contains("FROM data_sources"), eq(Integer.class), eq(SAMPLE_DS_ID)))
                .thenReturn(1);

        SystemSeedServiceImpl seeder = new SystemSeedServiceImpl(jdbcTemplate, encoder, props);
        boolean seededAdmin = seeder.seedIfNeeded();

        assertThat(seededAdmin).isFalse();
        verify(jdbcTemplate).update(contains("rls_enabled = TRUE"), eq(SAMPLE_DS_ID));

        ArgumentCaptor<String> rlsSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate, times(1)).update(
                rlsSqlCaptor.capture(),
                eq(SAMPLE_DS_ID),
                eq(creatorId),
                eq("Vung"),
                eq("[\"Miền Bắc\",\"Miền Trung\",\"Miền Nam\"]"),
                eq(SAMPLE_DS_ID),
                eq(creatorId),
                eq("Vung")
        );
        verify(jdbcTemplate, times(1)).update(
                contains("INSERT INTO user_row_filters"),
                eq(SAMPLE_DS_ID),
                eq(viewerId),
                eq("Vung"),
                eq("[\"Miền Bắc\"]"),
                eq(SAMPLE_DS_ID),
                eq(viewerId),
                eq("Vung")
        );
        assertThat(rlsSqlCaptor.getValue()).contains("WHERE NOT EXISTS");
    }

    @Test
    void seedDemoUsersReactivatesSoftDeletedDemoAccountsWithoutDuplicating() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        PasswordEncoder encoder = new BCryptPasswordEncoder(4);
        SeedProperties props = new SeedProperties();
        props.setEnabled(true);
        props.setDemoUsersEnabled(true);

        UUID deletedCreatorId = UUID.randomUUID();
        UUID deletedViewerId = UUID.randomUUID();

        when(jdbcTemplate.queryForObject(
                contains("site_role = 'SITE_ADMIN'"), eq(Integer.class))).thenReturn(1);
        when(jdbcTemplate.queryForList(
                contains("deleted_at IS NULL"), eq(UUID.class), eq("creator@davs.local")))
                .thenReturn(List.of());
        when(jdbcTemplate.queryForList(
                contains("deleted_at IS NOT NULL"), eq(UUID.class), eq("creator@davs.local")))
                .thenReturn(List.of(deletedCreatorId));
        when(jdbcTemplate.queryForList(
                contains("deleted_at IS NULL"), eq(UUID.class), eq("viewer@davs.local")))
                .thenReturn(List.of());
        when(jdbcTemplate.queryForList(
                contains("deleted_at IS NOT NULL"), eq(UUID.class), eq("viewer@davs.local")))
                .thenReturn(List.of(deletedViewerId));
        when(jdbcTemplate.queryForObject(
                contains("FROM data_sources"), eq(Integer.class), eq(SAMPLE_DS_ID)))
                .thenReturn(0);

        SystemSeedServiceImpl seeder = new SystemSeedServiceImpl(jdbcTemplate, encoder, props);
        seeder.seedIfNeeded();

        verify(jdbcTemplate).update(
                contains("SET deleted_at = NULL"),
                anyString(), eq("Demo Creator"), eq("CREATOR"), eq(deletedCreatorId));
        verify(jdbcTemplate).update(
                contains("SET deleted_at = NULL"),
                anyString(), eq("Demo Viewer"), eq("VIEWER"), eq(deletedViewerId));
        verify(jdbcTemplate, never()).queryForObject(
                contains("INSERT INTO users"), eq(UUID.class), any(), any(), any(), any());
    }

    @Test
    void seedSkipsDemoAccountsAndRlsWhenDemoUsersDisabled() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        PasswordEncoder encoder = new BCryptPasswordEncoder(4);
        SeedProperties props = new SeedProperties();
        props.setEnabled(true);
        props.setDemoUsersEnabled(false);

        when(jdbcTemplate.queryForObject(
                contains("site_role = 'SITE_ADMIN'"), eq(Integer.class))).thenReturn(1);

        SystemSeedServiceImpl seeder = new SystemSeedServiceImpl(jdbcTemplate, encoder, props);
        seeder.seedIfNeeded();

        verify(jdbcTemplate, never()).update(contains("user_row_filters"), any(), any(), any(), any(), any(), any(), any());
        verify(jdbcTemplate, never()).queryForList(anyString(), eq(UUID.class), any());
    }

    @Test
    void demoRlsPolicySeparatesAdminCreatorAndViewerDataCleanly() {
        DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Site Administrator", SiteRole.SITE_ADMIN);
        DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Demo Creator", SiteRole.CREATOR);
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Demo Viewer", SiteRole.VIEWER);

        IRowFilterDao rlsDao = mock(IRowFilterDao.class);
        when(rlsDao.isRlsEnabled(SAMPLE_DS_ID)).thenReturn(true);
        when(rlsDao.findFiltersForUser(SAMPLE_DS_ID, creator.getId()))
                .thenReturn(Map.of("Vung", List.of("Miền Bắc", "Miền Trung", "Miền Nam")));
        when(rlsDao.findFiltersForUser(SAMPLE_DS_ID, viewer.getId()))
                .thenReturn(Map.of("Vung", List.of("Miền Bắc")));

        PermissionService permissionService = mock(PermissionService.class);
        when(permissionService.can(any(), eq(Capability.VIEW), any(ResourceRef.class))).thenReturn(true);
        RowFilterService rlsService = new RowFilterServiceImpl(rlsDao, permissionService, mock(AuditService.class));

        DashboardService dashboardService = new DashboardServiceImpl(
                mock(IDashboardDao.class),
                mock(IWorkbookDao.class),
                permissionService,
                mock(AuditService.class),
                new ObjectMapper(),
                rlsService
        );

        UUID dashId = UUID.randomUUID();
        QueryRequest allRegionsQuery = new QueryRequest(
                dashId, null, Map.of("region", "Tất cả vùng"), Map.of(), null);

        QueryResultDto adminRes = dashboardService.executeQuery(allRegionsQuery, admin);
        QueryResultDto creatorRes = dashboardService.executeQuery(allRegionsQuery, creator);
        QueryResultDto viewerRes = dashboardService.executeQuery(allRegionsQuery, viewer);

        assertThat(adminRes.data()).hasSize(12);
        assertThat(creatorRes.data()).hasSize(12);
        assertThat(viewerRes.data()).isNotEmpty();
        assertThat(viewerRes.data().size()).isLessThan(12);
        assertThat(viewerRes.data()).allMatch(row -> "Miền Bắc".equals(row.get("Vung")));
    }
}
