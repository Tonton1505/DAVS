package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.enu.SiteRole;

/**
 * Response payload for {@code POST /api/v1/users/{id}/resend-invite}.
 * Includes a one-time fallback activation link when SMTP delivery fails or is unconfigured.
 */
public record UserInviteResponse(
        UUID id,
        String email,
        String fullName,
        SiteRole siteRole,
        String authMethod,
        String status,
        List<String> groups,
        Instant lastLoginAt,
        int ownedResourcesCount,
        Instant createdAt,
        boolean emailSent,
        String activationUrl,
        Instant activationExpiresAt
) {
    public UserInviteResponse {
        groups = groups == null ? List.of() : List.copyOf(groups);
    }

    public static UserInviteResponse from(
            UserManagementDto user,
            boolean emailSent,
            String activationUrl,
            Instant activationExpiresAt
    ) {
        return new UserInviteResponse(
                user.id(),
                user.email(),
                user.fullName(),
                user.siteRole(),
                user.authMethod(),
                user.status(),
                user.groups(),
                user.lastLoginAt(),
                user.ownedResourcesCount(),
                user.createdAt(),
                emailSent,
                activationUrl,
                activationExpiresAt
        );
    }
}
