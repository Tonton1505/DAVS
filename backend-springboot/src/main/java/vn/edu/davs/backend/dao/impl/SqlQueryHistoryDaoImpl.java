package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.ISqlQueryHistoryDao;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;

/**
 * PostgreSQL JDBC DAO implementation for {@code sql_query_history} (V30).
 */
@RequiredArgsConstructor
@Repository
public class SqlQueryHistoryDaoImpl implements ISqlQueryHistoryDao {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public void insertHistory(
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
    ) {
        String sql = """
                INSERT INTO sql_query_history (
                    user_id, source_type, source_id, connection_id, sql_text,
                    statement_type, row_count, affected_rows, execution_ms, status, error_message
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """;
        jdbcTemplate.update(
                sql,
                userId,
                sourceType,
                sourceId,
                connectionId,
                sqlText,
                statementType,
                rowCount,
                affectedRows,
                executionMs,
                status,
                errorMessage
        );
    }

    @Override
    public List<SqlQueryHistoryDto> listRecentByUser(UUID userId, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        String sql = """
                SELECT id, source_type, source_id, connection_id, sql_text, statement_type,
                       row_count, affected_rows, execution_ms, status, error_message, executed_at
                FROM sql_query_history
                WHERE user_id = ?
                ORDER BY executed_at DESC
                LIMIT ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> mapRow(rs), userId, safeLimit);
    }

    private static SqlQueryHistoryDto mapRow(ResultSet rs) throws SQLException {
        Timestamp executedTs = rs.getTimestamp("executed_at");
        return new SqlQueryHistoryDto(
                rs.getObject("id", UUID.class),
                rs.getString("source_type"),
                rs.getObject("source_id", UUID.class),
                rs.getObject("connection_id", UUID.class),
                rs.getString("sql_text"),
                rs.getString("statement_type"),
                rs.getInt("row_count"),
                rs.getInt("affected_rows"),
                rs.getLong("execution_ms"),
                rs.getString("status"),
                rs.getString("error_message"),
                executedTs != null ? executedTs.toInstant() : Instant.now()
        );
    }
}
