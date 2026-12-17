package vn.edu.davs.backend.rest;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import vn.edu.davs.backend.dto.SaveStoryRequest;
import vn.edu.davs.backend.dto.StoryDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for Tableau Story Mode ({@code /api/v1/stories/**}, Stage 4).
 */
public interface StoryRest {

    @GetMapping("/stories")
    ResponseEntity<List<StoryDto>> listStories(@AuthenticationPrincipal DavsUser actor);

    @GetMapping("/stories/{id}")
    ResponseEntity<StoryDto> getStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/stories")
    ResponseEntity<StoryDto> createStory(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody SaveStoryRequest request
    );

    @PutMapping("/stories/{id}")
    ResponseEntity<StoryDto> updateStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @Valid @RequestBody SaveStoryRequest request
    );

    @DeleteMapping("/stories/{id}")
    ResponseEntity<Void> deleteStory(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );
}
