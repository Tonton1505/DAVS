package vn.edu.davs.backend.dto;

import java.util.Map;

/**
 * Single configurable cleaning/transformation step inside a Stage 4 Data Pipeline.
 */
public record PipelineStepConfigDto(
        String id,
        String type,
        String label,
        String description,
        boolean enabled,
        Map<String, Object> params
) {
}
