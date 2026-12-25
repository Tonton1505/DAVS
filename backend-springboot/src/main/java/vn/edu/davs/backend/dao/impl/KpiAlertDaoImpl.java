package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IKpiAlertDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code kpi_alerts} (V32).
 */
@RequiredArgsConstructor
@Repository
public class KpiAlertDaoImpl implements IKpiAlertDao {

    private static final String BASE_SELECT = """
            SELECT id, dashboard_id, sheet_id, field_name, operator, threshold_value,
                   is_active, last_triggered_at, created_by, created_at
            FROM kpi_alerts
            """;

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<KpiAlertRow> listAccessible(UUID userId, boolean isAdmin) {
        if (isAdmin) {
            return jdbcTemplate.query(BASE_SELECT + " ORDER BY created_at DESC", (rs, n) -> mapRow(rs));
        }
        return jdbcTemplate.query(
                BASE_SELECT + " WHERE created_by = ? ORDER BY created_at DESC",
                (rs, n) -> mapRow(rs),
                userId
        );
    }

    @Override
    public Optional<KpiAlertRow> findById(UUID id) {
        return jdbcTemplate.query(
                BASE_SELECT + " WHERE id = ?",
                (rs, n) -> mapRow(rs),
                id
        ).stream().findFirst();
    }

    @Override
    public KpiAlertRow insert(
            UUID dashboardId,
            UUID sheetId,
            String fieldName,
            String operator,
            double thresholdValue,
            UUID createdBy
    ) {
        String sql = """
                INSERT INTO kpi_alerts (dashboard_id, sheet_id, field_name, operator, threshold_value, created_by)
                VALUES (?, ?, ?, ?, ?, ?)
                RETURNING id, dashboard_id, sheet_id, field_name, operator, threshold_value,
                          is_active, last_triggered_at, created_by, created_at
                """;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, n) -> mapRow(rs),
                dashboardId,
                sheetId,
                fieldName,
                operator,
                thresholdValue,
                createdBy
        );
    }

    @Override
    public int deleteById(UUID id) {
        return jdbcTemplate.update("DELETE FROM kpi_alerts WHERE id = ?", id);
    }

    @Override
    public int updateLastTriggeredAt(UUID id, Instant triggeredAt) {
        Timestamp ts = triggeredAt != null ? Timestamp.from(triggeredAt) : Timestamp.from(Instant.now());
        return jdbcTemplate.update(
                "UPDATE kpi_alerts SET last_triggered_at = ? WHERE id = ?",
                ts,
                id
        );
    }

    private static KpiAlertRow mapRow(ResultSet rs) throws SQLException {
        Timestamp triggeredTs = rs.getTimestamp("last_triggered_at");
        Timestamp createdTs = rs.getTimestamp("created_at");
        return new KpiAlertRow(
                rs.getObject("id", UUID.class),
                rs.getObject("dashboard_id", UUID.class),
                rs.getObject("sheet_id", UUID.class),
                rs.getString("field_name"),
                rs.getString("operator"),
                rs.getDouble("threshold_value"),
                rs.getBoolean("is_active"),
                triggeredTs != null ? triggeredTs.toInstant() : null,
                rs.getObject("created_by", UUID.class),
                createdTs != null ? createdTs.toInstant() : Instant.now()
        );
    }
}
