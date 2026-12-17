package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Complete Low-code AI Studio training job result and evaluation payload (Stage 4).
 */
public record AiTrainingJobDto(
        UUID id,
        UUID jobId,
        String name,
        UUID pipelineId,
        UUID datasetId,
        String algorithm,
        String targetColumn,
        List<String> featureColumns,
        Map<String, Object> hyperparams,
        AiComputeResourceDto computeResource,
        String status,
        Map<String, Object> metrics,
        List<Map<String, Object>> clusterSizes,
        List<Map<String, Object>> predictions,
        List<Map<String, Object>> featureImportance,
        List<String> executionLogs,
        UUID outputWorkbookId,
        Instant createdAt,
        Instant finishedAt
) {
}
