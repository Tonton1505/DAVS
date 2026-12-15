package vn.edu.davs.backend.rest;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import vn.edu.davs.backend.dto.CreateMySqlConnectionRequest;
import vn.edu.davs.backend.dto.MySqlConnectionDto;
import vn.edu.davs.backend.dto.MySqlConnectionTestResponse;
import vn.edu.davs.backend.dto.TestMySqlConnectionRequest;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for Stage 4 MySQL external connections ({@code /api/v1/mysql-connections}).
 */
public interface MySqlConnectionRest {

    @GetMapping("/mysql-connections")
    ResponseEntity<List<MySqlConnectionDto>> listConnections(@AuthenticationPrincipal DavsUser actor);

    @PostMapping("/mysql-connections")
    ResponseEntity<MySqlConnectionDto> createConnection(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateMySqlConnectionRequest request
    );

    @DeleteMapping("/mysql-connections/{id}")
    ResponseEntity<Void> deleteConnection(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/mysql-connections/test")
    ResponseEntity<MySqlConnectionTestResponse> testConnection(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody TestMySqlConnectionRequest request
    );
}
