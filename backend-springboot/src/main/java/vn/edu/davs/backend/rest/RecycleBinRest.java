package vn.edu.davs.backend.rest;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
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
}
