package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IStoryDao;
import vn.edu.davs.backend.dao.IStoryDao.StoryRow;
import vn.edu.davs.backend.dto.SaveStoryRequest;
import vn.edu.davs.backend.dto.StoryDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.StoryService;

/**
 * Service implementation for Tableau Story Mode ({@code dashboard_stories}, V32).
 */
@RequiredArgsConstructor
@Service
public class StoryServiceImpl implements StoryService {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final IStoryDao storyDao;

    @Override
    @Transactional(readOnly = true)
    public List<StoryDto> listStories(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        return storyDao.listAll().stream()
                .filter(row -> isAdmin || actor.getId().equals(row.ownerId()))
                .map(StoryServiceImpl::toDto)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public StoryDto getStory(UUID id, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        StoryRow row = storyDao.findById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(row.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        return toDto(row);
    }

    @Override
    @Transactional
    public StoryDto createStory(SaveStoryRequest request, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        List<Map<String, Object>> slides = request.slides() != null ? request.slides() : List.of();
        StoryRow saved = storyDao.insert(
                request.name().trim(),
                request.description() != null ? request.description().trim() : null,
                writeJson(slides),
                actor.getId()
        );
        return toDto(saved);
    }

    @Override
    @Transactional
    public StoryDto updateStory(UUID id, SaveStoryRequest request, DavsUser actor) {
        StoryRow existing = requireWritableStory(id, actor);
        List<Map<String, Object>> slides = request.slides() != null ? request.slides() : List.of();
        StoryRow updated = storyDao.update(
                existing.id(),
                request.name().trim(),
                request.description() != null ? request.description().trim() : null,
                writeJson(slides)
        ).orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        return toDto(updated);
    }

    @Override
    @Transactional
    public void deleteStory(UUID id, DavsUser actor) {
        StoryRow existing = requireWritableStory(id, actor);
        storyDao.deleteById(existing.id());
    }

    private StoryRow requireWritableStory(UUID id, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        StoryRow existing = storyDao.findById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(existing.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        return existing;
    }

    private static StoryDto toDto(StoryRow row) {
        return new StoryDto(
                row.id(),
                row.name(),
                row.description(),
                readSlides(row.slidesJson()),
                row.ownerId(),
                row.ownerName(),
                row.createdAt(),
                row.updatedAt()
        );
    }

    private static String writeJson(List<Map<String, Object>> slides) {
        try {
            return JSON.writeValueAsString(slides);
        } catch (Exception ex) {
            return "[]";
        }
    }

    private static List<Map<String, Object>> readSlides(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(json, new TypeReference<List<Map<String, Object>>>() {
            });
        } catch (Exception ex) {
            return List.of();
        }
    }
}
