package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IUserNotificationDao;

/**
 * PostgreSQL JDBC DAO implementation for {@code user_notifications} (V32).
 */
@RequiredArgsConstructor
@Repository
public class UserNotificationDaoImpl implements IUserNotificationDao {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<UserNotificationRow> listByUser(UUID userId, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        String sql = """
                SELECT id, user_id, type, title, message, link_url, is_read, created_at
                FROM user_notifications
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """;
        return jdbcTemplate.query(sql, (rs, n) -> mapRow(rs), userId, safeLimit);
    }

    @Override
    public long countUnreadByUser(UUID userId) {
        Long count = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_notifications WHERE user_id = ? AND is_read = FALSE",
                Long.class,
                userId
        );
        return count != null ? count : 0L;
    }

    @Override
    public UserNotificationRow insert(UUID userId, String type, String title, String message, String linkUrl) {
        String sql = """
                INSERT INTO user_notifications (user_id, type, title, message, link_url)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id, user_id, type, title, message, link_url, is_read, created_at
                """;
        return jdbcTemplate.queryForObject(
                sql,
                (rs, n) -> mapRow(rs),
                userId,
                type != null ? type : "SYSTEM",
                title,
                message != null ? message : "",
                linkUrl
        );
    }

    @Override
    public int markAsRead(UUID id, UUID userId) {
        return jdbcTemplate.update(
                "UPDATE user_notifications SET is_read = TRUE WHERE id = ? AND user_id = ?",
                id,
                userId
        );
    }

    @Override
    public int markAllAsRead(UUID userId) {
        return jdbcTemplate.update(
                "UPDATE user_notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE",
                userId
        );
    }

    private static UserNotificationRow mapRow(ResultSet rs) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        return new UserNotificationRow(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getString("type"),
                rs.getString("title"),
                rs.getString("message"),
                rs.getString("link_url"),
                rs.getBoolean("is_read"),
                createdTs != null ? createdTs.toInstant() : Instant.now()
        );
    }
}
