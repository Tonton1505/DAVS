package vn.edu.davs.backend.rest;

import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import vn.edu.davs.backend.dto.LineageGraphDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoint for Data Lineage graph resolution ({@code /api/v1/lineage/{resourceType}/{resourceId}}).
 */
public interface LineageRest {

    @GetMapping("/lineage/{resourceType}/{resourceId}")
    ResponseEntity<LineageGraphDto> getLineage(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable String resourceType,
            @PathVariable UUID resourceId
    );
}
