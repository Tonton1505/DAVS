package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.SaveStoryRequest;
import vn.edu.davs.backend.dto.StoryDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for Tableau Story Mode CRUD ({@code /api/v1/stories/**}, Stage 4).
 */
public interface StoryService {

    List<StoryDto> listStories(DavsUser actor);

    StoryDto getStory(UUID id, DavsUser actor);

    StoryDto createStory(SaveStoryRequest request, DavsUser actor);

    StoryDto updateStory(UUID id, SaveStoryRequest request, DavsUser actor);

    void deleteStory(UUID id, DavsUser actor);
}
