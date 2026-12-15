package vn.edu.davs.backend.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for {@code POST /api/v1/mysql-connections} (Stage 4).
 */
public record CreateMySqlConnectionRequest(
        @NotBlank(message = "Tên kết nối MySQL không được để trống")
        @Size(max = 128, message = "Tên kết nối không vượt quá 128 ký tự")
        String name,
        @NotBlank(message = "Máy chủ (host) không được để trống")
        @Size(max = 255, message = "Host không vượt quá 255 ký tự")
        String host,
        @Min(value = 1, message = "Cổng (port) phải từ 1 đến 65535")
        @Max(value = 65535, message = "Cổng (port) phải từ 1 đến 65535")
        Integer port,
        @NotBlank(message = "Tên cơ sở dữ liệu (databaseName) không được để trống")
        @Size(max = 128, message = "Tên cơ sở dữ liệu không vượt quá 128 ký tự")
        String databaseName,
        @NotBlank(message = "Tên đăng nhập (username) không được để trống")
        @Size(max = 128, message = "Tên đăng nhập không vượt quá 128 ký tự")
        String username,
        String password,
        Boolean testBeforeSave
) {
}
