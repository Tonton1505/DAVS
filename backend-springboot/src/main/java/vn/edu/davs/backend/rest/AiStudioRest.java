package vn.edu.davs.backend.rest;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import vn.edu.davs.backend.dto.AiAlgorithmMetaDto;
import vn.edu.davs.backend.dto.AiTrainingJobDto;
import vn.edu.davs.backend.dto.CreateAiJobRequest;
import vn.edu.davs.backend.dto.ExportAiWorkbookResponse;
import vn.edu.davs.backend.model.DavsUser;

/**
 * REST endpoints for Low-code AI Studio ({@code /api/v1/ai-studio/**}, Stage 4).
 */
public interface AiStudioRest {

    @GetMapping("/ai-studio/algorithms")
    ResponseEntity<List<AiAlgorithmMetaDto>> getAlgorithms(@AuthenticationPrincipal DavsUser actor);

    @GetMapping("/ai-studio/jobs")
    ResponseEntity<List<AiTrainingJobDto>> listJobs(@AuthenticationPrincipal DavsUser actor);

    @GetMapping("/ai-studio/jobs/{id}")
    ResponseEntity<AiTrainingJobDto> getJob(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );

    @PostMapping("/ai-studio/jobs")
    ResponseEntity<AiTrainingJobDto> createJob(
            @AuthenticationPrincipal DavsUser actor,
            @Valid @RequestBody CreateAiJobRequest request
    );

    @PostMapping("/ai-studio/jobs/{id}/export-workbook")
    ResponseEntity<ExportAiWorkbookResponse> exportWorkbook(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id,
            @RequestBody(required = false) Map<String, Object> body
    );

    @DeleteMapping("/ai-studio/jobs/{id}")
    ResponseEntity<Void> deleteJob(
            @AuthenticationPrincipal DavsUser actor,
            @PathVariable UUID id
    );
}
