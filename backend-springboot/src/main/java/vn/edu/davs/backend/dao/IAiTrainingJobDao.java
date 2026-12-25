package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistence contract for {@code ai_training_jobs} (V32).
 */
public interface IAiTrainingJobDao {

    record AiTrainingJobRow(
            UUID id,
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
            UUID outputWorkbookId,
            UUID ownerId,
            Instant createdAt,
            Instant finishedAt
    ) {
    }

    List<AiTrainingJobRow> listAccessible(UUID userId, boolean isAdmin, int limit);

    Optional<AiTrainingJobRow> findById(UUID id);

    List<AiTrainingJobRow> findByDatasetOrOutputWorkbook(UUID workbookId);

    AiTrainingJobRow insert(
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
    );

    void updateOutputWorkbook(UUID jobId, UUID outputWorkbookId);

    int deleteById(UUID jobId);
}
