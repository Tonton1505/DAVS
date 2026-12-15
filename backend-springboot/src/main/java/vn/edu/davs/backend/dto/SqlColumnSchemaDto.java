package vn.edu.davs.backend.dto;

/**
 * Column metadata returned by MySQL discovery and SQL schema endpoints (Stage 4).
 */
public record SqlColumnSchemaDto(
        String name,
        String dataType,
        boolean nullable
) {
}
