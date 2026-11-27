package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.dao.CustomViewDao;
import vn.edu.davs.backend.dao.DashboardDao;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.WorkbookDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.CustomViewService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * Implementation of CustomViewService following the service.impl package structure.
 * Inherits all UC20 Custom Views business operations from {@link CustomViewService}.
 */
public class CustomViewServiceImpl extends CustomViewService {

    public CustomViewServiceImpl(
            final CustomViewDao customViewRepository,
            final DashboardDao dashboardRepository,
            final WorkbookDao workbookRepository,
            final ProjectDao projectRepository,
            final PermissionService permissionService,
            final AuditService auditService,
            final ObjectMapper objectMapper
    ) {
        super(
                customViewRepository,
                dashboardRepository,
                workbookRepository,
                projectRepository,
                permissionService,
                auditService,
                objectMapper
        );
    }
}
