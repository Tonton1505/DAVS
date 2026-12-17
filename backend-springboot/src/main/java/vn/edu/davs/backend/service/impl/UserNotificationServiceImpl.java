package vn.edu.davs.backend.service.impl;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IUserNotificationDao;
import vn.edu.davs.backend.dao.IUserNotificationDao.UserNotificationRow;
import vn.edu.davs.backend.dto.UserNotificationDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.UserNotificationService;

/**
 * Service implementation for in-app notification center ({@code user_notifications}, V32).
 */
@Slf4j
@RequiredArgsConstructor
@Service
public class UserNotificationServiceImpl implements UserNotificationService {

    private final IUserNotificationDao notificationDao;

    @Override
    @Transactional(readOnly = true)
    public List<UserNotificationDto> listNotifications(DavsUser actor, int limit) {
        UUID userId = requireUserId(actor);
        return notificationDao.listByUser(userId, limit).stream()
                .map(UserNotificationServiceImpl::toDto)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public long getUnreadCount(DavsUser actor) {
        return notificationDao.countUnreadByUser(requireUserId(actor));
    }

    @Override
    @Transactional
    public void markAsRead(UUID notificationId, DavsUser actor) {
        UUID userId = requireUserId(actor);
        if (notificationId != null) {
            notificationDao.markAsRead(notificationId, userId);
        }
    }

    @Override
    @Transactional
    public int markAllAsRead(DavsUser actor) {
        return notificationDao.markAllAsRead(requireUserId(actor));
    }

    @Override
    @Transactional
    public void notifyUser(UUID userId, String type, String title, String message, String linkUrl) {
        if (userId == null || title == null || title.isBlank()) {
            return;
        }
        try {
            notificationDao.insert(
                    userId,
                    type != null && !type.isBlank() ? type.trim().toUpperCase() : "SYSTEM",
                    title.trim(),
                    message != null ? message.trim() : "",
                    linkUrl
            );
        } catch (Exception ex) {
            log.debug("Failed to persist in-app notification for user {}: {}", userId, ex.getMessage());
        }
    }

    private static UUID requireUserId(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        return actor.getId();
    }

    private static UserNotificationDto toDto(UserNotificationRow row) {
        boolean read = row.isRead();
        return new UserNotificationDto(
                row.id(),
                row.type(),
                row.title(),
                row.message(),
                row.message(),
                row.linkUrl(),
                row.linkUrl(),
                read,
                read,
                !read,
                row.createdAt()
        );
    }
}
