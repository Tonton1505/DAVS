package vn.edu.davs.backend.viz;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dao.impl.JdbcVizRepository;
import vn.edu.davs.backend.dto.SaveSheetRequest;
import vn.edu.davs.backend.dto.SheetDto;
import vn.edu.davs.backend.enu.ChartType;
import vn.edu.davs.backend.rest.impl.SheetRestImpl;
import vn.edu.davs.backend.service.SheetService;
import vn.edu.davs.backend.service.impl.SheetServiceImpl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies Contract A {@code SheetConfig} lossless persistence and all 7 chart types
 * across {@link ChartType}, {@link SaveSheetRequest}, {@link SheetDto}, {@link JdbcVizRepository},
 * and {@link SheetRestImpl}.
 */
class SheetConfigContractTests {

    private final ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @Test
    void supportsAllSevenContractAChartTypesAndRoundTripsFullSheetConfigThroughJdbc() throws Exception {
        assertThat(ChartType.values()).containsExactlyInAnyOrder(
                ChartType.BAR,
                ChartType.STACKED_BAR,
                ChartType.LINE,
                ChartType.AREA,
                ChartType.PIE,
                ChartType.SCATTER,
                ChartType.TABLE
        );

        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        JdbcVizRepository repo = new JdbcVizRepository(jdbcTemplate, objectMapper);

        UUID workbookId = UUID.randomUUID();
        Map<String, Object> marks = new LinkedHashMap<>();
        marks.put("color", "Category");
        marks.put("size", null);
        marks.put("label", null);
        marks.put("detail", null);
        marks.put("tooltip", null);

        Map<String, Object> analytics = new LinkedHashMap<>();
        analytics.put("showAverageLine", true);
        analytics.put("constantLine", null);
        analytics.put("showTotals", false);

        Map<String, Object> fullConfig = new LinkedHashMap<>();
        fullConfig.put("chartType", "STACKED_BAR");
        fullConfig.put("columns", List.of("Country"));
        fullConfig.put("rows", List.of("Quantity"));
        fullConfig.put("aggregation", "AVG");
        fullConfig.put("sortOrder", "DESC");
        fullConfig.put("showMarkLabels", true);
        fullConfig.put("marks", marks);
        fullConfig.put("filters", List.of(Map.of(
                "field", "Country",
                "operator", "IN",
                "values", List.of("United Kingdom", "Germany")
        )));
        fullConfig.put("analytics", analytics);
        // Verify top-level null entries inside config do not cause Map.copyOf NullPointerException
        fullConfig.put("optionalNote", null);

        ArgumentCaptor<Object[]> argsCaptor = ArgumentCaptor.forClass(Object[].class);
        when(jdbcTemplate.update(anyString(), argsCaptor.capture())).thenReturn(1);

        SaveSheetRequest request = new SaveSheetRequest(
                "Doanh số theo Quốc gia",
                ChartType.STACKED_BAR,
                fullConfig,
                null
        );
        SheetDto created = repo.createSheet(workbookId, request);

        assertThat(created.chartType()).isEqualTo(ChartType.STACKED_BAR);
        assertThat(created.config()).isEqualTo(fullConfig);

        // Capture exact values written into Postgres (chart_type and JSONB definition string)
        Object[] persistedArgs = argsCaptor.getValue();
        UUID persistedId = (UUID) persistedArgs[0];
        String persistedChartType = (String) persistedArgs[3];
        String persistedDefJson = (String) persistedArgs[4];
        assertThat(persistedChartType).isEqualTo("STACKED_BAR");

        // Feed the exact serialized JSONB string back through JdbcVizRepository.findSheetById RowMapper
        ResultSet rs = mock(ResultSet.class);
        Timestamp nowTs = Timestamp.from(Instant.now());
        when(rs.getObject("id", UUID.class)).thenReturn(persistedId);
        when(rs.getObject("workbook_id", UUID.class)).thenReturn(workbookId);
        when(rs.getString("name")).thenReturn("Doanh số theo Quốc gia");
        when(rs.getString("chart_type")).thenReturn(persistedChartType);
        when(rs.getString("definition")).thenReturn(persistedDefJson);
        when(rs.getString("tooltip_config")).thenReturn(null);
        when(rs.getTimestamp("created_at")).thenReturn(nowTs);
        when(rs.getTimestamp("updated_at")).thenReturn(nowTs);

        when(jdbcTemplate.query(anyString(), any(RowMapper.class), any(Object[].class)))
                .thenAnswer(invocation -> {
                    @SuppressWarnings("unchecked")
                    RowMapper<SheetDto> mapper = invocation.getArgument(1);
                    return List.of(mapper.mapRow(rs, 0));
                });

        Optional<SheetDto> reloadedOpt = repo.findSheetById(persistedId);
        assertThat(reloadedOpt).isPresent();
        SheetDto reloaded = reloadedOpt.get();
        assertThat(reloaded.chartType()).isEqualTo(ChartType.STACKED_BAR);
        assertThat(reloaded.definition()).isEqualTo(fullConfig);
        assertThat(reloaded.config()).isEqualTo(fullConfig);
    }

