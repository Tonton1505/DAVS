package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import vn.edu.davs.backend.dto.MySqlConnectionDto;

/**
 * Data access contract for saved MySQL connections ({@code mysql_connections}, V30).
 */
public interface IMySqlConnectionDao {

    /**
     * Internal row projection including encrypted password for service-layer JDBC execution.
     */
    record MySqlConnectionRow(
            UUID id,
            String name,
            String host,
            int port,
            String databaseName,
            String username,
            String encryptedPassword,
            String status,
            Instant lastTestedAt,
            UUID createdBy,
            Instant createdAt,
            Instant updatedAt
    ) {
        public MySqlConnectionDto toDto() {
            return new MySqlConnectionDto(
                    id,
                    name,
                    host,
                    port,
                    databaseName,
                    username,
                    status,
                    lastTestedAt,
                    createdBy,
                    createdAt,
                    updatedAt
            );
        }
    }

    List<MySqlConnectionRow> listAccessible(UUID userId, boolean isAdmin);

    Optional<MySqlConnectionRow> findById(UUID id);

    MySqlConnectionRow insert(
            String name,
            String host,
            int port,
            String databaseName,
            String username,
            String encryptedPassword,
            String status,
            Instant lastTestedAt,
            UUID createdBy
    );

    void updateTestStatus(UUID id, String status, Instant testedAt);

    int deleteById(UUID id);
}
