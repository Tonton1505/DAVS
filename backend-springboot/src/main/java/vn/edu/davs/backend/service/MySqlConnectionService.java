package vn.edu.davs.backend.service;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.CreateMySqlConnectionRequest;
import vn.edu.davs.backend.dto.MySqlConnectionDto;
import vn.edu.davs.backend.dto.MySqlConnectionTestResponse;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.TestMySqlConnectionRequest;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Service managing MySQL connections, live JDBC verification, and schema discovery (Stage 4).
 */
public interface MySqlConnectionService {

    List<MySqlConnectionDto> listConnections(DavsUser actor);

    MySqlConnectionDto createConnection(CreateMySqlConnectionRequest request, DavsUser actor);

    void deleteConnection(UUID connectionId, DavsUser actor);

    MySqlConnectionTestResponse testConnection(TestMySqlConnectionRequest request, DavsUser actor);

    List<SqlTableSchemaDto> inspectSchemas(UUID connectionId, DavsUser actor);

    Connection openSavedConnection(UUID connectionId, DavsUser actor) throws SQLException;
}
