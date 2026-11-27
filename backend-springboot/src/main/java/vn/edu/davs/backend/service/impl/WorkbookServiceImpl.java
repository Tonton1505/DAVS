package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.WorkbookDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.WorkbookService;

/**
 * Implementation of WorkbookService following the service.impl package structure.
 * Inherits all UC08 &amp; UC10 business operations from {@link WorkbookService}.
 */
public class WorkbookServiceImpl extends WorkbookService {

    public WorkbookServiceImpl(
            final WorkbookDao workbookRepository,
            final ProjectDao projectRepository,
            final ProjectService projectService,
            final PermissionService permissionService,
            final StorageService storageService,
            final SettingsService settingsService,
            final AuditService auditService
    ) {
        super(
                workbookRepository,
                projectRepository,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService
        );
    }
}
