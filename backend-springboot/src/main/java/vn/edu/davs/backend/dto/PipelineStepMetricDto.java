package vn.edu.davs.backend.dto;

/**
 * Per-layer execution metric produced during a Stage 4 Data Pipeline run.
 */
public record PipelineStepMetricDto(
        int stepOrder,
        String stepType,
        String label,
        boolean enabled,
        int inputRows,
        int outputRows,
        int removedRows,
        int modifiedCells,
        long durationMs,
        String summary
) {
}
