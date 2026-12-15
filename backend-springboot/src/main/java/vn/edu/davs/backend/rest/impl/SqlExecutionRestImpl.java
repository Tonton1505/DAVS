package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.SqlExecuteRequest;
import vn.edu.davs.backend.dto.SqlExecuteResponse;
import vn.edu.davs.backend.dto.SqlQueryHistoryDto;
import vn.edu.davs.backend.dto.SqlSaveAsDatasetRequest;
import vn.edu.davs.backend.dto.SqlTableSchemaDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.SqlExecutionRest;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.SqlExecutionService;

/**
 * REST controller implementing SQL schema inspection, safe query execution,
 * dataset persistence, and execution history for MySQL and Workbook datasets (Stage 4).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class SqlExecutionRestImpl implements SqlExecutionRest {

    private final SqlExecutionService sqlExecutionService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<SqlTableSchemaDto>> getSchema(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam("sourceType") String sourceType,
            @RequestParam("sourceId") UUID sourceId
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(sqlExecutionService.getSchema(sourceType, sourceId, actor));
    }

    @Override
    public ResponseEntity<SqlExecuteResponse> executeSql(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SqlExecuteRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(sqlExecutionService.executeSql(request, actor));
    }

    @Override
    public ResponseEntity<WorkbookDto> saveAsDataset(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SqlSaveAsDatasetRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        WorkbookDto created = sqlExecutionService.saveAsDataset(request, actor);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @Override
    public ResponseEntity<List<SqlQueryHistoryDto>> listHistory(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "limit", defaultValue = "20") int limit
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(sqlExecutionService.listHistory(actor, limit));
    }
}
