package vn.edu.davs.backend.rest.impl;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.RecycleBinRest;
import vn.edu.davs.backend.service.RecycleBinService;

@RequiredArgsConstructor
@RestController
public class RecycleBinRestImpl implements RecycleBinRest {

    private final RecycleBinService recycleBinService;

    @Override
    public ResponseEntity<List<RecycleBinItemDto>> listRecycleBin(@AuthenticationPrincipal DavsUser actor) {
        return ResponseEntity.ok(recycleBinService.listRecycleBin(actor));
    }
}
