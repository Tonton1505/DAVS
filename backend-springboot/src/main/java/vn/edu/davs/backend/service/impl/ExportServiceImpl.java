package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.DashboardDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.ExportService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.RowFilterProvider;

/**
 * Implementation of ExportService following the service.impl package structure.
 * Inherits all UC23 Data Export operations from {@link ExportService}.
 */
public class ExportServiceImpl extends ExportService {

    public ExportServiceImpl(
            final DashboardDao dashboardRepository,
            final PermissionService permissionService,
            final AuditService auditService,
            final RowFilterProvider rowFilterProvider
    ) {
        super(dashboardRepository, permissionService, auditService, rowFilterProvider);
    }
}
