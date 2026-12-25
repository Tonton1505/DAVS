package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistence contract for KPI threshold alerts ({@code kpi_alerts}, V32).
 */
public interface IKpiAlertDao {

    record KpiAlertRow(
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

    List<KpiAlertRow> listAccessible(UUID userId, boolean isAdmin);

    Optional<KpiAlertRow> findById(UUID id);

    KpiAlertRow insert(
            UUID dashboardId,
            UUID sheetId,
            String fieldName,
            String operator,
            double thresholdValue,
            UUID createdBy
    );

    int deleteById(UUID id);

    int updateLastTriggeredAt(UUID id, Instant triggeredAt);
}
