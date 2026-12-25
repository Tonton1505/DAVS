package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IMySqlConnectionDao;
import vn.edu.davs.backend.dao.IMySqlConnectionDao.MySqlConnectionRow;
import vn.edu.davs.backend.dto.CreateMySqlConnectionRequest;
import vn.edu.davs.backend.dto.MySqlConnectionTestResponse;
import vn.edu.davs.backend.dto.TestMySqlConnectionRequest;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.MySqlConnectionRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SecretCryptoService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Unit tests for Stage 4 {@link MySqlConnectionServiceImpl} and {@link MySqlConnectionRestImpl}.
 */
class MySqlConnectionServiceAndRestTests {

    private DavsUser currentActor;
    private IMySqlConnectionDao connectionDao;
    private SecretCryptoService secretCryptoService;
    private AuditService auditService;
    private MySqlConnectionServiceImpl service;
    private MockMvc mockMvc;
    private ObjectMapper objectMapper;

    private final DavsUser creator =
            DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
    private final DavsUser otherCreator =
            DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other Creator", SiteRole.CREATOR);
    private final DavsUser viewer =
            DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);
    private final DavsUser admin =
            DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

    @BeforeEach
    void setUp() throws Exception {
        currentActor = creator;
        connectionDao = mock(IMySqlConnectionDao.class);
        secretCryptoService = mock(SecretCryptoService.class);
        auditService = mock(AuditService.class);
        objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

        Connection mockConn = mockHealthyMySqlConnection();
        service = new MySqlConnectionServiceImpl(
                connectionDao,
                secretCryptoService,
                auditService,
                (url, props) -> mockConn,
                (host, port, timeout) -> {
                },
                true
        );

        PermissionService permissionService = mock(PermissionService.class);
        doAnswer(inv -> {
            DavsUser user = inv.getArgument(0);
            SiteRole minRole = inv.getArgument(1);
            if (user == null || user.getSiteRole() == SiteRole.VIEWER
                    || (minRole == SiteRole.CREATOR && user.getSiteRole() == SiteRole.EXPLORER)) {
                throw new DavsException(ErrorCode.ERR_PRJ_03);
            }
            return null;
        }).when(permissionService).requireRole(any(), any());

        MySqlConnectionRestImpl controller = new MySqlConnectionRestImpl(service, permissionService);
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
    void listConnectionsBlocksViewerWith403AndHidesEncryptedPasswords() throws Exception {
        currentActor = viewer;
        mockMvc.perform(get("/api/v1/mysql-connections"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = creator;
        UUID connId = UUID.randomUUID();
        when(connectionDao.listAccessible(creator.getId(), false)).thenReturn(List.of(
                new MySqlConnectionRow(
                        connId,
                        "Kho MySQL Sales",
                        "db.example.com",
                        3306,
                        "sales_db",
                        "readonly_user",
                        "ENC_SECRET_DO_NOT_LEAK",
                        "ACTIVE",
                        Instant.now(),
                        creator.getId(),
                        Instant.now(),
                        Instant.now()
                )
        ));

        MvcResult result = mockMvc.perform(get("/api/v1/mysql-connections"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(connId.toString()))
                .andExpect(jsonPath("$[0].name").value("Kho MySQL Sales"))
                .andReturn();

        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("ENC_SECRET_DO_NOT_LEAK");
        assertThat(body).doesNotContain("encryptedPassword");
    }

    @Test
    void createConnectionTestsJdbcEncryptsSecretAndReturnsCreatedDto() throws Exception {
        UUID savedId = UUID.randomUUID();
        when(secretCryptoService.encrypt("MySecret#123")).thenReturn("ENC_AES_GCM_PAYLOAD");
        when(connectionDao.insert(
                eq("MySQL Thầy Ngọc"),
                eq("localhost"),
                eq(3306),
                eq("davs_sales"),
                eq("root"),
                eq("ENC_AES_GCM_PAYLOAD"),
                eq("ACTIVE"),
                any(Instant.class),
                eq(creator.getId())
        )).thenReturn(new MySqlConnectionRow(
                savedId,
                "MySQL Thầy Ngọc",
                "localhost",
                3306,
                "davs_sales",
                "root",
                "ENC_AES_GCM_PAYLOAD",
                "ACTIVE",
                Instant.now(),
                creator.getId(),
                Instant.now(),
                Instant.now()
        ));

        CreateMySqlConnectionRequest req = new CreateMySqlConnectionRequest(
                "MySQL Thầy Ngọc",
                "localhost",
                3306,
                "davs_sales",
                "root",
                "MySecret#123",
                true
        );

        MvcResult res = mockMvc.perform(post("/api/v1/mysql-connections")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(savedId.toString()))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();

        assertThat(res.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("MySecret#123")
                .doesNotContain("ENC_AES_GCM_PAYLOAD");
        verify(secretCryptoService).encrypt("MySecret#123");
    }

    @Test
    void testConnectionRejectsJdbcUrlInjectionInHost() {
        TestMySqlConnectionRequest malicious = new TestMySqlConnectionRequest(
                null,
                "localhost?allowLoadLocalInfile=true",
                3306,
                "sales_db",
                "root",
                "pass"
        );

        assertThatThrownBy(() -> service.testConnection(malicious, creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_02);

        for (String ssrfHost : new String[]{"169.254.169.254", "metadata.google.internal", "0.0.0.0", "fe80::1"}) {
            TestMySqlConnectionRequest ssrfReq = new TestMySqlConnectionRequest(
                    null, ssrfHost, 3306, "retail_db", "root", "pass"
            );
            assertThatThrownBy(() -> service.testConnection(ssrfReq, creator))
                    .as("Expected SSRF metadata block for: %s", ssrfHost)
                    .isInstanceOf(DavsException.class)
                    .extracting(e -> ((DavsException) e).getErrorCode())
                    .isEqualTo(ErrorCode.ERR_PRJ_08);
        }
    }

    @Test
    void testSavedConnectionDecryptsPasswordDiscoversTablesAndEnforcesOwnership() {
        UUID connId = UUID.randomUUID();
        MySqlConnectionRow row = new MySqlConnectionRow(
                connId,
                "Saved MySQL",
                "127.0.0.1",
                3306,
                "retail_db",
                "analyst",
                "ENC_STORED",
                "ACTIVE",
                null,
                creator.getId(),
                Instant.now(),
                Instant.now()
        );
        when(connectionDao.findById(connId)).thenReturn(Optional.of(row));
        when(secretCryptoService.decrypt("ENC_STORED")).thenReturn("DecryptedPass!1");

        assertThatThrownBy(() -> service.testConnection(
                new TestMySqlConnectionRequest(connId, null, null, null, null, null),
                otherCreator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        MySqlConnectionTestResponse response = service.testConnection(
                new TestMySqlConnectionRequest(connId, null, null, null, null, null),
                creator
        );

        assertThat(response.connected()).isTrue();
        assertThat(response.version()).isEqualTo("8.4.0");
        assertThat(response.tables()).containsExactly("orders");
        assertThat(response.schemas()).hasSize(1);
        assertThat(response.schemas().get(0).rowCount()).isEqualTo(120L);
        assertThat(response.schemas().get(0).columns()).hasSize(2);
        verify(connectionDao).updateTestStatus(eq(connId), eq("ACTIVE"), any(Instant.class));
    }

    @Test
    void deleteConnectionAllowsOwnerAndAdminBlocksOtherCreator() throws Exception {
        UUID connId = UUID.randomUUID();
        MySqlConnectionRow row = new MySqlConnectionRow(
                connId,
                "Conn",
                "127.0.0.1",
                3306,
                "db",
                "user",
                "ENC",
                "ACTIVE",
                null,
                creator.getId(),
                Instant.now(),
                Instant.now()
        );
        when(connectionDao.findById(connId)).thenReturn(Optional.of(row));

        currentActor = otherCreator;
        mockMvc.perform(delete("/api/v1/mysql-connections/" + connId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        currentActor = admin;
        mockMvc.perform(delete("/api/v1/mysql-connections/" + connId))
                .andExpect(status().isNoContent());

        verify(connectionDao).deleteById(connId);
    }

    @Test
    void mapsAuthenticationFailureToErrDat03AndUnreachableToErrDat01() {
        MySqlConnectionServiceImpl authFailService = new MySqlConnectionServiceImpl(
                connectionDao,
                secretCryptoService,
                auditService,
                (url, props) -> {
                    throw new SQLException("Access denied", "28000", 1045);
                },
                (host, port, timeout) -> {
                },
                true
        );

        assertThatThrownBy(() -> authFailService.testConnection(
                new TestMySqlConnectionRequest(null, "127.0.0.1", 3306, "db", "bad", "wrong"),
                creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_DAT_03);

        MySqlConnectionServiceImpl unreachableService = new MySqlConnectionServiceImpl(
                connectionDao,
                secretCryptoService,
                auditService,
                (url, props) -> mockHealthyMySqlConnection(),
                (host, port, timeout) -> {
                    throw new IOException("Connection timed out");
                },
                true
        );

        assertThatThrownBy(() -> unreachableService.testConnection(
                new TestMySqlConnectionRequest(null, "10.0.0.99", 3306, "db", "user", "pass"),
                creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_DAT_01);
    }

    @Test
    void handlesSocketTimeoutDisabledAndTranslatesSqlFailures() throws Exception {
        MySqlConnectionServiceImpl failingService = new MySqlConnectionServiceImpl(
                connectionDao,
                secretCryptoService,
                auditService,
                (url, props) -> {
                    throw new SQLException("Communications link failure", "08S01", 0);
                },
                (host, port, timeout) -> {
                },
                false
        );

        doThrow(new RuntimeException("audit skipped")).when(auditService).log(any());
        assertThatThrownBy(() -> failingService.testConnection(
                new TestMySqlConnectionRequest(null, "127.0.0.1", 3306, "db", "u", "p"),
                creator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_DAT_01);
    }

    private static Connection mockHealthyMySqlConnection() throws SQLException {
        Connection conn = mock(Connection.class);
        DatabaseMetaData meta = mock(DatabaseMetaData.class);
        when(conn.getCatalog()).thenReturn("retail_db");
        when(conn.getMetaData()).thenReturn(meta);
        when(meta.getDatabaseProductVersion()).thenReturn("8.4.0");

        ResultSet tablesRs = mock(ResultSet.class);
        when(tablesRs.next()).thenReturn(true, false);
        when(tablesRs.getString("TABLE_NAME")).thenReturn("orders");
        when(meta.getTables(eq("retail_db"), any(), eq("%"), any())).thenReturn(tablesRs);

        ResultSet colsRs = mock(ResultSet.class);
        when(colsRs.next()).thenReturn(true, true, false);
        when(colsRs.getString("COLUMN_NAME")).thenReturn("id", "revenue");
        when(colsRs.getString("TYPE_NAME")).thenReturn("INT", "DECIMAL");
        when(colsRs.getInt("NULLABLE")).thenReturn(DatabaseMetaData.columnNoNulls, DatabaseMetaData.columnNullable);
        when(meta.getColumns(eq("retail_db"), any(), eq("orders"), eq("%"))).thenReturn(colsRs);

        PreparedStatement countStmt = mock(PreparedStatement.class);
        ResultSet countRs = mock(ResultSet.class);
        when(conn.prepareStatement(anyString())).thenReturn(countStmt);
        when(countStmt.executeQuery()).thenReturn(countRs);
        when(countRs.next()).thenReturn(true);
        when(countRs.getLong(1)).thenReturn(120L);
        return conn;
    }
}
