package vn.edu.davs.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import vn.edu.davs.backend.enu.ChartType;

/**
 * Representation of a visualization sheet in a workbook (UC15 &amp; Contract A).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SheetDto(
        UUID id,
        UUID workbookId,
        String name,
        ChartType chartType,
        @JsonAlias("config")
        Map<String, Object> definition,
        TooltipConfigDto tooltipConfig,
        Instant createdAt,
        Instant updatedAt
) {

    public SheetDto {
        definition = definition == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(definition));
    }

    /**
     * Contract A alias exposing the persisted {@code SheetConfig} JSON under {@code "config"}
     * alongside the backward-compatible {@code "definition"} field.
     */
    @JsonProperty(value = "config", access = JsonProperty.Access.READ_ONLY)
    public Map<String, Object> config() {
        return definition;
    }
}
