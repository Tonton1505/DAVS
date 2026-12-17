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
import vn.edu.davs.backend.dto.SaveStoryRequest;
import vn.edu.davs.backend.dto.StoryDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.StoryRest;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.StoryService;

/**
 * REST controller implementing Tableau Story Mode endpoints ({@code /api/v1/stories/**}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class StoryRestImpl implements StoryRest {

    private final StoryService storyService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<StoryDto>> listStories(@AuthenticationPrincipal DavsUser actor) {
        return ResponseEntity.ok(storyService.listStories(actor));
    }

    @Override
    public ResponseEntity<StoryDto> getStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        return ResponseEntity.ok(storyService.getStory(id, actor));
    }

    @Override
    public ResponseEntity<StoryDto> createStory(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SaveStoryRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.status(HttpStatus.CREATED).body(storyService.createStory(request, actor));
    }

    @Override
    public ResponseEntity<StoryDto> updateStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @Valid @RequestBody SaveStoryRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(storyService.updateStory(id, request, actor));
    }

    @Override
    public ResponseEntity<Void> deleteStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        storyService.deleteStory(id, actor);
        return ResponseEntity.noContent().build();
    }
}
