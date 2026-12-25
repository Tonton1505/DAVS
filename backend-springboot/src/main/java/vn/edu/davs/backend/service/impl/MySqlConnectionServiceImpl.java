package vn.edu.davs.backend.service.impl;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IMySqlConnectionDao;
import vn.edu.davs.backend.dao.IMySqlConnectionDao.MySqlConnectionRow;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.CreateMySqlConnectionRequest;
import vn.edu.davs.backend.dto.MySqlConnectionDto;
import vn.edu.davs.backend.dto.MySqlConnectionTestResponse;
import vn.edu.davs.backend.dto.SqlColumnSchemaDto;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.TestMySqlConnectionRequest;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.MySqlConnectionService;
import vn.edu.davs.backend.service.SecretCryptoService;

/**
 * Production MySQL connection manager with AES-256-GCM credential encryption,
 * JDBC URL injection validation, and live MySQL metadata discovery (Stage 4).
 */
@Service
public class MySqlConnectionServiceImpl implements MySqlConnectionService {

    private static final Logger LOG = LoggerFactory.getLogger(MySqlConnectionServiceImpl.class);

    private static final int DEFAULT_MYSQL_PORT = 3306;
    private static final int SOCKET_TIMEOUT_MS = 5_000;
    private static final int MAX_DISCOVERED_TABLES = 100;

