package vn.edu.davs.backend.viz;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import vn.edu.davs.backend.dao.impl.DashboardDaoImpl;
import vn.edu.davs.backend.dao.impl.JdbcVizRepository;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.DashboardTileDto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DashboardTileAndDaoContractTests {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Test
    void dashboardTileDtoRoundTripsBothLegacyAndContractBJsonCleanly() throws Exception {
        UUID sheetId = UUID.randomUUID();
        String contractBJson = """
                {
                  "id": "tile-1",
                  "tileType": "SHEET",
                  "sheetId": "%s",
                  "title": "Doanh số theo Quốc gia",
                  "x": 0,
                  "y": 0,
                  "width": 6,
                  "height": 4,
                  "useAsFilter": true,
                  "config": { "metric": "Quantity", "aggregation": "SUM" }
                }
                """.formatted(sheetId);

        DashboardTileDto parsed = objectMapper.readValue(contractBJson, DashboardTileDto.class);
        assertThat(parsed.id()).isEqualTo("tile-1");
        assertThat(parsed.type()).isEqualTo("SHEET");
        assertThat(parsed.tileType()).isEqualTo("SHEET");
        assertThat(parsed.sheetId()).isEqualTo(sheetId);
        assertThat(parsed.w()).isEqualTo(6);
        assertThat(parsed.width()).isEqualTo(6);
        assertThat(parsed.h()).isEqualTo(4);
        assertThat(parsed.height()).isEqualTo(4);
        assertThat(parsed.useAsFilter()).isTrue();
        assertThat(parsed.config()).containsEntry("metric", "Quantity").containsEntry("aggregation", "SUM");

        // Serialized JSON exposes Contract B fields AND survives a second deserialization cleanly
        String serialized = objectMapper.writeValueAsString(parsed);
        JsonNode node = objectMapper.readTree(serialized);
        assertThat(node.get("tileType").asText()).isEqualTo("SHEET");
        assertThat(node.get("width").asInt()).isEqualTo(6);
        assertThat(node.get("height").asInt()).isEqualTo(4);
        assertThat(node.get("useAsFilter").asBoolean()).isTrue();
        assertThat(node.get("config").get("metric").asText()).isEqualTo("Quantity");

        DashboardTileDto roundTripped = objectMapper.readValue(serialized, DashboardTileDto.class);
        assertThat(roundTripped).isEqualTo(parsed);

        // Legacy JSON (type, w, h, content without useAsFilter/config) still deserializes cleanly
        String legacyJson = """
                {
                  "id": "legacy-1",
                  "sheetId": null,
                  "title": "Ghi chú",
                  "type": "TEXT",
                  "x": 6,
                  "y": 0,
                  "w": 6,
                  "h": 2,
                  "content": "Báo cáo Q4"
                }
                """;
        DashboardTileDto legacyParsed = objectMapper.readValue(legacyJson, DashboardTileDto.class);
        assertThat(legacyParsed.tileType()).isEqualTo("TEXT");
        assertThat(legacyParsed.width()).isEqualTo(6);
        assertThat(legacyParsed.height()).isEqualTo(2);
        assertThat(legacyParsed.content()).isEqualTo("Báo cáo Q4");
        assertThat(legacyParsed.useAsFilter()).isFalse();
        assertThat(legacyParsed.config()).isEmpty();

        // Legacy 9-arg constructor still works identically
        DashboardTileDto ctorTile = new DashboardTileDto("t-9", sheetId, "Title", "KPI", 0, 0, 4, 2, null);
        assertThat(ctorTile.tileType()).isEqualTo("KPI");
        assertThat(ctorTile.width()).isEqualTo(4);
        assertThat(ctorTile.height()).isEqualTo(2);
        assertThat(ctorTile.useAsFilter()).isFalse();
        assertThat(ctorTile.config()).isEqualTo(Map.of());
    }

    @Test
    @SuppressWarnings("unchecked")
    void dashboardDaoImplReadsTilesAndActionsFromJsonbAndResistsInvalidJson() throws Exception {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        DashboardDaoImpl daoImpl = new DashboardDaoImpl(jdbcTemplate, objectMapper);

        UUID dashId = UUID.randomUUID();
        UUID wbId = UUID.randomUUID();
        UUID sheetId = UUID.randomUUID();
        UUID creatorId = UUID.randomUUID();
        Instant now = Instant.parse("2026-12-09T10:00:00Z");

        String tilesJson = """
                [
                  {
                    "id": "tile-1",
                    "tileType": "SHEET",
                    "sheetId": "%s",
                    "title": "Doanh thu",
                    "x": 0,
                    "y": 0,
                    "width": 6,
                    "height": 4,
                    "useAsFilter": true,
                    "config": { "color": "#2563eb" }
                  }
                ]
                """.formatted(sheetId);
        String actionsJson = """
                [
                  {
                    "id": "act-1",
                    "name": "Lọc theo Quốc gia",
                    "type": "FILTER",
                    "sourceSheetId": "%s",
                    "targetSheetId": null,
                    "trigger": "SELECT",
                    "fields": ["Country"]
                  }
                ]
                """.formatted(sheetId);

        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject("id", UUID.class)).thenReturn(dashId);
        when(rs.getObject("workbook_id", UUID.class)).thenReturn(wbId);
        when(rs.getString("name")).thenReturn("Executive Dashboard");
        when(rs.getString("description")).thenReturn("Desc");
        when(rs.getString("size_type")).thenReturn("AUTOMATIC");
        when(rs.getObject("width", Integer.class)).thenReturn(1440);
        when(rs.getObject("height", Integer.class)).thenReturn(900);
        when(rs.getString("tiles")).thenReturn(tilesJson);
        when(rs.getString("actions")).thenReturn(actionsJson);
        when(rs.getString("definition")).thenReturn("{}");
        when(rs.getObject("created_by", UUID.class)).thenReturn(creatorId);
        when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(now));
        when(rs.getTimestamp("updated_at")).thenReturn(Timestamp.from(now));

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(dashId))).thenAnswer(inv -> {
            RowMapper<DashboardDto> mapper = inv.getArgument(1);
            return List.of(mapper.mapRow(rs, 0));
        });

        Optional<DashboardDto> loadedOpt = daoImpl.findById(dashId);
        assertThat(loadedOpt).isPresent();
        DashboardDto loaded = loadedOpt.get();
        assertThat(loaded.sizeType()).isEqualTo("AUTOMATIC");
        assertThat(loaded.width()).isEqualTo(1440);
        assertThat(loaded.height()).isEqualTo(900);
        assertThat(loaded.tiles()).hasSize(1);
        assertThat(loaded.tiles().get(0).tileType()).isEqualTo("SHEET");
        assertThat(loaded.tiles().get(0).useAsFilter()).isTrue();
        assertThat(loaded.tiles().get(0).width()).isEqualTo(6);
        assertThat(loaded.tiles().get(0).config()).containsEntry("color", "#2563eb");
        assertThat(loaded.actions()).hasSize(1);
        assertThat(loaded.actions().get(0).name()).isEqualTo("Lọc theo Quốc gia");

        ArgumentCaptor<String> findSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(findSql.capture(), any(RowMapper.class), eq(dashId));
        assertThat(findSql.getValue())
                .contains("tiles::text AS tiles")
                .contains("actions::text AS actions")
                .contains("deleted_at IS NULL");

        // Malformed JSONB degrades safely to empty lists instead of throwing
        when(rs.getString("tiles")).thenReturn("not-valid-json");
        when(rs.getString("actions")).thenReturn(null);
        Optional<DashboardDto> degraded = daoImpl.findById(dashId);
        assertThat(degraded).isPresent();
        assertThat(degraded.get().tiles()).isEmpty();
        assertThat(degraded.get().actions()).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void jdbcVizRepositoryFiltersOutSoftDeletedDashboards() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        JdbcVizRepository repo = new JdbcVizRepository(jdbcTemplate, objectMapper);
        UUID dashId = UUID.randomUUID();
        UUID wbId = UUID.randomUUID();

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(dashId))).thenReturn(List.of());
        repo.findDashboardById(dashId);
        ArgumentCaptor<String> findSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(findSql.capture(), any(RowMapper.class), eq(dashId));
        assertThat(findSql.getValue()).contains("deleted_at IS NULL");

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), eq(wbId))).thenReturn(List.of());
        repo.listDashboards(wbId);
        ArgumentCaptor<String> listSql = ArgumentCaptor.forClass(String.class);
        verify(jdbcTemplate).query(listSql.capture(), any(RowMapper.class), eq(wbId));
        assertThat(listSql.getValue()).contains("deleted_at IS NULL");
    }
}
