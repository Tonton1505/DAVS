package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.UserNotificationDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for in-app user notification center ({@code /api/v1/notifications}, Stage 4).
 */
public interface UserNotificationService {

    List<UserNotificationDto> listNotifications(DavsUser actor, int limit);

    long getUnreadCount(DavsUser actor);

    void markAsRead(UUID notificationId, DavsUser actor);

    int markAllAsRead(DavsUser actor);

    /**
     * Best-effort helper invoked by Pipeline, AI Studio, Share, and KPI Alert flows.
     */
    void notifyUser(UUID userId, String type, String title, String message, String linkUrl);
}
