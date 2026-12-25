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
import vn.edu.davs.backend.dao.IAiTrainingJobDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code ai_training_jobs} (V32).
 */
@RequiredArgsConstructor
@Repository
public class AiTrainingJobDaoImpl implements IAiTrainingJobDao {

    private static final String BASE_SELECT = """
            SELECT id, name, pipeline_id, dataset_id, algorithm, target_column,
                   feature_columns_json::text AS feature_columns_json,
                   hyperparams_json::text AS hyperparams_json,
                   compute_resource_json::text AS compute_resource_json,
                   status,
                   metrics_json::text AS metrics_json,
                   predictions_json::text AS predictions_json,
                   feature_importance_json::text AS feature_importance_json,
                   logs_json::text AS logs_json,
                   output_workbook_id, owner_id, created_at, finished_at
            FROM ai_training_jobs
            """;

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<AiTrainingJobRow> listAccessible(UUID userId, boolean isAdmin, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        if (isAdmin) {
            return jdbcTemplate.query(
                    BASE_SELECT + " ORDER BY created_at DESC LIMIT ?",
                    (rs, n) -> mapRow(rs),
                    safeLimit
            );
        }
        return jdbcTemplate.query(
                BASE_SELECT + " WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?",
                (rs, n) -> mapRow(rs),
                userId,
                safeLimit
        );
    }

    @Override
    public Optional<AiTrainingJobRow> findById(UUID id) {
        return jdbcTemplate.query(
                BASE_SELECT + " WHERE id = ?",
                (rs, n) -> mapRow(rs),
                id
        ).stream().findFirst();
    }

    @Override
    public List<AiTrainingJobRow> findByDatasetOrOutputWorkbook(UUID workbookId) {
        return jdbcTemplate.query(
                BASE_SELECT + " WHERE dataset_id = ? OR output_workbook_id = ? ORDER BY created_at DESC",
                (rs, n) -> mapRow(rs),
                workbookId,
                workbookId
        );
    }

    @Override
    public AiTrainingJobRow insert(
            String name,
            UUID pipelineId,
            UUID datasetId,
            String algorithm,
            String targetColumn,
            String featureColumnsJson,
            String hyperparamsJson,
            String computeResourceJson,
            String status,
            String metricsJson,
            String predictionsJson,
            String featureImportanceJson,
            String logsJson,
            UUID ownerId,
            Instant finishedAt
    ) {
        String sql = """
                INSERT INTO ai_training_jobs (
                    name, pipeline_id, dataset_id, algorithm, target_column,
                    feature_columns_json, hyperparams_json, compute_resource_json,
                    status, metrics_json, predictions_json, feature_importance_json,
                    logs_json, owner_id, finished_at
                )
                VALUES (?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb, ?, ?::jsonb, ?::jsonb, ?::jsonb, ?::jsonb, ?, ?)
                RETURNING id, name, pipeline_id, dataset_id, algorithm, target_column,
                          feature_columns_json::text AS feature_columns_json,
                          hyperparams_json::text AS hyperparams_json,
                          compute_resource_json::text AS compute_resource_json,
                          status,
                          metrics_json::text AS metrics_json,
                          predictions_json::text AS predictions_json,
                          feature_importance_json::text AS feature_importance_json,
                          logs_json::text AS logs_json,
                          output_workbook_id, owner_id, created_at, finished_at
                """;
        Timestamp finishTs = finishedAt != null ? Timestamp.from(finishedAt) : null;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, n) -> mapRow(rs),
                name,
                pipelineId,
                datasetId,
                algorithm,
                targetColumn,
                featureColumnsJson != null ? featureColumnsJson : "[]",
                hyperparamsJson != null ? hyperparamsJson : "{}",
                computeResourceJson != null ? computeResourceJson : "{}",
                status,
                metricsJson != null ? metricsJson : "{}",
                predictionsJson != null ? predictionsJson : "[]",
                featureImportanceJson != null ? featureImportanceJson : "[]",
                logsJson != null ? logsJson : "[]",
                ownerId,
                finishTs
        );
    }

    @Override
    public void updateOutputWorkbook(UUID jobId, UUID outputWorkbookId) {
        jdbcTemplate.update(
                "UPDATE ai_training_jobs SET output_workbook_id = ? WHERE id = ?",
                outputWorkbookId,
                jobId
        );
    }

    @Override
    public int deleteById(UUID jobId) {
        return jdbcTemplate.update("DELETE FROM ai_training_jobs WHERE id = ?", jobId);
    }

    private static AiTrainingJobRow mapRow(ResultSet rs) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp finishedTs = rs.getTimestamp("finished_at");
        return new AiTrainingJobRow(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getObject("pipeline_id", UUID.class),
                rs.getObject("dataset_id", UUID.class),
                rs.getString("algorithm"),
                rs.getString("target_column"),
                rs.getString("feature_columns_json"),
                rs.getString("hyperparams_json"),
                rs.getString("compute_resource_json"),
                rs.getString("status"),
                rs.getString("metrics_json"),
                rs.getString("predictions_json"),
                rs.getString("feature_importance_json"),
                rs.getString("logs_json"),
                rs.getObject("output_workbook_id", UUID.class),
                rs.getObject("owner_id", UUID.class),
                createdTs != null ? createdTs.toInstant() : Instant.now(),
                finishedTs != null ? finishedTs.toInstant() : null
        );
    }
}
