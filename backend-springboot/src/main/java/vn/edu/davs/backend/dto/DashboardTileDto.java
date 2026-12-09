package vn.edu.davs.backend.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonGetter;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Tile layout representation on a 12-column grid dashboard (UC17 &amp; Contract B).
 * Supports both legacy fields ({@code type}, {@code w}, {@code h}, {@code content}) and
 * Contract B fields ({@code tileType}, {@code width}, {@code height}, {@code useAsFilter}, {@code config}).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DashboardTileDto(
        String id,
        UUID sheetId,
        String title,
        String type,
        int x,
        int y,
        int w,
        int h,
        String content,
        boolean useAsFilter,
        Map<String, Object> config
) {
    public DashboardTileDto {
        type = (type == null || type.isBlank()) ? "SHEET" : type.trim();
        config = config == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(config));
    }

    public DashboardTileDto(
            String id,
            UUID sheetId,
            String title,
            String type,
            int x,
            int y,
            int w,
            int h,
            String content
    ) {
        this(id, sheetId, title, type, x, y, w, h, content, false, Map.of());
    }

    @JsonCreator(mode = JsonCreator.Mode.PROPERTIES)
    public static DashboardTileDto fromJson(
            @JsonProperty("id") String id,
            @JsonProperty("sheetId") UUID sheetId,
            @JsonProperty("title") String title,
            @JsonProperty("type") String type,
            @JsonProperty("tileType") String tileType,
            @JsonProperty("x") Integer x,
            @JsonProperty("y") Integer y,
            @JsonProperty("w") Integer w,
            @JsonProperty("width") Integer width,
            @JsonProperty("h") Integer h,
            @JsonProperty("height") Integer height,
            @JsonProperty("content") String content,
            @JsonProperty("useAsFilter") Boolean useAsFilter,
            @JsonProperty("config") Map<String, Object> config
    ) {
        String resolvedType = (tileType != null && !tileType.isBlank()) ? tileType : type;
        int resolvedX = x != null ? x : 0;
        int resolvedY = y != null ? y : 0;
        int resolvedW = width != null ? width : (w != null ? w : 0);
        int resolvedH = height != null ? height : (h != null ? h : 0);
        return new DashboardTileDto(
                id,
                sheetId,
                title,
                resolvedType,
                resolvedX,
                resolvedY,
                resolvedW,
                resolvedH,
                content,
                Boolean.TRUE.equals(useAsFilter),
                config
        );
    }

    @JsonGetter("tileType")
    public String tileType() {
        return type;
    }

    @JsonGetter("width")
    public int width() {
        return w;
    }

    @JsonGetter("height")
    public int height() {
        return h;
    }
}
