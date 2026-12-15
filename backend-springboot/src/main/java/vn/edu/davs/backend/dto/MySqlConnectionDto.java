package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Public MySQL connection representation (never exposes stored credentials).
 */
public record MySqlConnectionDto(
        UUID id,
        String name,
        String host,
        int port,
        String databaseName,
        String username,
        String status,
        Instant lastTestedAt,
        UUID createdBy,
        Instant createdAt,
        Instant updatedAt
) {
}
