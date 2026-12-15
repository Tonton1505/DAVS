package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.CreateMySqlConnectionRequest;
import vn.edu.davs.backend.dto.MySqlConnectionDto;
import vn.edu.davs.backend.dto.MySqlConnectionTestResponse;
import vn.edu.davs.backend.dto.TestMySqlConnectionRequest;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.MySqlConnectionRest;
import vn.edu.davs.backend.service.MySqlConnectionService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * REST controller for managing and testing MySQL connections (Stage 4).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class MySqlConnectionRestImpl implements MySqlConnectionRest {

    private final MySqlConnectionService mysqlConnectionService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<MySqlConnectionDto>> listConnections(@AuthenticationPrincipal DavsUser actor) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(mysqlConnectionService.listConnections(actor));
    }

    @Override
    public ResponseEntity<MySqlConnectionDto> createConnection(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateMySqlConnectionRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        MySqlConnectionDto created = mysqlConnectionService.createConnection(request, actor);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @Override
    public ResponseEntity<Void> deleteConnection(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        mysqlConnectionService.deleteConnection(id, actor);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<MySqlConnectionTestResponse> testConnection(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody TestMySqlConnectionRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(mysqlConnectionService.testConnection(request, actor));
    }
}
