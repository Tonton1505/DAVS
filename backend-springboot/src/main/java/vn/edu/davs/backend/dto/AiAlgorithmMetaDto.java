package vn.edu.davs.backend.dto;

import java.util.List;
import java.util.Map;

/**
 * Algorithm catalog metadata returned by {@code GET /api/v1/ai-studio/algorithms} (Stage 4).
 */
public record AiAlgorithmMetaDto(
        String id,
        String name,
        String category,
        boolean requiresTarget,
        String description,
        Map<String, Object> defaultHyperparams,
        List<Map<String, Object>> hyperparamSchema,
        List<Map<String, Object>> computePresets,
        List<Integer> memoryOptionsGb
) {
}
