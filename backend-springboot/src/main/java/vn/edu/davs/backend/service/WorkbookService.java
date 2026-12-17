package vn.edu.davs.backend.service;

import vn.edu.davs.backend.dto.RestoreWorkbookVersionRequest;
import vn.edu.davs.backend.dto.UpdateWorkbookRequest;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDto;
import vn.edu.davs.backend.dto.WorkbookVersionDto;
import vn.edu.davs.backend.model.DavsUser;
import java.util.List;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * Core business logic for UC08 Workbook Upload and UC10 Workbook Version History.
 */
public interface WorkbookService {


    @Transactional
    WorkbookDto uploadWorkbook(
            UUID projectId,
            String name,
            String description,
             boolean overwrite,
            String note,
            MultipartFile file,
            DavsUser actor
    );


    @Transactional(readOnly = true)
    WorkbookDto getWorkbook(UUID workbookId, DavsUser actor);


    @Transactional(readOnly = true)
    WorkbookDatasetDto getWorkbookDataset(UUID workbookId, DavsUser actor);


    @Transactional(readOnly = true)
    default WorkbookDatasetDto getWorkbookDataset(UUID workbookId, DavsUser actor, boolean preview) {
        return getWorkbookDataset(workbookId, actor);
    }


    /**
     * Loads the full workbook dataset (up to 2,000 rows from object storage or SQL-modified JSONB)
     * without recording a recent-view entry — intended for Data Pipeline, SQL Workspace, and AI Studio.
     */
    @Transactional(readOnly = true)
    default WorkbookDatasetDto getFullWorkbookDataset(UUID workbookId, DavsUser actor) {
        return getWorkbookDataset(workbookId, actor, false);
    }


    @Transactional(readOnly = true)
    List<WorkbookDto> listProjectWorkbooks(UUID projectId, DavsUser actor);


    @Transactional(readOnly = true)
    List<WorkbookVersionDto> listVersions(UUID workbookId, DavsUser actor);


    @Transactional
    WorkbookVersionDto restoreVersion(
            UUID workbookId,
            int versionNumber,
            RestoreWorkbookVersionRequest request,
            DavsUser actor
    );


    @Transactional
    DownloadedVersion downloadVersion(UUID workbookId, int versionNumber, DavsUser actor);


    @Transactional
    void deleteVersion(UUID workbookId, int versionNumber, DavsUser actor);


    @Transactional
    void deleteWorkbook(UUID workbookId, DavsUser actor);


    @Transactional
    WorkbookDto restoreWorkbook(UUID workbookId, DavsUser actor);


    @Transactional
    WorkbookDto updateWorkbook(UUID workbookId, UpdateWorkbookRequest request, DavsUser actor);


    public record DownloadedVersion(String fileName, byte[] content) {
    }
}
