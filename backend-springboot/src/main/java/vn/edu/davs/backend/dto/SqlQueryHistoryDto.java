package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Query execution history entry persisted in {@code sql_query_history} (V30).
 */
public record SqlQueryHistoryDto(
        UUID id,
        String sourceType,
        UUID sourceId,
        UUID connectionId,
        String sqlText,
        String statementType,
        int rowCount,
        int affectedRows,
        long executionMs,
        String status,
        String errorMessage,
        Instant executedAt
) {
}