    @Test
    void restAcceptsContractAConfigAliasInfersChartTypeAndExposesBothConfigAndDefinition() throws Exception {
        VizRepository vizRepository = mock(VizRepository.class);
        SheetService sheetService = new SheetServiceImpl(vizRepository);
        MockMvc mockMvc = MockMvcBuilders
                .standaloneSetup(new SheetRestImpl(sheetService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();

        UUID workbookId = UUID.randomUUID();
        UUID sheetId = UUID.randomUUID();

        when(vizRepository.existsSheetName(workbookId, "Phân tích Stacked Bar", null)).thenReturn(false);
        when(vizRepository.createSheet(any(), any())).thenAnswer(invocation -> {
            SaveSheetRequest req = invocation.getArgument(1);
            return new SheetDto(
                    sheetId,
                    workbookId,
                    req.name().trim(),
                    req.chartType(),
                    req.definition(),
                    req.tooltipConfig(),
                    Instant.now(),
                    Instant.now()
            );
        });

        // Request omits top-level chartType and uses Contract A "config" field with explicit nulls
        String createPayload = """
                {
                  "name": "Phân tích Stacked Bar",
                  "datasourceId": "00000000-0000-0000-0000-000000000101",
                  "config": {
                    "chartType": "STACKED_BAR",
                    "columns": ["Country"],
                    "rows": ["Quantity"],
                    "aggregation": "AVG",
                    "sortOrder": "DESC",
                    "showMarkLabels": true,
                    "marks": {
                      "color": "Category",
                      "size": null,
                      "label": null,
                      "detail": null,
                      "tooltip": null
                    },
                    "filters": [
                      { "field": "Country", "operator": "IN", "values": ["United Kingdom", "Germany"] }
                    ],
                    "analytics": {
                      "showAverageLine": true,
                      "constantLine": null,
                      "showTotals": false
                    }
                  }
                }
                """;

        mockMvc.perform(post("/api/v1/workbooks/{workbookId}/sheets", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(sheetId.toString()))
                .andExpect(jsonPath("$.chartType").value("STACKED_BAR"))
                .andExpect(jsonPath("$.config.chartType").value("STACKED_BAR"))
                .andExpect(jsonPath("$.config.columns[0]").value("Country"))
                .andExpect(jsonPath("$.config.rows[0]").value("Quantity"))
                .andExpect(jsonPath("$.config.aggregation").value("AVG"))
                .andExpect(jsonPath("$.config.sortOrder").value("DESC"))
                .andExpect(jsonPath("$.config.showMarkLabels").value(true))
                .andExpect(jsonPath("$.config.marks.color").value("Category"))
                .andExpect(jsonPath("$.config.marks.size").isEmpty())
                .andExpect(jsonPath("$.config.filters[0].operator").value("IN"))
                .andExpect(jsonPath("$.config.filters[0].values[1]").value("Germany"))
                .andExpect(jsonPath("$.config.analytics.showAverageLine").value(true))
                .andExpect(jsonPath("$.config.analytics.constantLine").isEmpty())
                .andExpect(jsonPath("$.config.analytics.showTotals").value(false))
                .andExpect(jsonPath("$.definition.aggregation").value("AVG"))
                .andExpect(jsonPath("$.definition.analytics.showAverageLine").value(true));

        // Also verify PUT update using legacy "definition" field works and preserves full SheetConfig
        SheetDto existing = new SheetDto(
                sheetId,
                workbookId,
                "Phân tích Stacked Bar",
                ChartType.STACKED_BAR,
                Map.of(),
                null,
                Instant.now(),
                Instant.now()
        );
        when(vizRepository.findSheetById(sheetId)).thenReturn(Optional.of(existing));
        when(vizRepository.existsSheetName(workbookId, "Bảng tổng hợp", sheetId)).thenReturn(false);
        when(vizRepository.updateSheet(any(), any())).thenAnswer(invocation -> {
            SaveSheetRequest req = invocation.getArgument(1);
            return new SheetDto(
                    sheetId,
                    workbookId,
                    req.name().trim(),
                    req.chartType(),
                    req.definition(),
                    req.tooltipConfig(),
                    existing.createdAt(),
                    Instant.now()
            );
        });

        String updatePayload = """
                {
                  "name": "Bảng tổng hợp",
                  "chartType": "TABLE",
                  "definition": {
                    "chartType": "TABLE",
                    "columns": ["Country"],
                    "rows": ["Quantity"],
                    "aggregation": "SUM",
                    "analytics": { "showAverageLine": false, "constantLine": 100, "showTotals": true }
                  }
                }
                """;

        mockMvc.perform(put("/api/v1/workbooks/{workbookId}/sheets/{sheetId}", workbookId, sheetId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chartType").value("TABLE"))
                .andExpect(jsonPath("$.config.analytics.showTotals").value(true))
                .andExpect(jsonPath("$.config.analytics.constantLine").value(100))
                .andExpect(jsonPath("$.definition.aggregation").value("SUM"));

        // Verify GET sheet returns both config and definition cleanly
        SheetDto storedSheet = new SheetDto(
                sheetId,
                workbookId,
                "Bảng tổng hợp",
                ChartType.TABLE,
                Map.of("chartType", "TABLE", "aggregation", "SUM"),
                null,
                existing.createdAt(),
                Instant.now()
        );
        when(vizRepository.listSheets(workbookId)).thenReturn(List.of(storedSheet));
        when(vizRepository.findSheetById(sheetId)).thenReturn(Optional.of(storedSheet));

        mockMvc.perform(get("/api/v1/workbooks/{workbookId}/sheets", workbookId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].chartType").value("TABLE"))
                .andExpect(jsonPath("$[0].config.aggregation").value("SUM"))
                .andExpect(jsonPath("$[0].definition.aggregation").value("SUM"));

        // Verify duplicate name returns 409 ERR-VIZ-05 and blank name fails validation with 400
        when(vizRepository.existsSheetName(workbookId, "Bảng tổng hợp", null)).thenReturn(true);
        mockMvc.perform(post("/api/v1/workbooks/{workbookId}/sheets", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Bảng tổng hợp\",\"chartType\":\"BAR\",\"config\":{}}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ERR-VIZ-05"));

        mockMvc.perform(post("/api/v1/workbooks/{workbookId}/sheets", workbookId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"   \",\"chartType\":\"BAR\",\"config\":{}}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void chartTypeFromStringHandlesCaseWhitespaceAndUnknownSafely() {
        assertThat(ChartType.fromStringOrDefault("stacked_bar", ChartType.BAR)).isEqualTo(ChartType.STACKED_BAR);
        assertThat(ChartType.fromStringOrDefault("  PIE ", ChartType.BAR)).isEqualTo(ChartType.PIE);
        assertThat(ChartType.fromStringOrDefault("UNKNOWN_TYPE", ChartType.BAR)).isEqualTo(ChartType.BAR);
        assertThat(ChartType.fromStringOrDefault(null, ChartType.TABLE)).isEqualTo(ChartType.TABLE);
    }
}
