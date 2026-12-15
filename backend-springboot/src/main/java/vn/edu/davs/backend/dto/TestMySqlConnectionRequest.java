package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;

/**
 * Request body for {@code POST /api/v1/mysql-connections/test} (Stage 4).
 * Accepts either an existing {@code connectionId} or direct connection credentials.
 */
public record TestMySqlConnectionRequest(
        UUID connectionId,
        String host,
        @Min(value = 1, message = "Cổng (port) phải từ 1 đến 65535")
        @Max(value = 65535, message = "Cổng (port) phải từ 1 đến 65535")
        Integer port,
        String databaseName,
        String username,
        String password
) {
}
