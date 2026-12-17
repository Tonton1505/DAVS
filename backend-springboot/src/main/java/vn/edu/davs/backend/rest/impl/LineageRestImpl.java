package vn.edu.davs.backend.rest.impl;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.LineageGraphDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.LineageRest;
import vn.edu.davs.backend.service.LineageService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * REST controller implementing Data Lineage endpoint ({@code /api/v1/lineage/{resourceType}/{resourceId}}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class LineageRestImpl implements LineageRest {

    private final LineageService lineageService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<LineageGraphDto> getLineage(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable String resourceType,
            @PathVariable UUID resourceId
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(lineageService.getLineage(resourceType, resourceId, actor));
    }
}
