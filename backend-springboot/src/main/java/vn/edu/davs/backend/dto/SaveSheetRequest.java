package vn.edu.davs.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import vn.edu.davs.backend.enu.ChartType;

/**
 * Request payload for creating or updating a sheet (UC15 &amp; Contract A).
 * Accepts {@code SheetConfig} under either {@code "definition"} or {@code "config"}.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SaveSheetRequest(
        @NotBlank(message = "ERR-VIZ-05: Tên sheet không được để trống")
        @Size(min = 1, max = 128, message = "VAL-VIZ-05: Tên sheet gồm 1–128 ký tự")
        String name,

        ChartType chartType,

        @JsonAlias("config")
        Map<String, Object> definition,

        TooltipConfigDto tooltipConfig
) {
    public SaveSheetRequest {
        Map<String, Object> safeDef = definition == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(definition));
        definition = safeDef;
        if (chartType == null) {
            Object nestedType = safeDef.get("chartType");
            chartType = ChartType.fromStringOrDefault(
                    nestedType != null ? nestedType.toString() : null,
                    ChartType.BAR
            );
        }
    }
}
