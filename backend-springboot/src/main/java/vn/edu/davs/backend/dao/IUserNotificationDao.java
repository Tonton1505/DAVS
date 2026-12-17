package vn.edu.davs.backend.dao;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Persistence contract for in-app notifications ({@code user_notifications}, V32).
 */
public interface IUserNotificationDao {

    record UserNotificationRow(
            UUID id,
            UUID userId,
            String type,
            String title,
            String message,
            String linkUrl,
            boolean isRead,
            Instant createdAt
    ) {
    }

    List<UserNotificationRow> listByUser(UUID userId, int limit);

    long countUnreadByUser(UUID userId);

    UserNotificationRow insert(UUID userId, String type, String title, String message, String linkUrl);

    int markAsRead(UUID id, UUID userId);

    int markAllAsRead(UUID userId);
}
