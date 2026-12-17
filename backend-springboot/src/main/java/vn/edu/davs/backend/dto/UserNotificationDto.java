package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * In-app notification item returned by {@code GET /api/v1/notifications} (Stage 4).
 */
public record UserNotificationDto(
        UUID id,
        String type,
        String title,
        String message,
        String detail,
        String link,
        String targetUrl,
        boolean read,
        boolean isRead,
        boolean unread,
        Instant createdAt
) {
}
