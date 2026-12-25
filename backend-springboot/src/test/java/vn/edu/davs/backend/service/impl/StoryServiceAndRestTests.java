package vn.edu.davs.backend.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IStoryDao;
import vn.edu.davs.backend.dao.IStoryDao.StoryRow;
import vn.edu.davs.backend.dto.SaveStoryRequest;
import vn.edu.davs.backend.dto.StoryDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.impl.StoryRestImpl;
import vn.edu.davs.backend.service.PermissionService;

class StoryServiceAndRestTests {

    private IStoryDao storyDao;
    private StoryServiceImpl service;
    private DavsUser creator;
    private DavsUser otherCreator;

    @BeforeEach
    void setUp() {
        storyDao = mock(IStoryDao.class);
        service = new StoryServiceImpl(storyDao);
        creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);
        otherCreator = DavsUser.of(UUID.randomUUID(), "other@davs.local", "Other", SiteRole.CREATOR);
    }

    @Test
    void createListUpdateAndDeleteStoryWorksForOwner() {
        UUID storyId = UUID.randomUUID();
        StoryRow row = new StoryRow(
                storyId,
                "Bao cao dieu hanh Q4",
                "Mo ta",
                "[{\"id\":\"s1\",\"title\":\"Tong quan\"}]",
                creator.getId(),
                "Creator",
                Instant.now(),
                Instant.now()
        );
        when(storyDao.insert(eq("Bao cao dieu hanh Q4"), eq("Mo ta"), anyString(), eq(creator.getId())))
                .thenReturn(row);
        when(storyDao.listAll()).thenReturn(List.of(row));
        when(storyDao.findById(storyId)).thenReturn(Optional.of(row));
        when(storyDao.update(eq(storyId), eq("Bao cao Q4 Cap nhat"), eq("Mo ta moi"), anyString()))
                .thenReturn(Optional.of(new StoryRow(
                        storyId,
                        "Bao cao Q4 Cap nhat",
                        "Mo ta moi",
                        "[{\"id\":\"s1\",\"title\":\"Tong quan\"},{\"id\":\"s2\",\"title\":\"AI\"}]",
                        creator.getId(),
                        "Creator",
                        row.createdAt(),
                        Instant.now()
                )));

        StoryDto created = service.createStory(
                new SaveStoryRequest("Bao cao dieu hanh Q4", "Mo ta", List.of(Map.of("id", "s1", "title", "Tong quan"))),
                creator
        );
        assertThat(created.id()).isEqualTo(storyId);
        assertThat(created.slides()).hasSize(1);

        assertThat(service.listStories(creator)).hasSize(1);

        StoryDto updated = service.updateStory(
                storyId,
                new SaveStoryRequest(
                        "Bao cao Q4 Cap nhat",
                        "Mo ta moi",
                        List.of(Map.of("id", "s1", "title", "Tong quan"), Map.of("id", "s2", "title", "AI"))
                ),
                creator
        );
        assertThat(updated.name()).isEqualTo("Bao cao Q4 Cap nhat");
        assertThat(updated.slides()).hasSize(2);

        service.deleteStory(storyId, creator);
        verify(storyDao).deleteById(storyId);
    }

    @Test
    void updateAndDeleteBlockedForNonOwnerCreatorAndViewerRestBlocked() {
        UUID storyId = UUID.randomUUID();
        when(storyDao.findById(storyId)).thenReturn(Optional.of(new StoryRow(
                storyId, "Private Story", null, "[]", creator.getId(), "Creator", Instant.now(), Instant.now()
        )));

        assertThatThrownBy(() -> service.deleteStory(storyId, otherCreator))
                .isInstanceOf(DavsException.class);
        assertThatThrownBy(() -> service.getStory(storyId, otherCreator))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);
        assertThat(service.listStories(otherCreator)).isEmpty();

        PermissionService perm = mock(PermissionService.class);
        DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);
        org.mockito.Mockito.doThrow(new DavsException(ErrorCode.ERR_PRJ_03))
                .when(perm).requireRole(viewer, SiteRole.CREATOR);
        StoryRestImpl rest = new StoryRestImpl(service, perm);

        assertThatThrownBy(() -> rest.createStory(viewer, new SaveStoryRequest("Test", null, List.of())))
                .isInstanceOf(DavsException.class);
    }
}
