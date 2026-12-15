package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Service executing validated SQL queries against MySQL connections or sandboxed
 * Workbook datasets and inspecting schemas/history (Stage 4 SQL Query Workspace).
 */
public interface SqlExecutionService {

    List<SqlTableSchemaDto> getSchema(String sourceType, UUID sourceId, DavsUser actor);

    SqlExecuteResponse executeSql(SqlExecuteRequest request, DavsUser actor);

    WorkbookDto saveAsDataset(SqlSaveAsDatasetRequest request, DavsUser actor);

    List<SqlQueryHistoryDto> listHistory(DavsUser actor, int limit);
}
