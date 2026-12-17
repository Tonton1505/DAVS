package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * Request payload for creating a KPI threshold alert ({@code POST /api/v1/alerts}).
 */
public record CreateKpiAlertRequest(
        @NotNull(message = "dashboardId không được để trống")
        UUID dashboardId,

        UUID sheetId,

        @NotBlank(message = "Tên trường KPI không được để trống")
        String fieldName,

        @NotBlank(message = "Toán tử so sánh không được để trống")
        String operator,

        @NotNull(message = "Giá trị ngưỡng không được để trống")
        Double thresholdValue
) {
}
