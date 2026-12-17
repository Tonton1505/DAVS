package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.CreatePipelineRequest;
import vn.edu.davs.backend.dto.DataPipelineDto;
import vn.edu.davs.backend.dto.PipelineRunRequest;
import vn.edu.davs.backend.dto.PipelineRunResponseDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for vertical Data Pipeline CRUD and execution ({@code /api/v1/pipelines/**}, Stage 4).
 */
public interface DataPipelineService {

    List<DataPipelineDto> listPipelines(DavsUser actor);

    DataPipelineDto getPipeline(UUID id, DavsUser actor);

    DataPipelineDto createPipeline(CreatePipelineRequest request, DavsUser actor);

    DataPipelineDto updatePipeline(UUID id, CreatePipelineRequest request, DavsUser actor);

    void deletePipeline(UUID id, DavsUser actor);

    PipelineRunResponseDto runPipeline(UUID id, PipelineRunRequest request, DavsUser actor);
}
