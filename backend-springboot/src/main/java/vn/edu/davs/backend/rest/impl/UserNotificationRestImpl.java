package vn.edu.davs.backend.rest.impl;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.UnreadCountResponse;
import vn.edu.davs.backend.dto.UserNotificationDto;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.UserNotificationRest;
import vn.edu.davs.backend.service.UserNotificationService;

/**
 * REST controller implementing in-app Notification Center endpoints ({@code /api/v1/notifications/**}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class UserNotificationRestImpl implements UserNotificationRest {

    private final UserNotificationService userNotificationService;

    @Override
    public ResponseEntity<List<UserNotificationDto>> listNotifications(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "limit", defaultValue = "30") int limit
    ) {
        return ResponseEntity.ok(userNotificationService.listNotifications(actor, limit));
    }

    @Override
    public ResponseEntity<UnreadCountResponse> getUnreadCount(@AuthenticationPrincipal DavsUser actor) {
        long count = userNotificationService.getUnreadCount(actor);
        return ResponseEntity.ok(new UnreadCountResponse(count, count));
    }

    @Override
    public ResponseEntity<Void> markAsReadPatch(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        userNotificationService.markAsRead(id, actor);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> markAsReadPost(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        userNotificationService.markAsRead(id, actor);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Map<String, Object>> markAllAsRead(@AuthenticationPrincipal DavsUser actor) {
        int updated = userNotificationService.markAllAsRead(actor);
        return ResponseEntity.ok(Map.of("updated", updated));
    }
}
