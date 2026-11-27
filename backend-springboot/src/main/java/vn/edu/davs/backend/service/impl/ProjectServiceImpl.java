package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.WorkbookDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;

/**
 * Implementation of ProjectService following the service.impl package structure.
 * Inherits all UC05 &amp; UC06 business operations from {@link ProjectService}.
 */
public class ProjectServiceImpl extends ProjectService {

    public ProjectServiceImpl(
            final ProjectDao projectRepository,
            final SettingsService settingsService,
            final AuditService auditService,
            final PermissionService permissionService,
            final WorkbookDao workbookRepository
    ) {
        super(projectRepository, settingsService, auditService, permissionService, workbookRepository);
    }
}
