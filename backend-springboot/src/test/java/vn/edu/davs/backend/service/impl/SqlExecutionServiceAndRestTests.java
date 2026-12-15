package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.ISqlQueryHistoryDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.IWorkbookDao.WorkbookRow;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.SqlColumnSchemaDto;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto.ColumnSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.SqlExecutionRestImpl;
import vn.edu.davs.backend.service.MySqlConnectionService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SqlSafetyValidator;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.service.impl.SqlExecutionServiceImpl.ColumnMapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Unit tests for Stage 4 {@link SqlExecutionServiceImpl} and {@link SqlExecutionRestImpl}.
 */
class SqlExecutionServiceAndRestTests {

    private DavsUser currentActor;
    private DataSource postgresDataSource;
    private MySqlConnectionService mySqlConnectionService;
    private WorkbookService workbookService;
    private IWorkbookDao workbookDao;
    private IProjectDao projectDao;
    private ISqlQueryHistoryDao historyDao;
    private PermissionService permissionService;
    private SqlExecutionServiceImpl service;
    private MockMvc mockMvc;
    private ObjectMapper objectMapper;

    private final DavsUser creator =
            DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
    private final DavsUser otherCreator =
            DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other", SiteRole.CREATOR);
    private final DavsUser viewer =
            DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);

    @BeforeEach
    void setUp() {
        currentActor = creator;
        postgresDataSource = mock(DataSource.class);
        mySqlConnectionService = mock(MySqlConnectionService.class);
        workbookService = mock(WorkbookService.class);
        workbookDao = mock(IWorkbookDao.class);
        projectDao = mock(IProjectDao.class);
        historyDao = mock(ISqlQueryHistoryDao.class);
        permissionService = mock(PermissionService.class);
        objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

        doAnswer(inv -> {
            DavsUser user = inv.getArgument(0);
            SiteRole minRole = inv.getArgument(1);
            if (user == null || user.getSiteRole() == SiteRole.VIEWER
                    || (minRole == SiteRole.CREATOR && user.getSiteRole() == SiteRole.EXPLORER)) {
                throw new DavsException(ErrorCode.ERR_PRJ_03);
            }
            return null;
        }).when(permissionService).requireRole(any(), any());

        service = new SqlExecutionServiceImpl(
                postgresDataSource,
                mySqlConnectionService,
                workbookService,
                workbookDao,
                projectDao,
                historyDao,
                permissionService,
                new SqlSafetyValidator()
        );

        SqlExecutionRestImpl controller = new SqlExecutionRestImpl(service, permissionService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return DavsUser.class.isAssignableFrom(parameter.getParameterType());
                    }

                    @Override
                    public Object resolveArgument(
                            MethodParameter parameter,
                            ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest,
                            WebDataBinderFactory binderFactory
                    ) {
                        return currentActor;
                    }
                })
                .build();
    }

    @Test
    void getSchemaReturnsWorkbookTableDatasetAndMySqlSchemasWhileBlockingViewer() throws Exception {
        currentActor = viewer;
        mockMvc.perform(get("/api/v1/sql/schema")
                        .param("sourceType", "WORKBOOK")
                        .param("sourceId", UUID.randomUUID().toString()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = creator;
        UUID wbId = UUID.randomUUID();
        when(workbookService.getWorkbookDataset(wbId, creator, true)).thenReturn(sampleWorkbookDataset(wbId));

        mockMvc.perform(get("/api/v1/sql/schema")
                        .param("sourceType", "WORKBOOK")
                        .param("sourceId", wbId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].tableName").value("dataset"))
                .andExpect(jsonPath("$[0].columns[0].name").value("Vung"))
                .andExpect(jsonPath("$[0].columns[1].name").value("Doanh_thu"));

        UUID connId = UUID.randomUUID();
        when(mySqlConnectionService.inspectSchemas(connId, creator)).thenReturn(List.of(
                new SqlTableSchemaDto("orders", 500, List.of(new SqlColumnSchemaDto("id", "INT", false)))
        ));

        mockMvc.perform(get("/api/v1/sql/schema")
                        .param("sourceType", "MYSQL")
                        .param("sourceId", connId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].tableName").value("orders"));
    }

    @Test
    void executeBlockedSqlLogsBlockedHistoryAndReturns422() throws Exception {
        UUID wbId = UUID.randomUUID();
        SqlExecuteRequest req = new SqlExecuteRequest("WORKBOOK", wbId, "dataset", "SELECT * FROM users");

        mockMvc.perform(post("/api/v1/sql/execute")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-08"));

        verify(historyDao).insertHistory(
                eq(creator.getId()),
                eq("WORKBOOK"),
                eq(wbId),
                isNull(),
                eq("SELECT * FROM users"),
                eq("UNKNOWN"),
                eq(0),
                eq(0),
                anyLong(),
                eq("BLOCKED"),
                anyString()
        );
    }

    @Test
    void executeMySqlSelectAndUpdateReturnsRowsAffectedCountAndUpdatedSchema() throws Exception {
        UUID connId = UUID.randomUUID();
        Connection mysqlConn = mock(Connection.class);
        Statement stmt = mock(Statement.class);
        ResultSet rs = mockSelectResultSet(
                new String[]{"Vung", "tong"},
                new String[]{"VARCHAR", "DOUBLE"},
                List.<Object[]>of(new Object[]{"Miền Bắc", 240_000_000.0})
        );
        when(mySqlConnectionService.openSavedConnection(connId, creator)).thenReturn(mysqlConn);
        when(mysqlConn.createStatement()).thenReturn(stmt);
        when(stmt.executeQuery(contains("GROUP BY"))).thenReturn(rs);

        SqlExecuteRequest selectReq = new SqlExecuteRequest(
                "MYSQL",
                connId,
                "orders",
                "SELECT Vung, SUM(Doanh_thu) AS tong FROM orders GROUP BY Vung"
        );
        mockMvc.perform(post("/api/v1/sql/execute")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(selectReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statementType").value("SELECT"))
                .andExpect(jsonPath("$.rows[0].Vung").value("Miền Bắc"))
                .andExpect(jsonPath("$.totalRows").value(1));

        // Now UPDATE on MySQL table refreshes data grid & schema
        when(stmt.executeUpdate("UPDATE orders SET status = 'DONE' WHERE id = 1")).thenReturn(1);
        ResultSet refreshedRs = mockSelectResultSet(
                new String[]{"id", "status"},
                new String[]{"INT", "VARCHAR"},
                List.<Object[]>of(new Object[]{1, "DONE"})
        );
        when(stmt.executeQuery("SELECT * FROM `orders` LIMIT 200")).thenReturn(refreshedRs);
        when(mySqlConnectionService.inspectSchemas(connId, creator)).thenReturn(List.of(
                new SqlTableSchemaDto("orders", 1, List.of(new SqlColumnSchemaDto("id", "INT", false)))
        ));

        // Update WITHOUT passing tableName -> infers 'orders' automatically
        SqlExecuteResponse updateRes = service.executeSql(
                new SqlExecuteRequest("MYSQL", connId, null, "UPDATE orders SET status = 'DONE' WHERE id = 1"),
                creator
        );
        assertThat(updateRes.statementType()).isEqualTo("UPDATE");
        assertThat(updateRes.affectedRows()).isEqualTo(1);
        assertThat(updateRes.rows().get(0).get("status")).isEqualTo("DONE");
        assertThat(updateRes.updatedSchema()).hasSize(1);
    }

    @Test
    void executeWorkbookUpdatePersistsDefinitionJsonAndBlocksNonWriter() throws Exception {
        UUID wbId = UUID.randomUUID();
        when(workbookService.getWorkbookDataset(wbId, creator, true)).thenReturn(sampleWorkbookDataset(wbId));
        when(workbookService.getWorkbookDataset(wbId, otherCreator, true)).thenReturn(sampleWorkbookDataset(wbId));
        when(workbookDao.findById(wbId)).thenReturn(Optional.of(new WorkbookRow(
                wbId,
                UUID.randomUUID(),
                "Default",
                "Sales",
                null,
                1,
                creator.getId(),
                "Creator",
                "IMPORTED",
                false,
                100L,
                "sales.csv",
                Instant.now(),
                Instant.now()
        )));

        // Other creator without SAVE capability cannot UPDATE workbook
        assertThatThrownBy(() -> service.executeSql(
                new SqlExecuteRequest("WORKBOOK", wbId, "dataset", "UPDATE dataset SET Doanh_thu = 999"),
                otherCreator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        // Owner updates via isolated pg_temp table and updates workbooks.definition JSONB
        Connection pgConn = mock(Connection.class);
        Statement ddlStmt = mock(Statement.class);
        PreparedStatement insertPs = mock(PreparedStatement.class);
        Statement execStmt = mock(Statement.class);
        ResultSet refreshedRs = mockSelectResultSet(
                new String[]{"vung", "doanh_thu"},
                new String[]{"TEXT", "FLOAT8"},
                List.<Object[]>of(new Object[]{"Miền Bắc", 999.0})
        );
        when(postgresDataSource.getConnection()).thenReturn(pgConn);
        when(pgConn.getAutoCommit()).thenReturn(true);
        when(pgConn.createStatement()).thenReturn(ddlStmt, execStmt);
        when(pgConn.prepareStatement(contains("INSERT INTO dataset"))).thenReturn(insertPs);
        when(execStmt.executeUpdate(anyString())).thenReturn(1);
        when(execStmt.executeQuery(contains("SELECT * FROM dataset LIMIT"))).thenReturn(refreshedRs);

        SqlExecuteResponse res = service.executeSql(
                new SqlExecuteRequest(
                        "WORKBOOK",
                        wbId,
                        "dataset",
                        "UPDATE dataset SET `Doanh_thu` = 999 WHERE `Vung` = 'Miền Bắc'"
                ),
                creator
        );

        assertThat(res.statementType()).isEqualTo("UPDATE");
        assertThat(res.affectedRows()).isEqualTo(1);
        assertThat(res.rows()).hasSize(1);
        assertThat(res.rows().get(0)).containsEntry("Vung", "Miền Bắc");
        assertThat(res.rows().get(0)).containsEntry("Doanh_thu", 999.0);
        verify(ddlStmt).execute(contains("CREATE TEMP TABLE dataset"));
        verify(workbookDao).updateDefinitionJson(eq(wbId), contains("\"sqlModified\":true"));
        verify(pgConn).commit();
    }

    @Test
    void adaptsBackticksAndMixedCaseQuotedIdentifiersSafelyAndListsHistory() throws Exception {
        List<ColumnMapping> mappings = SqlExecutionServiceImpl.buildColumnMappings(List.of(
                new ColumnSchemaDto("Vùng", "STRING", "DIMENSION"),
                new ColumnSchemaDto("Số lượng", "NUMBER", "MEASURE"),
                new ColumnSchemaDto("Đơn giá", "NUMBER", "MEASURE")
        ));
        assertThat(mappings).extracting(ColumnMapping::sqlName).containsExactly("vung", "so_luong", "don_gia");

        String adapted = SqlExecutionServiceImpl.adaptSqlForPostgresTempTable(
                "SELECT `Vùng`, \"Số lượng\" FROM dataset WHERE `Vùng` = 'Số lượng'",
                mappings
        );
        assertThat(adapted).isEqualTo("SELECT \"vung\", \"so_luong\" FROM dataset WHERE \"vung\" = 'Số lượng'");

        when(historyDao.listRecentByUser(creator.getId(), 20)).thenReturn(List.of(
                new SqlQueryHistoryDto(
                        UUID.randomUUID(),
                        "WORKBOOK",
                        UUID.randomUUID(),
                        null,
                        "SELECT * FROM dataset",
                        "SELECT",
                        10,
                        0,
                        12L,
                        "SUCCESS",
                        null,
                        Instant.now()
                )
        ));

        mockMvc.perform(get("/api/v1/sql/history"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].statementType").value("SELECT"))
                .andExpect(jsonPath("$[0].status").value("SUCCESS"));
    }

    @Test
    void saveAsDatasetExecutesQueryResolvesDefaultProjectAndUploadsCleanCsvWorkbook() throws Exception {
        UUID connId = UUID.randomUUID();
        UUID defaultProjectId = UUID.randomUUID();
        UUID createdWbId = UUID.randomUUID();

        Connection mysqlConn = mock(Connection.class);
        Statement stmt = mock(Statement.class);
        ResultSet rs = mockSelectResultSet(
                new String[]{"Vung", "Doanh_thu"},
                new String[]{"VARCHAR", "DOUBLE"},
                List.<Object[]>of(new Object[]{"Miền Bắc", 240_000_000.0})
        );
        when(mySqlConnectionService.openSavedConnection(connId, creator)).thenReturn(mysqlConn);
        when(mysqlConn.createStatement()).thenReturn(stmt);
        when(stmt.executeQuery(anyString())).thenReturn(rs);

        when(projectDao.listActiveProjects()).thenReturn(List.of(
                new ProjectDto(
                        defaultProjectId,
                        "Default",
                        null,
                        null,
                        creator.getId(),
                        "INHERIT",
                        true,
                        0,
                        Instant.now(),
                        Instant.now()
                )
        ));
        when(workbookService.uploadWorkbook(
                eq(defaultProjectId),
                eq("Clean Regional Sales"),
                anyString(),
                eq(false),
                anyString(),
                any(),
                eq(creator)
        )).thenReturn(new WorkbookDto(
                createdWbId,
                defaultProjectId,
                "Default",
                "Clean Regional Sales",
                "Dữ liệu sạch",
                1,
                creator.getId(),
                "Creator",
                "IMPORTED",
                false,
                64L,
                "Clean Regional Sales.csv",
                List.of(),
                Instant.now(),
                Instant.now()
        ));

        SqlSaveAsDatasetRequest req = new SqlSaveAsDatasetRequest(
                "Clean Regional Sales",
                "Dữ liệu sạch",
                null,
                "MYSQL",
                connId,
                "orders",
                "SELECT Vung, Doanh_thu FROM orders",
                null,
                null,
                false
        );

        mockMvc.perform(post("/api/v1/sql/save-as-dataset")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(createdWbId.toString()))
                .andExpect(jsonPath("$.name").value("Clean Regional Sales"));
    }

    @Test
    void saveAsDatasetSupportsDirectTabularPayloadAndRejectsEmptyColumns() throws Exception {
        UUID projectId = UUID.randomUUID();
        UUID wbId = UUID.randomUUID();

        SqlSaveAsDatasetRequest emptyReq = new SqlSaveAsDatasetRequest(
                "Empty Dataset",
                null,
                projectId,
                null,
                null,
                null,
                null,
                List.of(),
                List.of(),
                false
        );
        mockMvc.perform(post("/api/v1/sql/save-as-dataset")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(emptyReq)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-VIZ-01"));

        when(workbookService.uploadWorkbook(
                eq(projectId),
                eq("Direct SQL Export"),
                anyString(),
                eq(true),
                anyString(),
                any(),
                eq(creator)
        )).thenReturn(new WorkbookDto(
                wbId,
                projectId,
                "Sales",
                "Direct SQL Export",
                null,
                2,
                creator.getId(),
                "Creator",
                "IMPORTED",
                false,
                32L,
                "Direct SQL Export.csv",
                List.of(),
                Instant.now(),
                Instant.now()
        ));

        SqlSaveAsDatasetRequest directReq = new SqlSaveAsDatasetRequest(
                "Direct SQL Export",
                null,
                projectId,
                null,
                null,
                null,
                null,
                List.of("Vung", "Doanh_thu"),
                List.of(Map.of("Vung", "Miền Bắc", "Doanh_thu", 500)),
                true
        );

        mockMvc.perform(post("/api/v1/sql/save-as-dataset")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(directReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(wbId.toString()))
                .andExpect(jsonPath("$.currentVersion").value(2));
    }

    private static WorkbookDatasetDto sampleWorkbookDataset(UUID wbId) {
        return new WorkbookDatasetDto(
                wbId,
                "Sales",
                "sales.csv",
                1,
                1,
                List.of(
                        new ColumnSchemaDto("Vung", "STRING", "DIMENSION"),
                        new ColumnSchemaDto("Doanh_thu", "NUMBER", "MEASURE")
                ),
                List.of(Map.of("Vung", "Miền Bắc", "Doanh_thu", 240_000_000.0))
        );
    }

    private static ResultSet mockSelectResultSet(
            String[] colNames,
            String[] colTypes,
            List<Object[]> data
    ) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        ResultSetMetaData meta = mock(ResultSetMetaData.class);
        when(rs.getMetaData()).thenReturn(meta);
        when(meta.getColumnCount()).thenReturn(colNames.length);
        for (int i = 0; i < colNames.length; i++) {
            int idx = i + 1;
            when(meta.getColumnLabel(idx)).thenReturn(colNames[i]);
            when(meta.getColumnName(idx)).thenReturn(colNames[i]);
            when(meta.getColumnTypeName(idx)).thenReturn(colTypes[i]);
            when(meta.isNullable(idx)).thenReturn(ResultSetMetaData.columnNullable);
        }

        Boolean[] nextSeq = new Boolean[data.size() + 1];
        for (int i = 0; i < data.size(); i++) {
            nextSeq[i] = Boolean.TRUE;
        }
        nextSeq[data.size()] = Boolean.FALSE;
        if (nextSeq.length == 1) {
            when(rs.next()).thenReturn(false);
        } else {
            Boolean[] rest = new Boolean[nextSeq.length - 1];
            System.arraycopy(nextSeq, 1, rest, 0, rest.length);
            when(rs.next()).thenReturn(nextSeq[0], rest);
        }

        for (int col = 1; col <= colNames.length; col++) {
            int colIdx = col - 1;
            if (data.isEmpty()) {
                when(rs.getObject(col)).thenReturn(null);
            } else if (data.size() == 1) {
                when(rs.getObject(col)).thenReturn(data.get(0)[colIdx]);
            } else {
                Object[] restVals = new Object[data.size() - 1];
                for (int r = 1; r < data.size(); r++) {
                    restVals[r - 1] = data.get(r)[colIdx];
                }
                when(rs.getObject(col)).thenReturn(data.get(0)[colIdx], restVals);
            }
        }
        return rs;
    }
}
