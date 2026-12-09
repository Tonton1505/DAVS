package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IPortalDao;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
import vn.edu.davs.backend.enu.ResourceType;

@RequiredArgsConstructor
@Repository
public class PortalDaoImpl implements IPortalDao {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public boolean existsFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
        Integer count = jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*)
                FROM user_favorites
                WHERE user_id = ? AND resource_type = ? AND resource_id = ?
                """,
                Integer.class,
                userId,
                resourceType.name(),
                resourceId
        );
        return count != null && count > 0;
    }

    @Override
    public void insertFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
        jdbcTemplate.update(
                """
                INSERT INTO user_favorites (user_id, resource_type, resource_id)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id, resource_type, resource_id) DO NOTHING
                """,
                userId,
                resourceType.name(),
                resourceId
        );
    }

    @Override
    public void deleteFavorite(UUID userId, ResourceType resourceType, UUID resourceId) {
        jdbcTemplate.update(
                """
                DELETE FROM user_favorites
                WHERE user_id = ? AND resource_type = ? AND resource_id = ?
                """,
                userId,
                resourceType.name(),
                resourceId
        );
    }

    @Override
    public boolean resourceExists(ResourceType resourceType, UUID resourceId) {
        if (resourceType == null || resourceId == null) {
            return false;
        }
        String sql = switch (resourceType) {
            case PROJECT -> """
                    SELECT COUNT(*)
                    FROM projects
                    WHERE id = ? AND deleted_at IS NULL
                    """;
            case WORKBOOK -> """
                    SELECT COUNT(*)
                    FROM workbooks w
                    INNER JOIN projects p ON p.id = w.project_id
                    WHERE w.id = ? AND w.deleted_at IS NULL AND p.deleted_at IS NULL
                    """;
            case DASHBOARD -> """
                    SELECT COUNT(*)
                    FROM dashboards d
                    INNER JOIN workbooks w ON w.id = d.workbook_id
                    INNER JOIN projects p ON p.id = w.project_id
                    WHERE d.id = ? AND d.deleted_at IS NULL AND w.deleted_at IS NULL AND p.deleted_at IS NULL
                    """;
            default -> null;
        };
        if (sql == null) {
            return false;
        }
        Integer count = jdbcTemplate.queryForObject(sql, Integer.class, resourceId);
        return count != null && count > 0;
    }

    @Override
    public boolean isInDefaultProject(ResourceType resourceType, UUID resourceId) {
        if (resourceType == null || resourceId == null) {
            return false;
        }
        String sql = switch (resourceType) {
            case PROJECT -> """
                    SELECT COUNT(*)
                    FROM projects
                    WHERE id = ? AND deleted_at IS NULL AND is_default = TRUE
                    """;
            case WORKBOOK -> """
                    SELECT COUNT(*)
                    FROM workbooks w
                    INNER JOIN projects p ON p.id = w.project_id
                    WHERE w.id = ? AND w.deleted_at IS NULL AND p.deleted_at IS NULL AND p.is_default = TRUE
                    """;
            case DASHBOARD -> """
                    SELECT COUNT(*)
                    FROM dashboards d
                    INNER JOIN workbooks w ON w.id = d.workbook_id
                    INNER JOIN projects p ON p.id = w.project_id
                    WHERE d.id = ? AND d.deleted_at IS NULL AND w.deleted_at IS NULL
                      AND p.deleted_at IS NULL AND p.is_default = TRUE
                    """;
            default -> null;
        };
        if (sql == null) {
            return false;
        }
        Integer count = jdbcTemplate.queryForObject(sql, Integer.class, resourceId);
        return count != null && count > 0;
    }

    @Override
    public List<PortalResourceItemDto> listFavorites(UUID userId) {
        return listFavoriteRows(userId).stream()
                .map(PortalResourceRow::item)
                .toList();
    }

    @Override
    public List<PortalResourceRow> listFavoriteRows(UUID userId) {
        String sql = """
                SELECT f.resource_type,
                       f.resource_id,
                       CASE f.resource_type
                           WHEN 'PROJECT' THEN p.name
                           WHEN 'WORKBOOK' THEN w.name
                           WHEN 'DASHBOARD' THEN d.name
                       END AS name,
                       CASE f.resource_type
                           WHEN 'PROJECT' THEN pp.name
                           WHEN 'WORKBOOK' THEN wp.name
                           WHEN 'DASHBOARD' THEN dp.name
                       END AS project_name,
                       CASE f.resource_type
                           WHEN 'PROJECT' THEN p.updated_at
                           WHEN 'WORKBOOK' THEN w.updated_at
                           WHEN 'DASHBOARD' THEN d.updated_at
                       END AS updated_at,
                       r.viewed_at AS viewed_at,
                       CASE f.resource_type
                           WHEN 'PROJECT' THEN COALESCE(p.is_default, FALSE)
                           WHEN 'WORKBOOK' THEN COALESCE(wp.is_default, FALSE)
                           WHEN 'DASHBOARD' THEN COALESCE(dp.is_default, FALSE)
                           ELSE FALSE
                       END AS in_default_project
                FROM user_favorites f
                LEFT JOIN projects p
                       ON f.resource_type = 'PROJECT' AND p.id = f.resource_id AND p.deleted_at IS NULL
                LEFT JOIN projects pp
                       ON pp.id = p.parent_id AND pp.deleted_at IS NULL
                LEFT JOIN workbooks w
                       ON f.resource_type = 'WORKBOOK' AND w.id = f.resource_id AND w.deleted_at IS NULL
                LEFT JOIN projects wp
                       ON wp.id = w.project_id AND wp.deleted_at IS NULL
                LEFT JOIN dashboards d
                       ON f.resource_type = 'DASHBOARD' AND d.id = f.resource_id AND d.deleted_at IS NULL
                LEFT JOIN workbooks dw
                       ON dw.id = d.workbook_id AND dw.deleted_at IS NULL
                LEFT JOIN projects dp
                       ON dp.id = dw.project_id AND dp.deleted_at IS NULL
                LEFT JOIN user_recent_views r
                       ON r.user_id = f.user_id
                      AND r.resource_type = f.resource_type
                      AND r.resource_id = f.resource_id
                WHERE f.user_id = ?
                  AND (
                      (f.resource_type = 'PROJECT' AND p.id IS NOT NULL)
                      OR (f.resource_type = 'WORKBOOK' AND w.id IS NOT NULL AND wp.id IS NOT NULL)
                      OR (f.resource_type = 'DASHBOARD' AND d.id IS NOT NULL AND dw.id IS NOT NULL AND dp.id IS NOT NULL)
                  )
                ORDER BY f.created_at DESC
                """;
        return jdbcTemplate.query(sql, this::mapPortalResourceRow, userId);
    }

    @Override
    public void upsertRecentView(UUID userId, ResourceType resourceType, UUID resourceId) {
        jdbcTemplate.update(
                """
                INSERT INTO user_recent_views (user_id, resource_type, resource_id, viewed_at)
                VALUES (?, ?, ?, now())
                ON CONFLICT (user_id, resource_type, resource_id)
                DO UPDATE SET viewed_at = now()
                """,
                userId,
                resourceType.name(),
                resourceId
        );
    }

    @Override
    public List<PortalResourceItemDto> listRecents(UUID userId, int limit) {
        return listRecentRows(userId, limit).stream()
                .map(PortalResourceRow::item)
                .toList();
    }

    @Override
    public List<PortalResourceRow> listRecentRows(UUID userId, int limit) {
        String sql = """
                SELECT r.resource_type,
                       r.resource_id,
                       CASE r.resource_type
                           WHEN 'PROJECT' THEN p.name
                           WHEN 'WORKBOOK' THEN w.name
                           WHEN 'DASHBOARD' THEN d.name
                       END AS name,
                       CASE r.resource_type
                           WHEN 'PROJECT' THEN pp.name
                           WHEN 'WORKBOOK' THEN wp.name
                           WHEN 'DASHBOARD' THEN dp.name
                       END AS project_name,
                       CASE r.resource_type
                           WHEN 'PROJECT' THEN p.updated_at
                           WHEN 'WORKBOOK' THEN w.updated_at
                           WHEN 'DASHBOARD' THEN d.updated_at
                       END AS updated_at,
                       r.viewed_at AS viewed_at,
                       CASE r.resource_type
                           WHEN 'PROJECT' THEN COALESCE(p.is_default, FALSE)
                           WHEN 'WORKBOOK' THEN COALESCE(wp.is_default, FALSE)
                           WHEN 'DASHBOARD' THEN COALESCE(dp.is_default, FALSE)
                           ELSE FALSE
                       END AS in_default_project
                FROM user_recent_views r
                LEFT JOIN projects p
                       ON r.resource_type = 'PROJECT' AND p.id = r.resource_id AND p.deleted_at IS NULL
                LEFT JOIN projects pp
                       ON pp.id = p.parent_id AND pp.deleted_at IS NULL
                LEFT JOIN workbooks w
                       ON r.resource_type = 'WORKBOOK' AND w.id = r.resource_id AND w.deleted_at IS NULL
                LEFT JOIN projects wp
                       ON wp.id = w.project_id AND wp.deleted_at IS NULL
                LEFT JOIN dashboards d
                       ON r.resource_type = 'DASHBOARD' AND d.id = r.resource_id AND d.deleted_at IS NULL
                LEFT JOIN workbooks dw
                       ON dw.id = d.workbook_id AND dw.deleted_at IS NULL
                LEFT JOIN projects dp
                       ON dp.id = dw.project_id AND dp.deleted_at IS NULL
                WHERE r.user_id = ?
                  AND (
                      (r.resource_type = 'PROJECT' AND p.id IS NOT NULL)
                      OR (r.resource_type = 'WORKBOOK' AND w.id IS NOT NULL AND wp.id IS NOT NULL)
                      OR (r.resource_type = 'DASHBOARD' AND d.id IS NOT NULL AND dw.id IS NOT NULL AND dp.id IS NOT NULL)
                  )
                ORDER BY r.viewed_at DESC
                LIMIT ?
                """;
        return jdbcTemplate.query(sql, this::mapPortalResourceRow, userId, limit);
    }

    @Override
    public List<SharedWithMeItemDto> listSharedWithMe(UUID userId, String userEmail) {
        String normalizedEmail = userEmail != null ? userEmail.trim().toLowerCase(Locale.ROOT) : "";
        boolean hasEmail = !normalizedEmail.isEmpty();
        String recipientCondition = hasEmail
                ? "(s.recipient_id = ? OR lower(s.recipient_identifier) = ?)"
                : "s.recipient_id = ?";
        String sql = """
                SELECT t.resource_type,
                       t.resource_id,
                       t.name,
                       t.project_name,
                       t.shared_by,
                       t.permission_level,
                       t.message,
                       t.shared_at
                FROM (
                    SELECT DISTINCT ON (upper(s.resource_type), s.resource_id)
                           upper(s.resource_type) AS resource_type,
                           s.resource_id,
                           CASE upper(s.resource_type)
                               WHEN 'PROJECT' THEN p.name
                               WHEN 'WORKBOOK' THEN w.name
                               WHEN 'DASHBOARD' THEN d.name
                           END AS name,
                           CASE upper(s.resource_type)
                               WHEN 'PROJECT' THEN pp.name
                               WHEN 'WORKBOOK' THEN wp.name
                               WHEN 'DASHBOARD' THEN dp.name
                           END AS project_name,
                           COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS shared_by,
                           s.permission_level,
                           s.message,
                           s.created_at AS shared_at
                    FROM content_shares s
                    LEFT JOIN users u
                           ON u.id = s.shared_by
                    LEFT JOIN projects p
                           ON upper(s.resource_type) = 'PROJECT' AND p.id = s.resource_id AND p.deleted_at IS NULL
                    LEFT JOIN projects pp
                           ON pp.id = p.parent_id AND pp.deleted_at IS NULL
                    LEFT JOIN workbooks w
                           ON upper(s.resource_type) = 'WORKBOOK' AND w.id = s.resource_id AND w.deleted_at IS NULL
                    LEFT JOIN projects wp
                           ON wp.id = w.project_id AND wp.deleted_at IS NULL
                    LEFT JOIN dashboards d
                           ON upper(s.resource_type) = 'DASHBOARD' AND d.id = s.resource_id AND d.deleted_at IS NULL
                    LEFT JOIN workbooks dw
                           ON dw.id = d.workbook_id AND dw.deleted_at IS NULL
                    LEFT JOIN projects dp
                           ON dp.id = dw.project_id AND dp.deleted_at IS NULL
                    WHERE %s
                      AND (
                          (upper(s.resource_type) = 'PROJECT' AND p.id IS NOT NULL)
                          OR (upper(s.resource_type) = 'WORKBOOK' AND w.id IS NOT NULL AND wp.id IS NOT NULL)
                          OR (upper(s.resource_type) = 'DASHBOARD'
                              AND d.id IS NOT NULL AND dw.id IS NOT NULL AND dp.id IS NOT NULL)
                      )
                    ORDER BY upper(s.resource_type), s.resource_id, s.created_at DESC
                ) t
                ORDER BY t.shared_at DESC
                """.formatted(recipientCondition);
        if (hasEmail) {
            return jdbcTemplate.query(sql, this::mapSharedWithMeItem, userId, normalizedEmail);
        }
        return jdbcTemplate.query(sql, this::mapSharedWithMeItem, userId);
    }

    private SharedWithMeItemDto mapSharedWithMeItem(ResultSet rs, int rowNum) throws SQLException {
        return new SharedWithMeItemDto(
                rs.getString("resource_type"),
                rs.getObject("resource_id", UUID.class),
                rs.getString("name"),
                rs.getString("project_name"),
                rs.getString("shared_by"),
                rs.getString("permission_level"),
                rs.getString("message"),
                toInstant(rs.getTimestamp("shared_at"))
        );
    }

    private PortalResourceRow mapPortalResourceRow(ResultSet rs, int rowNum) throws SQLException {
        PortalResourceItemDto item = new PortalResourceItemDto(
                rs.getString("resource_type"),
                rs.getObject("resource_id", UUID.class),
                rs.getString("name"),
                rs.getString("project_name"),
                toInstant(rs.getTimestamp("updated_at")),
                toInstant(rs.getTimestamp("viewed_at"))
        );
        return new PortalResourceRow(item, rs.getBoolean("in_default_project"));
    }

    private Instant toInstant(Timestamp timestamp) {
        return timestamp != null ? timestamp.toInstant() : null;
    }
}
