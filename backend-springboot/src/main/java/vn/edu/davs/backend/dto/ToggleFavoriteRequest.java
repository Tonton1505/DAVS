package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * Request body for toggling a favorite mark on a portal resource (Contract B).
 */
public record ToggleFavoriteRequest(
        @NotBlank(message = "Loại tài nguyên không được để trống.")
        String resourceType,
        @NotNull(message = "ID tài nguyên không được để trống.")
        UUID resourceId
) {
}
