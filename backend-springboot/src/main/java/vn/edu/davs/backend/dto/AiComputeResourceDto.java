package vn.edu.davs.backend.dto;

/**
 * Compute hardware configuration selected for an AI Studio training job (Stage 4).
 */
public record AiComputeResourceDto(
        String type,
        String spec,
        int cores,
        int memoryGb
) {
    public AiComputeResourceDto {
        type = type != null && "GPU".equalsIgnoreCase(type.trim()) ? "GPU" : "CPU";
        spec = spec != null && !spec.isBlank() ? spec.trim() : ("GPU".equals(type) ? "T4 1x" : "4 vCPU");
        cores = cores > 0 ? cores : ("GPU".equals(type) ? 4 : 4);
        memoryGb = memoryGb > 0 ? memoryGb : 8;
    }
}
