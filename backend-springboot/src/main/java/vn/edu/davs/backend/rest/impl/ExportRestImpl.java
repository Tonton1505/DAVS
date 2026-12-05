package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import vn.edu.davs.backend.dto.ExportLimitsDto;
import vn.edu.davs.backend.dto.ExportRequest;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.ExportService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestMapping;
import vn.edu.davs.backend.rest.ExportRest;

@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1/exports")
public class ExportRestImpl implements ExportRest {


    private final ExportService exportService;

    @Override
    public ResponseEntity<ExportLimitsDto> getLimits() {
        return ResponseEntity.ok(exportService.getLimits());
    }

    @Override
    public ResponseEntity<byte[]> exportData(
            @Valid @RequestBody ExportRequest request,
            @AuthenticationPrincipal DavsUser actor
    ) {
        ExportService.ExportResult res = exportService.export(request, actor);
        boolean ascii = isAscii(res.filename());
        ContentDisposition disposition = ascii
                ? ContentDisposition.attachment().filename(res.filename()).build()
                : ContentDisposition.attachment().filename(res.filename(), StandardCharsets.UTF_8).build();
        return ResponseEntity.ok()
                .contentType(res.mediaType())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(res.data());
    }

    private boolean isAscii(String value) {
        if (value == null) {
            return true;
        }
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch < 0x20 || ch > 0x7E) {
                return false;
            }
        }
        return true;
    }
}
