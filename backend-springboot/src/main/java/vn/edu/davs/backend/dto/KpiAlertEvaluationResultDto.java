package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Evaluation result for a single KPI threshold alert ({@code POST /api/v1/alerts/evaluate}).
 */
public record KpiAlertEvaluationResultDto(
        UUID alertId,
        UUID dashboardId,
        String fieldName,
        String operator,
        double thresholdValue,
        Double actualValue,
        boolean triggered,
        String message,
        Instant evaluatedAt
) {
}
