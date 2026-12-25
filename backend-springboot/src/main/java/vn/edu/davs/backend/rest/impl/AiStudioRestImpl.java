package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.AiAlgorithmMetaDto;
import vn.edu.davs.backend.dto.AiTrainingJobDto;
import vn.edu.davs.backend.dto.CreateAiJobRequest;
import vn.edu.davs.backend.dto.ExportAiWorkbookResponse;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.AiStudioRest;
import vn.edu.davs.backend.service.AiStudioService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * REST controller implementing Low-code AI Studio endpoints ({@code /api/v1/ai-studio/**}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class AiStudioRestImpl implements AiStudioRest {

    private final AiStudioService aiStudioService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<AiAlgorithmMetaDto>> getAlgorithms(@AuthenticationPrincipal DavsUser actor) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(aiStudioService.getAlgorithms());
    }

    @Override
    public ResponseEntity<List<AiTrainingJobDto>> listJobs(@AuthenticationPrincipal DavsUser actor) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(aiStudioService.listJobs(actor));
    }

    @Override
    public ResponseEntity<AiTrainingJobDto> getJob(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(aiStudioService.getJob(id, actor));
    }

    @Override
    public ResponseEntity<AiTrainingJobDto> createJob(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateAiJobRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.status(HttpStatus.CREATED).body(aiStudioService.createAndRunJob(request, actor));
    }

    @Override
    public ResponseEntity<ExportAiWorkbookResponse> exportWorkbook(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        String customName = body != null && body.get("name") != null ? String.valueOf(body.get("name")) : null;
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(aiStudioService.exportWorkbook(id, customName, actor));
    }

    @Override
    public ResponseEntity<Void> deleteJob(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        aiStudioService.deleteJob(id, actor);
        return ResponseEntity.noContent().build();
    }
}
