package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for {@code POST /api/v1/auth/activate-invite} to redeem an invitation token and set a password.
 */
public record ActivateInviteRequest(
        @NotBlank(message = "Mã kích hoạt không được để trống")
        String token,

        @NotBlank(message = "Mật khẩu không được để trống")
        @Size(min = 8, max = 64, message = "Mật khẩu phải từ 8 đến 64 ký tự")
        String password,

        boolean acceptTerms
) {
}
