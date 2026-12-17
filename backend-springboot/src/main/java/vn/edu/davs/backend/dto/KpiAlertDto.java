package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * KPI threshold alert definition ({@code /api/v1/alerts}, Stage 4).
 */
public record KpiAlertDto(
        UUID id,
        UUID dashboardId,
        UUID sheetId,
        String fieldName,
        String operator,
        double thresholdValue,
        boolean isActive,
        Instant lastTriggeredAt,
        UUID createdBy,
        Instant createdAt
) {
}
