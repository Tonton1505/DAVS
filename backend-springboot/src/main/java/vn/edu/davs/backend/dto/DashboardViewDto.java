package vn.edu.davs.backend.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record DashboardViewDto(
        UUID id,
        UUID workbookId,
        String workbookName,
        String name,
        String description,
        String definition,
        Instant dataAsOf,
        boolean canView,
        boolean canInteract,
        boolean canFilter,
        boolean canDownload,
        boolean canComment,
        boolean canWebEdit,
        Map<String, Object> metadata,
        @JsonProperty("isFavorite")
        boolean isFavorite,
        List<DashboardTileDto> tiles,
        List<SheetSummary> sheets,
        List<DashboardActionDto> actions
) {
    public DashboardViewDto {
        metadata = metadata == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(metadata));
        tiles = tiles == null ? List.of() : List.copyOf(tiles);
        sheets = sheets == null ? List.of() : List.copyOf(sheets);
        actions = actions == null ? List.of() : List.copyOf(actions);
    }

    public DashboardViewDto(
            UUID id,
            UUID workbookId,
            String workbookName,
            String name,
            String description,
            String definition,
            Instant dataAsOf,
            boolean canView,
            boolean canInteract,
            boolean canFilter,
            boolean canDownload,
            boolean canComment,
            boolean canWebEdit,
            Map<String, Object> metadata
    ) {
        this(
                id,
                workbookId,
                workbookName,
                name,
                description,
                definition,
                dataAsOf,
                canView,
                canInteract,
                canFilter,
                canDownload,
                canComment,
                canWebEdit,
                metadata,
                false,
                List.of(),
                List.of(),
                List.of()
        );
    }

    public record SheetSummary(
            UUID id,
            String name,
            Map<String, Object> config
    ) {
        public SheetSummary {
            config = config == null
                    ? Map.of()
                    : Collections.unmodifiableMap(new LinkedHashMap<>(config));
        }
    }
}
