package vn.edu.davs.backend.enu;

import java.util.Locale;

/**
 * Chart types supported by DAVS Visualization &amp; Analytics Studio (UC15 &amp; Contract A).
 */
public enum ChartType {
    BAR,
    STACKED_BAR,
    LINE,
    AREA,
    PIE,
    SCATTER,
    TABLE;

    /**
     * Parses a chart type name case-insensitively, returning {@code fallback} if null/blank/unknown.
     */
    public static ChartType fromStringOrDefault(String raw, ChartType fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return ChartType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return fallback;
        }
    }
}
