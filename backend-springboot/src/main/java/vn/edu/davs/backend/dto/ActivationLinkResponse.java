package vn.edu.davs.backend.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Fallback activation link generated for a newly provisioned or uninvited user.
 */
public record ActivationLinkResponse(
        UUID userId,
        String email,
        String status,
        String activationLink,
        Instant expiresAt
) {
}
