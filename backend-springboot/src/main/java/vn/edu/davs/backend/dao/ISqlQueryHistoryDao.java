package vn.edu.davs.backend.dao;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;

/**
 * Data access contract for SQL query execution history ({@code sql_query_history}, V30).
 */
public interface ISqlQueryHistoryDao {

    void insertHistory(
            UUID userId,
            String sourceType,
            UUID sourceId,
            UUID connectionId,
            String sqlText,
            String statementType,
            int rowCount,
            int affectedRows,
            long executionMs,
            String status,
            String errorMessage
    );

    List<SqlQueryHistoryDto> listRecentByUser(UUID userId, int limit);
}
