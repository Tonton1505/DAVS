package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistence contract for {@code data_pipelines} and {@code pipeline_runs} (V30).
 */
public interface IDataPipelineDao {

    record DataPipelineRow(
            UUID id,
            String name,
            String description,
            String sourceType,
            UUID sourceId,
            String tableName,
            String stepsJson,
            UUID cleanWorkbookId,
            UUID ownerId,
            Instant createdAt,
            Instant updatedAt
    ) {
    }

    record PipelineRunRow(
            UUID id,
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
    }

    List<DataPipelineRow> listAccessible(UUID userId, boolean isAdmin);

    Optional<DataPipelineRow> findById(UUID id);

    List<DataPipelineRow> findBySourceOrCleanWorkbook(UUID workbookOrSourceId);

    DataPipelineRow insert(
            String name,
            String description,
            String sourceType,
            UUID sourceId,
            String tableName,
            String stepsJson,
            UUID ownerId
    );

    Optional<DataPipelineRow> update(
            UUID id,
            String name,
            String description,
            String sourceType,
            UUID sourceId,
            String tableName,
            String stepsJson
    );

    void updateCleanWorkbook(UUID pipelineId, UUID cleanWorkbookId);

    int deleteById(UUID id);

    PipelineRunRow insertRun(
            UUID pipelineId,
            String status,
            int rawRowCount,
            int cleanRowCount,
            String stepMetricsJson,
            String errorMessage,
            UUID triggeredBy,
            Instant startedAt,
            Instant finishedAt
    );

    List<PipelineRunRow> listRunsByPipeline(UUID pipelineId, int limit);
}
