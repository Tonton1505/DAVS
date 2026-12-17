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
import vn.edu.davs.backend.dao.IStoryDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code dashboard_stories} (V32).
 */
@RequiredArgsConstructor
@Repository
public class StoryDaoImpl implements IStoryDao {

    private static final String BASE_SELECT = """
            SELECT s.id,
                   s.name,
                   s.description,
                   s.slides_json::text AS slides_json,
                   s.owner_id,
                   COALESCE(NULLIF(u.full_name, ''), u.email, 'Người dùng DAVS') AS owner_name,
                   s.created_at,
                   s.updated_at
            FROM dashboard_stories s
            LEFT JOIN users u ON u.id = s.owner_id
            """;

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<StoryRow> listAll() {
        return jdbcTemplate.query(BASE_SELECT + " ORDER BY s.updated_at DESC", (rs, n) -> mapRow(rs));
    }

    @Override
    public Optional<StoryRow> findById(UUID id) {
        return jdbcTemplate.query(BASE_SELECT + " WHERE s.id = ?", (rs, n) -> mapRow(rs), id)
                .stream()
                .findFirst();
    }

    @Override
    public StoryRow insert(String name, String description, String slidesJson, UUID ownerId) {
        String sql = """
                INSERT INTO dashboard_stories (name, description, slides_json, owner_id)
                VALUES (?, ?, ?::jsonb, ?)
                RETURNING id
                """;
        UUID newId = jdbcTemplate.queryForObject(
                sql,
                UUID.class,
                name,
                description,
                slidesJson != null ? slidesJson : "[]",
                ownerId
        );
        return findById(newId).orElseThrow();
    }

    @Override
    public Optional<StoryRow> update(UUID id, String name, String description, String slidesJson) {
        int updated = jdbcTemplate.update(
                """
                UPDATE dashboard_stories
                SET name = ?, description = ?, slides_json = ?::jsonb, updated_at = now()
                WHERE id = ?
                """,
                name,
                description,
                slidesJson != null ? slidesJson : "[]",
                id
        );
        return updated > 0 ? findById(id) : Optional.empty();
    }

    @Override
    public int deleteById(UUID id) {
        return jdbcTemplate.update("DELETE FROM dashboard_stories WHERE id = ?", id);
    }

    private static StoryRow mapRow(ResultSet rs) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        return new StoryRow(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getString("slides_json"),
                rs.getObject("owner_id", UUID.class),
                rs.getString("owner_name"),
                createdTs != null ? createdTs.toInstant() : Instant.now(),
                updatedTs != null ? updatedTs.toInstant() : Instant.now()
        );
    }
}
