package vn.edu.davs.backend.dto;

import java.util.List;

/**
 * Data Lineage graph response for {@code GET /api/v1/lineage/{resourceType}/{resourceId}} (Stage 4).
 */
public record LineageGraphDto(
        List<LineageNodeDto> nodes,
        List<LineageEdgeDto> edges
) {
    public record LineageNodeDto(String id, String type, String name, String url) {
    }

    public record LineageEdgeDto(String from, String to, String label) {
    }
}
