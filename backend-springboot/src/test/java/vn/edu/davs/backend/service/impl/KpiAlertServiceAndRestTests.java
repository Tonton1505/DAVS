package vn.edu.davs.backend.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IKpiAlertDao;
import vn.edu.davs.backend.dao.IKpiAlertDao.KpiAlertRow;
import vn.edu.davs.backend.dto.DashboardViewDto;
import vn.edu.davs.backend.dto.KpiAlertEvaluationResultDto;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.KpiAlertRestImpl;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;

class KpiAlertServiceAndRestTests {

    private static final UUID Q4_DASHBOARD_ID = UUID.fromString("00000000-0000-0000-0000-000000000501");

    private IKpiAlertDao alertDao;
    private UserNotificationService notificationService;
    private DashboardService dashboardService;
    private WorkbookService workbookService;
    private KpiAlertServiceImpl service;
    private DavsUser creator;

    @BeforeEach
    void setUp() {
        alertDao = mock(IKpiAlertDao.class);
        notificationService = mock(UserNotificationService.class);
        dashboardService = mock(DashboardService.class);
        workbookService = mock(WorkbookService.class);
        service = new KpiAlertServiceImpl(alertDao, notificationService, dashboardService, workbookService);
        creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
    }

    @Test
    void evaluateAlertsTriggersNotificationAndUpdatesTimestampWhenBreached() {
        UUID triggeredId = UUID.randomUUID();
        UUID safeId = UUID.randomUUID();
        when(alertDao.listAccessible(creator.getId(), false)).thenReturn(List.of(
                new KpiAlertRow(triggeredId, Q4_DASHBOARD_ID, null, "value", "GT", 500.0, true, null,
                        creator.getId(), Instant.now()),
                new KpiAlertRow(safeId, Q4_DASHBOARD_ID, null, "value", "LT", 100.0, true, null,
                        creator.getId(), Instant.now())
        ));
        when(dashboardService.executeQuery(any(QueryRequest.class), eq(creator))).thenReturn(
                new QueryResultDto(
                        List.of(Map.of("month", "T1", "value", 300), Map.of("month", "T2", "value", 460)),
                        2, Instant.now(), Map.of(), false
                )
        );

        List<KpiAlertEvaluationResultDto> results = service.evaluateAlerts(Q4_DASHBOARD_ID, creator);

        assertThat(results).hasSize(2);
        assertThat(results.get(0).triggered()).isTrue();
        assertThat(results.get(0).actualValue()).isEqualTo(760.0);
        assertThat(results.get(1).triggered()).isFalse();
        assertThat(results.get(1).actualValue()).isEqualTo(760.0);

        verify(alertDao).updateLastTriggeredAt(eq(triggeredId), any(Instant.class));
        verify(alertDao, never()).updateLastTriggeredAt(eq(safeId), any(Instant.class));
        verify(notificationService).notifyUser(
                eq(creator.getId()), eq("KPI_ALERT"), anyString(), anyString(), eq("/dashboards/" + Q4_DASHBOARD_ID)
        );
    }

    @Test
    void evaluateAlertsReadsWorkbookDatasetForCustomDashboard() {
        UUID customDashId = UUID.randomUUID();
        UUID wbId = UUID.randomUUID();
        UUID alertId = UUID.randomUUID();
        when(alertDao.listAccessible(creator.getId(), false)).thenReturn(List.of(
                new KpiAlertRow(alertId, customDashId, null, "doanh_thu", "GTE", 1000.0, true, null,
                        creator.getId(), Instant.now())
        ));
        when(dashboardService.getDashboardView(customDashId, creator)).thenReturn(
                new DashboardViewDto(customDashId, wbId, "WB", "Dash", null, "{}", Instant.now(),
                        true, true, true, true, true, true, Map.of(), false, List.of(), List.of(), List.of())
        );
        when(workbookService.getFullWorkbookDataset(wbId, creator)).thenReturn(
                new WorkbookDatasetDto(wbId, "WB", "wb.csv", 2, 2, List.of(),
                        List.of(Map.of("Doanh_Thu", "650"), Map.of("doanh_thu", 400)))
        );

        List<KpiAlertEvaluationResultDto> results = service.evaluateAlerts(customDashId, creator);

        assertThat(results).hasSize(1);
        assertThat(results.get(0).triggered()).isTrue();
        assertThat(results.get(0).actualValue()).isEqualTo(1050.0);
    }

    @Test
    void restControllerBlocksViewerFromEvaluatingAlerts() {
        PermissionService perm = mock(PermissionService.class);
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);
        org.mockito.Mockito.doThrow(new DavsException(ErrorCode.ERR_PRJ_03))
                .when(perm).requireRole(viewer, SiteRole.CREATOR);

        KpiAlertRestImpl rest = new KpiAlertRestImpl(service, perm);

        assertThatThrownBy(() -> rest.evaluateAlerts(viewer, Q4_DASHBOARD_ID))
                .isInstanceOf(DavsException.class);
    }
}
