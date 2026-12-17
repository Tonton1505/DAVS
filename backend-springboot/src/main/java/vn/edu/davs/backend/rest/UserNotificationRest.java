package vn.edu.davs.backend.rest;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import vn.edu.davs.backend.dto.UnreadCountResponse;
import vn.edu.davs.backend.dto.UserNotificationDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for the in-app Notification Center ({@code /api/v1/notifications/**}, Stage 4).
 */
public interface UserNotificationRest {

    @GetMapping("/notifications")
    ResponseEntity<List<UserNotificationDto>> listNotifications(
            @AuthenticationPrincipal DavsUser actor,
            @RequestParam(value = "limit", defaultValue = "30") int limit
    );

    @GetMapping("/notifications/unread-count")
    ResponseEntity<UnreadCountResponse> getUnreadCount(@AuthenticationPrincipal DavsUser actor);

    @PatchMapping("/notifications/{id}/read")
    ResponseEntity<Void> markAsReadPatch(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/notifications/{id}/read")
    ResponseEntity<Void> markAsReadPost(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/notifications/read-all")
    ResponseEntity<Map<String, Object>> markAllAsRead(@AuthenticationPrincipal DavsUser actor);
}
