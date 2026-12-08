package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.Size;
import java.util.UUID;

/**
 * Request body for {@code PATCH /api/v1/workbooks/{id}} (Contract B).
 * All fields are optional: omitted ({@code null}) fields preserve current values.
 */
public record UpdateWorkbookRequest(
        String name,
        @Size(max = 500, message = "Mô tả tối đa 500 ký tự")
        String description,
        UUID projectId
) {
}
