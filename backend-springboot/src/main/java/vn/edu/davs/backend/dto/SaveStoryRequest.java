package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;

/**
 * Request payload for creating or updating a Tableau Story ({@code POST/PUT /api/v1/stories}).
 */
public record SaveStoryRequest(
        @NotBlank(message = "Tên Story không được để trống")
        @Size(max = 255, message = "Tên Story tối đa 255 ký tự")
        String name,

        String description,

        List<Map<String, Object>> slides
) {
}
