package vn.edu.davs.backend.rest;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
import vn.edu.davs.backend.dto.ToggleFavoriteRequest;
import vn.edu.davs.backend.dto.ToggleFavoriteResponse;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Portal endpoints for personal favorites and recent views (Contract B).
 */
@Tag(name = "Portal", description = "Personal favorites and recent view history")
public interface PortalRest {

    @Operation(summary = "Toggle favorite mark on a project, workbook or dashboard")
    @PostMapping("/api/v1/favorites/toggle")
    ResponseEntity<ToggleFavoriteResponse> toggleFavorite(
            @Valid @RequestBody ToggleFavoriteRequest request,
            @AuthenticationPrincipal DavsUser actor
    );

    @Operation(summary = "List personal favorite resources for the current user")
    @GetMapping("/api/v1/favorites")
    ResponseEntity<List<PortalResourceItemDto>> listFavorites(
            @AuthenticationPrincipal DavsUser actor
    );

    @Operation(summary = "List recently viewed resources for the current user")
    @GetMapping("/api/v1/recents")
    ResponseEntity<List<PortalResourceItemDto>> listRecents(
            @RequestParam(name = "limit", required = false) Integer limit,
            @AuthenticationPrincipal DavsUser actor
    );

    @Operation(summary = "List active resources shared with the current user")
    @GetMapping("/api/v1/shared-with-me")
    ResponseEntity<List<SharedWithMeItemDto>> listSharedWithMe(
            @AuthenticationPrincipal DavsUser actor
    );
}
