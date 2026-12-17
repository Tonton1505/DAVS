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
import vn.edu.davs.backend.dao.IDataPipelineDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code data_pipelines} and {@code pipeline_runs} (V30).
 */
@RequiredArgsConstructor
@Repository
public class DataPipelineDaoImpl implements IDataPipelineDao {

    private static final String BASE_PIPELINE_SELECT = """
            SELECT id, name, description, source_type, source_id, table_name,
                   steps_json::text AS steps_json, clean_workbook_id, owner_id, created_at, updated_at
            FROM data_pipelines
            """;

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<DataPipelineRow> listAccessible(UUID userId, boolean isAdmin) {
        if (isAdmin) {
            return jdbcTemplate.query(BASE_PIPELINE_SELECT + " ORDER BY updated_at DESC", (rs, n) -> mapPipeline(rs));
        }
        return jdbcTemplate.query(
                BASE_PIPELINE_SELECT + " WHERE owner_id = ? ORDER BY updated_at DESC",
                (rs, n) -> mapPipeline(rs),
                userId
        );
    }

    @Override
    public Optional<DataPipelineRow> findById(UUID id) {
        return jdbcTemplate.query(
                BASE_PIPELINE_SELECT + " WHERE id = ?",
                (rs, n) -> mapPipeline(rs),
                id
        ).stream().findFirst();
    }

    @Override
    public List<DataPipelineRow> findBySourceOrCleanWorkbook(UUID workbookOrSourceId) {
        return jdbcTemplate.query(
                BASE_PIPELINE_SELECT
                        + " WHERE source_id = ? OR clean_workbook_id = ? ORDER BY updated_at DESC",
                (rs, n) -> mapPipeline(rs),
                workbookOrSourceId,
                workbookOrSourceId
        );
    }

    @Override
    public DataPipelineRow insert(
            String name,
            String description,
            String sourceType,
            UUID sourceId,
            String tableName,
            String stepsJson,
            UUID ownerId
    ) {
        String sql = """
                INSERT INTO data_pipelines (
                    name, description, source_type, source_id, table_name, steps_json, owner_id
                )
                VALUES (?, ?, ?, ?, ?, ?::jsonb, ?)
                RETURNING id, name, description, source_type, source_id, table_name,
                          steps_json::text AS steps_json, clean_workbook_id, owner_id, created_at, updated_at
                """;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, n) -> mapPipeline(rs),
                name,
                description,
                sourceType,
                sourceId,
                tableName,
                stepsJson != null ? stepsJson : "[]",
                ownerId
        );
    }

    @Override
    public Optional<DataPipelineRow> update(
            UUID id,
            String name,
            String description,
            String sourceType,
            UUID sourceId,
            String tableName,
            String stepsJson
    ) {
        String sql = """
                UPDATE data_pipelines
                SET name = ?,
                    description = ?,
                    source_type = ?,
                    source_id = ?,
                    table_name = ?,
                    steps_json = ?::jsonb,
                    updated_at = now()
                WHERE id = ?
                RETURNING id, name, description, source_type, source_id, table_name,
                          steps_json::text AS steps_json, clean_workbook_id, owner_id, created_at, updated_at
                """;
        return jdbcTemplate.query(
                sql,
                (rs, n) -> mapPipeline(rs),
                name,
                description,
                sourceType,
                sourceId,
                tableName,
                stepsJson != null ? stepsJson : "[]",
                id
        ).stream().findFirst();
    }

    @Override
    public void updateCleanWorkbook(UUID pipelineId, UUID cleanWorkbookId) {
        jdbcTemplate.update(
                "UPDATE data_pipelines SET clean_workbook_id = ?, updated_at = now() WHERE id = ?",
                cleanWorkbookId,
                pipelineId
        );
    }

    @Override
    public int deleteById(UUID id) {
        return jdbcTemplate.update("DELETE FROM data_pipelines WHERE id = ?", id);
    }

    @Override
    public PipelineRunRow insertRun(
            UUID pipelineId,
            String status,
            int rawRowCount,
            int cleanRowCount,
            String stepMetricsJson,
            String errorMessage,
            UUID triggeredBy,
            Instant startedAt,
            Instant finishedAt
    ) {
        String sql = """
                INSERT INTO pipeline_runs (
                    pipeline_id, status, raw_row_count, clean_row_count,
                    step_metrics_json, error_message, triggered_by, started_at, finished_at
                )
                VALUES (?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?)
                RETURNING id, pipeline_id, status, raw_row_count, clean_row_count,
                          step_metrics_json::text AS step_metrics_json, error_message,
                          triggered_by, started_at, finished_at
                """;
        Timestamp startTs = Timestamp.from(startedAt != null ? startedAt : Instant.now());
        Timestamp finishTs = finishedAt != null ? Timestamp.from(finishedAt) : null;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, n) -> mapRun(rs),
                pipelineId,
                status,
                rawRowCount,
                cleanRowCount,
                stepMetricsJson != null ? stepMetricsJson : "[]",
                errorMessage,
                triggeredBy,
                startTs,
                finishTs
        );
    }

    @Override
    public List<PipelineRunRow> listRunsByPipeline(UUID pipelineId, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 50));
        String sql = """
                SELECT id, pipeline_id, status, raw_row_count, clean_row_count,
                       step_metrics_json::text AS step_metrics_json, error_message,
                       triggered_by, started_at, finished_at
                FROM pipeline_runs
                WHERE pipeline_id = ?
                ORDER BY started_at DESC
                LIMIT ?
                """;
        return jdbcTemplate.query(sql, (rs, n) -> mapRun(rs), pipelineId, safeLimit);
    }

    private static DataPipelineRow mapPipeline(ResultSet rs) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        return new DataPipelineRow(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getString("source_type"),
                rs.getObject("source_id", UUID.class),
                rs.getString("table_name"),
                rs.getString("steps_json"),
                rs.getObject("clean_workbook_id", UUID.class),
                rs.getObject("owner_id", UUID.class),
                createdTs != null ? createdTs.toInstant() : Instant.now(),
                updatedTs != null ? updatedTs.toInstant() : Instant.now()
        );
    }

    private static PipelineRunRow mapRun(ResultSet rs) throws SQLException {
        Timestamp startTs = rs.getTimestamp("started_at");
        Timestamp finishTs = rs.getTimestamp("finished_at");
        return new PipelineRunRow(
                rs.getObject("id", UUID.class),
                rs.getObject("pipeline_id", UUID.class),
                rs.getString("status"),
                rs.getInt("raw_row_count"),
                rs.getInt("clean_row_count"),
                rs.getString("step_metrics_json"),
                rs.getString("error_message"),
                rs.getObject("triggered_by", UUID.class),
                startTs != null ? startTs.toInstant() : Instant.now(),
                finishTs != null ? finishTs.toInstant() : null
        );
    }
}
