package vn.edu.davs.backend.rest.impl;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.davs.backend.dto.CreatePipelineRequest;
import vn.edu.davs.backend.dto.DataPipelineDto;
import vn.edu.davs.backend.dto.PipelineRunRequest;
import vn.edu.davs.backend.dto.PipelineRunResponseDto;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.rest.DataPipelineRest;
import vn.edu.davs.backend.service.DataPipelineService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * REST controller implementing Data Pipeline CRUD and execution ({@code /api/v1/pipelines/**}).
 */
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/v1")
public class DataPipelineRestImpl implements DataPipelineRest {

    private final DataPipelineService dataPipelineService;
    private final PermissionService permissionService;

    @Override
    public ResponseEntity<List<DataPipelineDto>> listPipelines(@AuthenticationPrincipal DavsUser actor) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(dataPipelineService.listPipelines(actor));
    }

    @Override
    public ResponseEntity<DataPipelineDto> getPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(dataPipelineService.getPipeline(id, actor));
    }

    @Override
    public ResponseEntity<DataPipelineDto> createPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreatePipelineRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.status(HttpStatus.CREATED).body(dataPipelineService.createPipeline(request, actor));
    }

    @Override
    public ResponseEntity<DataPipelineDto> updatePipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @Valid @RequestBody CreatePipelineRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(dataPipelineService.updatePipeline(id, request, actor));
    }

    @Override
    public ResponseEntity<Void> deletePipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        dataPipelineService.deletePipeline(id, actor);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<PipelineRunResponseDto> runPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @RequestBody(required = false) PipelineRunRequest request
    ) {
        permissionService.requireRole(actor, SiteRole.CREATOR);
        return ResponseEntity.ok(dataPipelineService.runPipeline(id, request, actor));
    }
}
