package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.dao.DashboardDao;
import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dao.WorkbookDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.RowFilterProvider;

/**
 * Implementation of DashboardService following the service.impl package structure.
 * Inherits all UC17 &amp; UC19 viewer operations from {@link DashboardService}.
 */
public class DashboardServiceImpl extends DashboardService {

    public DashboardServiceImpl(
            final VizRepository vizRepository,
            final DashboardDao dashboardRepository,
            final WorkbookDao workbookRepository,
            final PermissionService permissionService,
            final AuditService auditService,
            final ObjectMapper objectMapper,
            final RowFilterProvider rowFilterProvider
    ) {
        super(
                vizRepository,
                dashboardRepository,
                workbookRepository,
                permissionService,
                auditService,
                objectMapper,
                rowFilterProvider
        );
    }
}
