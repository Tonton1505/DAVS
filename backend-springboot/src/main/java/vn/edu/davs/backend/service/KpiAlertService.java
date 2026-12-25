package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.dto.KpiAlertEvaluationResultDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for KPI threshold alerts ({@code /api/v1/alerts}, Stage 4).
 */
public interface KpiAlertService {

    List<KpiAlertDto> listAlerts(DavsUser actor);

    KpiAlertDto createAlert(CreateKpiAlertRequest request, DavsUser actor);

    void deleteAlert(UUID id, DavsUser actor);

    List<KpiAlertEvaluationResultDto> evaluateAlerts(UUID dashboardId, DavsUser actor);
}
