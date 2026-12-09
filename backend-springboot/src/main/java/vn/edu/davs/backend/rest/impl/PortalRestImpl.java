package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.PortalResourceItemDto;
import vn.edu.davs.backend.dto.SharedWithMeItemDto;
import vn.edu.davs.backend.dto.ToggleFavoriteRequest;
import vn.edu.davs.backend.dto.ToggleFavoriteResponse;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.PortalRest;
import vn.edu.davs.backend.service.PortalService;

@RequiredArgsConstructor
@RestController
public class PortalRestImpl implements PortalRest {

    private final PortalService portalService;

    @Override
    public ResponseEntity<ToggleFavoriteResponse> toggleFavorite(
            @Valid @RequestBody ToggleFavoriteRequest request,
            @AuthenticationPrincipal DavsUser actor
    ) {
        return ResponseEntity.ok(portalService.toggleFavorite(request, actor));
    }

    @Override
    public ResponseEntity<List<PortalResourceItemDto>> listFavorites(
            @AuthenticationPrincipal DavsUser actor
    ) {
        return ResponseEntity.ok(portalService.listFavorites(actor));
    }

    @Override
    public ResponseEntity<List<PortalResourceItemDto>> listRecents(
            @RequestParam(name = "limit", required = false) Integer limit,
            @AuthenticationPrincipal DavsUser actor
    ) {
        return ResponseEntity.ok(portalService.listRecents(actor, limit));
    }

    @Override
    public ResponseEntity<List<SharedWithMeItemDto>> listSharedWithMe(
            @AuthenticationPrincipal DavsUser actor
    ) {
        return ResponseEntity.ok(portalService.listSharedWithMe(actor));
    }
}
