package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Request payload for launching a Low-code AI Studio training job ({@code POST /api/v1/ai-studio/jobs}).
 */
public record CreateAiJobRequest(
        @NotBlank(message = "Tên phiên huấn luyện không được để trống")
        @Size(max = 255, message = "Tên phiên huấn luyện tối đa 255 ký tự")
        String name,

        UUID pipelineId,

        @NotNull(message = "Vui lòng chọn tập dữ liệu đầu vào")
        UUID datasetId,

        @NotBlank(message = "Vui lòng chọn thuật toán AI")
        String algorithm,

        String targetColumn,

        @NotEmpty(message = "Vui lòng chọn ít nhất 1 biến đặc trưng (Feature)")
        List<String> featureColumns,

        Map<String, Object> hyperparams,

        AiComputeResourceDto computeResource
) {
}
