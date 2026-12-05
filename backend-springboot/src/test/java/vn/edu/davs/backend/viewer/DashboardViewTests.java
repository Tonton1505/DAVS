package vn.edu.davs.backend.viewer;


import vn.edu.davs.backend.service.impl.DashboardServiceImpl;
import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.DashboardViewDto;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import java.lang.reflect.Method;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
        assertThat(result.totalRows()).isEqualTo(12);
        assertThat(result.appliedFilters()).containsEntry("region", "Miền Bắc");
        assertThat(result.dataAsOf()).isNotNull();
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
}