    private static final Pattern SAFE_HOST_PATTERN = Pattern.compile("^[a-zA-Z0-9._:-]+$");
    private static final Pattern SAFE_DB_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]+$");

    @FunctionalInterface
    interface JdbcConnectionOpener {
        Connection open(String jdbcUrl, Properties props) throws SQLException;
    }

    @FunctionalInterface
    interface TcpReachabilityProbe {
        void check(String host, int port, int timeoutMs) throws IOException;
    }

    private final IMySqlConnectionDao connectionDao;
    private final SecretCryptoService secretCryptoService;
    private final AuditService auditService;
    private final JdbcConnectionOpener connectionOpener;
    private final TcpReachabilityProbe tcpProbe;
    private final boolean realTcpCheck;

    @Autowired
    public MySqlConnectionServiceImpl(
            IMySqlConnectionDao connectionDao,
            SecretCryptoService secretCryptoService,
            AuditService auditService,
            @Value("${davs.datasource.real-connection-check:true}") boolean realTcpCheck
    ) {
        this(
                connectionDao,
                secretCryptoService,
                auditService,
                DriverManager::getConnection,
                MySqlConnectionServiceImpl::probeTcpSocket,
                realTcpCheck
        );
    }

    MySqlConnectionServiceImpl(
            IMySqlConnectionDao connectionDao,
            SecretCryptoService secretCryptoService,
            AuditService auditService,
            JdbcConnectionOpener connectionOpener,
            TcpReachabilityProbe tcpProbe,
            boolean realTcpCheck
    ) {
        this.connectionDao = connectionDao;
        this.secretCryptoService = secretCryptoService;
        this.auditService = auditService;
        this.connectionOpener = connectionOpener;
        this.tcpProbe = tcpProbe;
        this.realTcpCheck = realTcpCheck;
    }

    @Override
    @Transactional(readOnly = true)
    public List<MySqlConnectionDto> listConnections(DavsUser actor) {
        boolean isAdmin = isAdmin(actor);
        return connectionDao.listAccessible(actor.getId(), isAdmin).stream()
                .map(MySqlConnectionRow::toDto)
                .toList();
    }

    @Override
    @Transactional
    public MySqlConnectionDto createConnection(CreateMySqlConnectionRequest request, DavsUser actor) {
        if (request == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String name = normalizeRequiredText(request.name());
        String host = validateSafeHost(request.host());
        int port = resolvePort(request.port());
        String databaseName = validateSafeDatabaseName(request.databaseName());
        String username = normalizeRequiredText(request.username());
        String password = request.password() != null ? request.password() : "";

        boolean shouldTest = request.testBeforeSave() == null || Boolean.TRUE.equals(request.testBeforeSave());
        String initialStatus = "ACTIVE";
        Instant testedAt = null;
        if (shouldTest) {
            probeAndInspect(host, port, databaseName, username, password);
            testedAt = Instant.now();
        }

        String encryptedPassword = secretCryptoService.encrypt(password);
        MySqlConnectionRow saved = connectionDao.insert(
                name,
                host,
                port,
                databaseName,
                username,
                encryptedPassword != null ? encryptedPassword : "",
                initialStatus,
                testedAt,
                actor.getId()
        );

        auditService.log(AuditEvent.of(
                        "MYSQL_CONNECTION_CREATE",
                        actor.getId(),
                        actor.getEmail(),
                        "MYSQL_CONNECTION",
                        saved.id().toString())
                .withStates(null, java.util.Map.of(
                        "name", saved.name(),
                        "host", saved.host(),
                        "port", saved.port(),
                        "databaseName", saved.databaseName()
                )));
        return saved.toDto();
    }

    @Override
    @Transactional
    public void deleteConnection(UUID connectionId, DavsUser actor) {
        MySqlConnectionRow row = requireAccessibleRow(connectionId, actor);
        connectionDao.deleteById(row.id());
        auditService.log(AuditEvent.of(
                "MYSQL_CONNECTION_DELETE",
                actor.getId(),
                actor.getEmail(),
                "MYSQL_CONNECTION",
                row.id().toString()));
    }

    @Override
    @Transactional
    public MySqlConnectionTestResponse testConnection(TestMySqlConnectionRequest request, DavsUser actor) {
        if (request == null) {
            throw new DavsException(ErrorCode.ERR_DAT_01);
        }

        if (request.connectionId() != null) {
            MySqlConnectionRow row = requireAccessibleRow(request.connectionId(), actor);
            String plainPassword = secretCryptoService.decrypt(row.encryptedPassword());
            try {
                MySqlConnectionTestResponse response = probeAndInspect(
                        row.host(),
                        row.port(),
                        row.databaseName(),
                        row.username(),
                        plainPassword != null ? plainPassword : ""
                );
                connectionDao.updateTestStatus(row.id(), "ACTIVE", Instant.now());
                return response;
            } catch (DavsException ex) {
                connectionDao.updateTestStatus(row.id(), "ERROR", Instant.now());
                throw ex;
            }
        }

        String host = validateSafeHost(request.host());
        int port = resolvePort(request.port());
        String databaseName = validateSafeDatabaseName(request.databaseName());
        String username = normalizeRequiredText(request.username());
        String password = request.password() != null ? request.password() : "";
        return probeAndInspect(host, port, databaseName, username, password);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SqlTableSchemaDto> inspectSchemas(UUID connectionId, DavsUser actor) {
        MySqlConnectionRow row = requireAccessibleRow(connectionId, actor);
        String plainPassword = secretCryptoService.decrypt(row.encryptedPassword());
        MySqlConnectionTestResponse response = probeAndInspect(
                row.host(),
                row.port(),
                row.databaseName(),
                row.username(),
                plainPassword != null ? plainPassword : ""
        );
        return response.schemas();
    }

    @Override
    @Transactional(readOnly = true)
    public Connection openSavedConnection(UUID connectionId, DavsUser actor) throws SQLException {
        MySqlConnectionRow row = requireAccessibleRow(connectionId, actor);
        String plainPassword = secretCryptoService.decrypt(row.encryptedPassword());
        return openJdbcConnection(
                row.host(),
                row.port(),
                row.databaseName(),
                row.username(),
                plainPassword != null ? plainPassword : ""
        );
    }

    private MySqlConnectionTestResponse probeAndInspect(
            String host,
            int port,
            String databaseName,
            String username,
            String password
    ) {
        if (realTcpCheck) {
            try {
                tcpProbe.check(host, port, SOCKET_TIMEOUT_MS);
            } catch (IOException ex) {
                LOG.warn("MySQL TCP check failed for {}:{}: {}", host, port, ex.getMessage());
                throw new DavsException(ErrorCode.ERR_DAT_01);
            }
        }

        try (Connection conn = openJdbcConnection(host, port, databaseName, username, password)) {
            DatabaseMetaData meta = conn.getMetaData();
            String version = meta != null && meta.getDatabaseProductVersion() != null
                    ? meta.getDatabaseProductVersion()
                    : "MySQL";

            List<SqlTableSchemaDto> schemas = readSchemas(conn, meta, databaseName);
            List<String> tableNames = schemas.stream().map(SqlTableSchemaDto::tableName).toList();
            return new MySqlConnectionTestResponse(
                    true,
                    version,
                    "Kết nối MySQL thành công.",
                    tableNames,
                    schemas
            );
        } catch (SQLException ex) {
            throw translateSqlException(host, port, databaseName, ex);
        }
    }

    private Connection openJdbcConnection(
            String host,
            int port,
            String databaseName,
            String username,
            String password
    ) throws SQLException {
        String safeHost = validateSafeHost(host);
        String safeDb = validateSafeDatabaseName(databaseName);
        String jdbcUrl = "jdbc:mysql://" + safeHost + ":" + port + "/" + safeDb;

        Properties props = new Properties();
        props.setProperty("user", username);
        props.setProperty("password", password);
        props.setProperty("connectTimeout", String.valueOf(SOCKET_TIMEOUT_MS));
        props.setProperty("socketTimeout", String.valueOf(SOCKET_TIMEOUT_MS));
        props.setProperty("allowLoadLocalInfile", "false");
        props.setProperty("autoDeserialize", "false");
        props.setProperty("useInformationSchema", "true");
        props.setProperty("characterEncoding", "UTF-8");
        return connectionOpener.open(jdbcUrl, props);
    }

    private List<SqlTableSchemaDto> readSchemas(
            Connection conn,
            DatabaseMetaData meta,
            String databaseName
    ) throws SQLException {
        if (meta == null) {
            return List.of();
        }
        String catalog = conn.getCatalog();
        if (catalog == null || catalog.isBlank()) {
            catalog = databaseName;
        }

        List<String> tableNames = new ArrayList<>();
        try (ResultSet tablesRs = meta.getTables(catalog, null, "%", new String[]{"TABLE", "VIEW"})) {
            while (tablesRs.next() && tableNames.size() < MAX_DISCOVERED_TABLES) {
                String tableName = tablesRs.getString("TABLE_NAME");
                if (tableName != null && !tableName.isBlank()) {
                    tableNames.add(tableName);
                }
            }
        }

        List<SqlTableSchemaDto> result = new ArrayList<>();
        for (String tableName : tableNames) {
            List<SqlColumnSchemaDto> columns = new ArrayList<>();
            try (ResultSet colsRs = meta.getColumns(catalog, null, tableName, "%")) {
                while (colsRs.next()) {
                    String colName = colsRs.getString("COLUMN_NAME");
                    String typeName = colsRs.getString("TYPE_NAME");
                    int nullableFlag = colsRs.getInt("NULLABLE");
                    boolean nullable = nullableFlag != DatabaseMetaData.columnNoNulls;
                    if (colName != null) {
                        columns.add(new SqlColumnSchemaDto(
                                colName,
                                typeName != null ? typeName : "VARCHAR",
                                nullable
                        ));
                    }
                }
            }
            long rowCount = readApproximateRowCount(conn, catalog, tableName);
            result.add(new SqlTableSchemaDto(tableName, rowCount, columns));
        }
        return result;
    }

    private long readApproximateRowCount(Connection conn, String catalog, String tableName) {
        String sql = "SELECT TABLE_ROWS FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, catalog);
            ps.setString(2, tableName);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Math.max(0L, rs.getLong(1));
                }
            }
        } catch (SQLException ex) {
            LOG.debug("Skipping information_schema row count for {}.{}: {}", catalog, tableName, ex.getMessage());
        }
        return 0L;
    }

    private DavsException translateSqlException(String host, int port, String db, SQLException ex) {
        String sqlState = ex.getSQLState() != null ? ex.getSQLState() : "";
        int errorCode = ex.getErrorCode();
        if (sqlState.startsWith("28") || errorCode == 1045 || errorCode == 1044) {
            return new DavsException(ErrorCode.ERR_DAT_03);
        }
        LOG.warn("MySQL connection check failed for {}:{}/{} (state={}, code={}): {}",
                host, port, db, sqlState, errorCode, ex.getMessage());
        return new DavsException(ErrorCode.ERR_DAT_01);
    }

    private MySqlConnectionRow requireAccessibleRow(UUID connectionId, DavsUser actor) {
        if (connectionId == null) {
            throw new DavsException(ErrorCode.ERR_DAT_01);
        }
        MySqlConnectionRow row = connectionDao.findById(connectionId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_DAT_01));
        if (!isAdmin(actor) && !row.createdBy().equals(actor.getId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        return row;
    }

    private static boolean isAdmin(DavsUser actor) {
        return actor != null && actor.getSiteRole() == SiteRole.SITE_ADMIN;
    }

    private static int resolvePort(Integer requestedPort) {
        if (requestedPort == null) {
            return DEFAULT_MYSQL_PORT;
        }
        if (requestedPort < 1 || requestedPort > 65535) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        return requestedPort;
    }

    private static String normalizeRequiredText(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        return raw.trim();
    }

    private static String validateSafeHost(String rawHost) {
        String trimmed = normalizeRequiredText(rawHost);
        if (!SAFE_HOST_PATTERN.matcher(trimmed).matches()) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        String lower = trimmed.toLowerCase(java.util.Locale.ROOT);
        if (lower.equals("0.0.0.0")
                || lower.equals("::")
                || lower.equals("[::]")
                || lower.startsWith("169.254.")
                || lower.startsWith("fe80:")
                || lower.equals("metadata.google.internal")
                || lower.equals("metadata.internal")) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_08,
                    "Không cho phép kết nối tới địa chỉ metadata hoặc địa chỉ không hợp lệ.",
                    List.of()
            );
        }
        return trimmed;
    }

    private static String validateSafeDatabaseName(String rawDb) {
        String trimmed = normalizeRequiredText(rawDb);
        if (!SAFE_DB_PATTERN.matcher(trimmed).matches()) {
            throw new DavsException(ErrorCode.ERR_PRJ_02);
        }
        return trimmed;
    }

    private static void probeTcpSocket(String host, int port, int timeoutMs) throws IOException {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), timeoutMs);
        }
    }
}
