package vn.edu.davs.backend.dto;

/**
 * Unread in-app notification counter payload ({@code GET /api/v1/notifications/unread-count}).
 */
public record UnreadCountResponse(long unreadCount, long count) {
}
