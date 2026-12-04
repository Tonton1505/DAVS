package vn.edu.davs.backend.dto;

import java.util.UUID;

/**
 * Response payload for {@code POST /api/v1/users/{id}/temp-password}.
 * Returned once to the administrator when issuing an offline/SMTP-fallback temporary password.
 */
public record TempPasswordResponse(
        UUID userId,
        String email,
        String status,
        String temporaryPassword,
        boolean mustChangePassword
) {
}
