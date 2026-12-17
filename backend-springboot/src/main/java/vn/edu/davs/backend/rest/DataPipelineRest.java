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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import vn.edu.davs.backend.dto.CreatePipelineRequest;
import vn.edu.davs.backend.dto.DataPipelineDto;
import vn.edu.davs.backend.dto.PipelineRunRequest;
import vn.edu.davs.backend.dto.PipelineRunResponseDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for vertical Data Pipelines ({@code /api/v1/pipelines/**}, Stage 4).
 */
public interface DataPipelineRest {

    @GetMapping("/pipelines")
    ResponseEntity<List<DataPipelineDto>> listPipelines(@AuthenticationPrincipal DavsUser actor);

    @GetMapping("/pipelines/{id}")
    ResponseEntity<DataPipelineDto> getPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/pipelines")
    ResponseEntity<DataPipelineDto> createPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreatePipelineRequest request
    );

    @PutMapping("/pipelines/{id}")
    ResponseEntity<DataPipelineDto> updatePipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @Valid @RequestBody CreatePipelineRequest request
    );

    @DeleteMapping("/pipelines/{id}")
    ResponseEntity<Void> deletePipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/pipelines/{id}/run")
    ResponseEntity<PipelineRunResponseDto> runPipeline(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @RequestBody(required = false) PipelineRunRequest request
    );
}
