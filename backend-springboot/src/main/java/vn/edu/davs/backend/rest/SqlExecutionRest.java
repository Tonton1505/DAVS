package vn.edu.davs.backend.rest;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for the Stage 4 SQL Query Workspace ({@code /api/v1/sql/**}).
 */
public interface SqlExecutionRest {

    @GetMapping("/sql/schema")
    ResponseEntity<List<SqlTableSchemaDto>> getSchema(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam("sourceType") String sourceType,
            @RequestParam("sourceId") UUID sourceId
    );

    @PostMapping("/sql/execute")
    ResponseEntity<SqlExecuteResponse> executeSql(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SqlExecuteRequest request
    );

    @PostMapping("/sql/save-as-dataset")
    ResponseEntity<WorkbookDto> saveAsDataset(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SqlSaveAsDatasetRequest request
    );

    @GetMapping("/sql/history")
    ResponseEntity<List<SqlQueryHistoryDto>> listHistory(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "limit", defaultValue = "20") int limit
    );
}
