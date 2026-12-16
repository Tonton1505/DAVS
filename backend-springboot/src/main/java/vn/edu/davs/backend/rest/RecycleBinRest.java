package vn.edu.davs.backend.rest;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Recycle Bin endpoint returning soft-deleted projects and workbooks (Contract B).
 */
@Tag(name = "Recycle Bin", description = "Soft-deleted projects and workbooks within retention window")
public interface RecycleBinRest {

    @Operation(summary = "List soft-deleted projects and workbooks visible to the actor")
    @GetMapping("/api/v1/recycle-bin")
    ResponseEntity<List<RecycleBinItemDto>> listRecycleBin(@AuthenticationPrincipal DavsUser actor);

    @Operation(summary = "Permanently delete a soft-deleted project or workbook from the Recycle Bin")
    @DeleteMapping("/api/v1/recycle-bin/{resourceType}/{id}")
    ResponseEntity<Void> permanentDelete(
            @PathVariable String resourceType,
            @PathVariable UUID id,
            @AuthenticationPrincipal DavsUser actor
    );
}
