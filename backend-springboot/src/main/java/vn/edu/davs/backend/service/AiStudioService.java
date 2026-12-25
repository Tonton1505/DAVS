package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.AiAlgorithmMetaDto;
import vn.edu.davs.backend.dto.AiTrainingJobDto;
import vn.edu.davs.backend.dto.CreateAiJobRequest;
import vn.edu.davs.backend.dto.ExportAiWorkbookResponse;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for Low-code AI Studio ({@code /api/v1/ai-studio/**}, Stage 4).
 */
public interface AiStudioService {

    List<AiAlgorithmMetaDto> getAlgorithms();

    List<AiTrainingJobDto> listJobs(DavsUser actor);

    AiTrainingJobDto getJob(UUID jobId, DavsUser actor);

    AiTrainingJobDto createAndRunJob(CreateAiJobRequest request, DavsUser actor);

    ExportAiWorkbookResponse exportWorkbook(UUID jobId, String customName, DavsUser actor);

    void deleteJob(UUID jobId, DavsUser actor);
}
