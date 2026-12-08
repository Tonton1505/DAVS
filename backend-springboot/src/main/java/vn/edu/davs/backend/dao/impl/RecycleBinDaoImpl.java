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
