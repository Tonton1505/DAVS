package vn.edu.davs.backend.dao.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IRecycleBinDao;

@RequiredArgsConstructor
@Repository
public class RecycleBinDaoImpl implements IRecycleBinDao {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<RecycleBinRow> listDeletedItems(UUID ownerIdOrNull) {
        if (ownerIdOrNull == null) {
            String sql = """
                    SELECT 'PROJECT' AS resource_type,
                           p.id,
                           p.name,
                           parent.name AS parent_project_name,
                           p.deleted_at,
                           p.owner_id,
                           COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                    FROM projects p
                    LEFT JOIN projects parent ON parent.id = p.parent_id
                    LEFT JOIN users u ON u.id = p.owner_id
                    WHERE p.deleted_at IS NOT NULL
                    UNION ALL
                    SELECT 'WORKBOOK' AS resource_type,
                           w.id,
                           w.name,
                           p.name AS parent_project_name,
                           w.deleted_at,
                           w.owner_id,
                           COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                    FROM workbooks w
                    LEFT JOIN projects p ON p.id = w.project_id
                    LEFT JOIN users u ON u.id = w.owner_id
                    WHERE w.deleted_at IS NOT NULL
                    ORDER BY deleted_at DESC
                    """;
            return jdbcTemplate.query(sql, this::mapRow);
        }

        String sql = """
                SELECT 'PROJECT' AS resource_type,
                       p.id,
                       p.name,
                       parent.name AS parent_project_name,
                       p.deleted_at,
                       p.owner_id,
                       COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                FROM projects p
                LEFT JOIN projects parent ON parent.id = p.parent_id
                LEFT JOIN users u ON u.id = p.owner_id
                WHERE p.deleted_at IS NOT NULL AND p.owner_id = ?
                UNION ALL
                SELECT 'WORKBOOK' AS resource_type,
                       w.id,
                       w.name,
                       p.name AS parent_project_name,
                       w.deleted_at,
                       w.owner_id,
                       COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                FROM workbooks w
                LEFT JOIN projects p ON p.id = w.project_id
                LEFT JOIN users u ON u.id = w.owner_id
                WHERE w.deleted_at IS NOT NULL AND w.owner_id = ?
                ORDER BY deleted_at DESC
                """;
        return jdbcTemplate.query(sql, this::mapRow, ownerIdOrNull, ownerIdOrNull);
    }

    @Override
    public Optional<RecycleBinRow> findDeletedItem(String resourceType, UUID id) {
        if (resourceType == null || id == null) {
            return Optional.empty();
        }
        String normalized = resourceType.trim().toUpperCase(Locale.ROOT);
        String sql;
        if ("PROJECT".equals(normalized)) {
            sql = """
                    SELECT 'PROJECT' AS resource_type,
                           p.id,
                           p.name,
                           parent.name AS parent_project_name,
                           p.deleted_at,
                           p.owner_id,
                           COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                    FROM projects p
                    LEFT JOIN projects parent ON parent.id = p.parent_id
                    LEFT JOIN users u ON u.id = p.owner_id
                    WHERE p.id = ? AND p.deleted_at IS NOT NULL
                    """;
        } else if ("WORKBOOK".equals(normalized)) {
            sql = """
                    SELECT 'WORKBOOK' AS resource_type,
                           w.id,
                           w.name,
                           p.name AS parent_project_name,
                           w.deleted_at,
                           w.owner_id,
                           COALESCE(NULLIF(u.full_name, ''), u.email, 'Hệ thống') AS owner_name
                    FROM workbooks w
                    LEFT JOIN projects p ON p.id = w.project_id
                    LEFT JOIN users u ON u.id = w.owner_id
                    WHERE w.id = ? AND w.deleted_at IS NOT NULL
                    """;
        } else {
            return Optional.empty();
        }
        return jdbcTemplate.query(sql, this::mapRow, id).stream().findFirst();
    }

    @Override
    public boolean permanentDelete(String resourceType, UUID id) {
        if (resourceType == null || id == null) {
            return false;
        }
        String normalized = resourceType.trim().toUpperCase(Locale.ROOT);
        if ("WORKBOOK".equals(normalized)) {
            cleanupPolymorphicReferences("WORKBOOK", id);
            int deleted = jdbcTemplate.update("DELETE FROM workbooks WHERE id = ? AND deleted_at IS NOT NULL", id);
            return deleted > 0;
        }
        if ("PROJECT".equals(normalized)) {
            jdbcTemplate.update("UPDATE projects SET parent_id = NULL WHERE parent_id = ?", id);
            jdbcTemplate.update("UPDATE data_sources SET project_id = NULL WHERE project_id = ?", id);
            jdbcTemplate.update("DELETE FROM workbooks WHERE project_id = ?", id);
            cleanupPolymorphicReferences("PROJECT", id);
            int deleted = jdbcTemplate.update(
                    "DELETE FROM projects WHERE id = ? AND deleted_at IS NOT NULL AND is_default = FALSE",
                    id
            );
            return deleted > 0;
        }
        return false;
    }

    private void cleanupPolymorphicReferences(String resourceType, UUID resourceId) {
        jdbcTemplate.update(
                "DELETE FROM user_favorites WHERE upper(resource_type) = ? AND resource_id = ?",
                resourceType, resourceId);
        jdbcTemplate.update(
                "DELETE FROM user_recent_views WHERE upper(resource_type) = ? AND resource_id = ?",
                resourceType, resourceId);
        jdbcTemplate.update(
                "DELETE FROM content_shares WHERE upper(resource_type) = ? AND resource_id = ?",
                resourceType, resourceId);
        jdbcTemplate.update(
                "DELETE FROM permission_rules WHERE upper(resource_type) = ? AND resource_id = ?",
                resourceType, resourceId);
        jdbcTemplate.update(
                "DELETE FROM comments WHERE upper(resource_type) = ? AND resource_id = ?",
                resourceType, resourceId);
    }

    private RecycleBinRow mapRow(ResultSet rs, int rowNum) throws SQLException {
        Timestamp deletedTs = rs.getTimestamp("deleted_at");
        Instant deletedAt = deletedTs != null ? deletedTs.toInstant() : null;
        return new RecycleBinRow(
                rs.getString("resource_type"),
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("parent_project_name"),
                deletedAt,
                rs.getObject("owner_id", UUID.class),
                rs.getString("owner_name")
        );
    }
}
