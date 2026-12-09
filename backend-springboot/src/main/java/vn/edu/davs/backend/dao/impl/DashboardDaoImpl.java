package vn.edu.davs.backend.dao.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dto.DashboardActionDto;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.DashboardTileDto;

@Slf4j
@Repository
public class DashboardDaoImpl implements IDashboardDao {

    private static final TypeReference<List<DashboardTileDto>> TILE_LIST_TYPE = new TypeReference<>() {};
    private static final TypeReference<List<DashboardActionDto>> ACTION_LIST_TYPE = new TypeReference<>() {};

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Autowired
    public DashboardDaoImpl(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
    }

    public DashboardDaoImpl(JdbcTemplate jdbcTemplate) {
        this(jdbcTemplate, new ObjectMapper());
    }

    @Override
    public Optional<DashboardDto> findById(UUID id) {
        if (id == null) {
            return Optional.empty();
        }
        String sql = """
                SELECT id, workbook_id, name, description, size_type, width, height,
                       tiles::text AS tiles, actions::text AS actions, definition::text AS definition,
                       created_by, created_at, updated_at
                FROM dashboards
                WHERE id = ? AND deleted_at IS NULL
                """;
        List<DashboardDto> list = jdbcTemplate.query(sql, this::mapRow, id);
        return list.stream().findFirst();
    }

    @Override
    public List<DashboardDto> findByWorkbookId(UUID workbookId) {
        String sql = """
                SELECT id, workbook_id, name, description, size_type, width, height,
                       tiles::text AS tiles, actions::text AS actions, definition::text AS definition,
                       created_by, created_at, updated_at
                FROM dashboards
                WHERE workbook_id = ? AND deleted_at IS NULL
                ORDER BY created_at ASC
                """;
        return jdbcTemplate.query(sql, this::mapRow, workbookId);
    }

    @Override
    public Optional<DashboardDto> findFirstActive() {
        String sql = """
                SELECT id, workbook_id, name, description, size_type, width, height,
                       tiles::text AS tiles, actions::text AS actions, definition::text AS definition,
                       created_by, created_at, updated_at
                FROM dashboards
                WHERE deleted_at IS NULL
                ORDER BY created_at ASC
                LIMIT 1
                """;
        List<DashboardDto> list = jdbcTemplate.query(sql, this::mapRow);
        return list.stream().findFirst();
    }

    @Override
    public DashboardDto create(UUID workbookId, String name, String description, String definition, UUID createdBy) {
        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        String jsonDef = (definition != null && !definition.isBlank()) ? definition : "{}";
        String sql = """
                INSERT INTO dashboards (id, workbook_id, name, description, definition, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?::jsonb, ?, ?, ?)
                """;
        jdbcTemplate.update(sql, id, workbookId, name, description, jsonDef, createdBy, now, now);
        return new DashboardDto(id, workbookId, name, description, jsonDef, createdBy, now, now);
    }

    @Override
    public void update(UUID id, String name, String description, String definition) {
        String sql = """
                UPDATE dashboards
                SET name = COALESCE(?, name),
                    description = COALESCE(?, description),
                    definition = COALESCE(?::jsonb, definition),
                    updated_at = now()
                WHERE id = ? AND deleted_at IS NULL
                """;
        jdbcTemplate.update(sql, name, description, definition, id);
    }

    @Override
    public void delete(UUID id) {
        String sql = "UPDATE dashboards SET deleted_at = now() WHERE id = ?";
        jdbcTemplate.update(sql, id);
    }

    private DashboardDto mapRow(ResultSet rs, int rowNum) throws SQLException {
        String sizeType = rs.getString("size_type");
        Integer width = rs.getObject("width", Integer.class);
        Integer height = rs.getObject("height", Integer.class);
        List<DashboardTileDto> tiles = parseJsonList(rs.getString("tiles"), TILE_LIST_TYPE);
        List<DashboardActionDto> actions = parseJsonList(rs.getString("actions"), ACTION_LIST_TYPE);
        Timestamp createdTs = rs.getTimestamp("created_at");
        Timestamp updatedTs = rs.getTimestamp("updated_at");
        return new DashboardDto(
                rs.getObject("id", UUID.class),
                rs.getObject("workbook_id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                sizeType != null && !sizeType.isBlank() ? sizeType : "FIXED",
                width != null ? width : 1366,
                height != null ? height : 768,
                tiles,
                actions,
                rs.getString("definition"),
                rs.getObject("created_by", UUID.class),
                createdTs != null ? createdTs.toInstant() : null,
                updatedTs != null ? updatedTs.toInstant() : null
        );
    }

    private <T> List<T> parseJsonList(String rawJson, TypeReference<List<T>> typeRef) {
        if (rawJson == null || rawJson.isBlank()) {
            return List.of();
        }
        try {
            List<T> parsed = objectMapper.readValue(rawJson, typeRef);
            return parsed != null ? parsed : List.of();
        } catch (JsonProcessingException ex) {
            log.debug("Could not parse dashboard JSONB list: {}", ex.getMessage());
            return List.of();
        }
    }
}
