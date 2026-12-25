package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.dto.KpiAlertEvaluationResultDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.KpiAlertRest;
import vn.edu.davs.backend.service.KpiAlertService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * REST controller implementing KPI threshold alerts ({@code /api/v1/alerts/**}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class KpiAlertRestImpl implements KpiAlertRest {

    private final KpiAlertService kpiAlertService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<KpiAlertDto>> listAlerts(@AuthenticationPrincipal DavsUser actor) {
        return ResponseEntity.ok(kpiAlertService.listAlerts(actor));
    }

    @Override
    public ResponseEntity<KpiAlertDto> createAlert(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateKpiAlertRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.status(HttpStatus.CREATED).body(kpiAlertService.createAlert(request, actor));
    }

    @Override
    public ResponseEntity<Void> deleteAlert(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        kpiAlertService.deleteAlert(id, actor);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<List<KpiAlertEvaluationResultDto>> evaluateAlerts(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "dashboardId", required = false) UUID dashboardId
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(kpiAlertService.evaluateAlerts(dashboardId, actor));
    }
}
