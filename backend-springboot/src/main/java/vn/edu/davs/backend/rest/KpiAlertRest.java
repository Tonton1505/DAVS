package vn.edu.davs.backend.rest;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.dto.KpiAlertEvaluationResultDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for KPI threshold alerts ({@code /api/v1/alerts/**}, Stage 4).
 */
public interface KpiAlertRest {

    @GetMapping("/alerts")
    ResponseEntity<List<KpiAlertDto>> listAlerts(@AuthenticationPrincipal DavsUser actor);

    @PostMapping("/alerts")
    ResponseEntity<KpiAlertDto> createAlert(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateKpiAlertRequest request
    );

    @DeleteMapping("/alerts/{id}")
    ResponseEntity<Void> deleteAlert(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/alerts/evaluate")
    ResponseEntity<List<KpiAlertEvaluationResultDto>> evaluateAlerts(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "dashboardId", required = false) UUID dashboardId
    );
}
