package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IMySqlConnectionDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code mysql_connections} (V30).
 */
@RequiredArgsConstructor
@Repository
public class MySqlConnectionDaoImpl implements IMySqlConnectionDao {

    private static final String BASE_SELECT = """
            SELECT id, name, host, port, database_name, username, encrypted_password,
                   status, last_tested_at, created_by, created_at, updated_at
            FROM mysql_connections
            """;

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<MySqlConnectionRow> listAccessible(UUID userId, boolean isAdmin) {
        if (isAdmin) {
            String sql = BASE_SELECT + " ORDER BY updated_at DESC";
            return jdbcTemplate.query(sql, (rs, rowNum) -> mapRow(rs));
        }
        String sql = BASE_SELECT + " WHERE created_by = ? ORDER BY updated_at DESC";
        return jdbcTemplate.query(sql, (rs, rowNum) -> mapRow(rs), userId);
    }

    @Override
    public Optional<MySqlConnectionRow> findById(UUID id) {
        String sql = BASE_SELECT + " WHERE id = ?";
        return jdbcTemplate.query(sql, (rs, rowNum) -> mapRow(rs), id).stream().findFirst();
    }

    @Override
    public MySqlConnectionRow insert(
            String name,
            String host,
            int port,
            String databaseName,
            String username,
            String encryptedPassword,
            String status,
            Instant lastTestedAt,
            UUID createdBy
    ) {
        String sql = """
                INSERT INTO mysql_connections (
                    name, host, port, database_name, username,
                    encrypted_password, status, last_tested_at, created_by
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id, name, host, port, database_name, username, encrypted_password,
                          status, last_tested_at, created_by, created_at, updated_at
                """;
        Timestamp testedTs = lastTestedAt != null ? Timestamp.from(lastTestedAt) : null;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, rowNum) -> mapRow(rs),
                name,
                host,
                port,
                databaseName,
                username,
                encryptedPassword,
                status,
                testedTs,
                createdBy
        );
    }

    @Override
    public void updateTestStatus(UUID id, String status, Instant testedAt) {
        String sql = """
                UPDATE mysql_connections
                SET status = ?, last_tested_at = ?, updated_at = now()
                WHERE id = ?
                """;
        Timestamp testedTs = testedAt != null ? Timestamp.from(testedAt) : Timestamp.from(Instant.now());
        jdbcTemplate.update(sql, status, testedTs, id);
    }

    @Override
    public int deleteById(UUID id) {
        return jdbcTemplate.update("DELETE FROM mysql_connections WHERE id = ?", id);
    }

    private static MySqlConnectionRow mapRow(ResultSet rs) throws SQLException {
        Timestamp testedTs = rs.getTimestamp("last_tested_at");
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        return new MySqlConnectionRow(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("host"),
                rs.getInt("port"),
                rs.getString("database_name"),
                rs.getString("username"),
                rs.getString("encrypted_password"),
                rs.getString("status"),
                testedTs != null ? testedTs.toInstant() : null,
                rs.getObject("created_by", UUID.class),
                createdTs != null ? createdTs.toInstant() : Instant.now(),
                updatedTs != null ? updatedTs.toInstant() : Instant.now()
        );
    }
}
