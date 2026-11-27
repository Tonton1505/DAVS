package vn.edu.davs.backend.service.impl;

import java.util.List;
import vn.edu.davs.backend.dao.ProjectDao;
import vn.edu.davs.backend.dao.ResourceMetadataResolver;
import vn.edu.davs.backend.dao.ResourcePermissionDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ResourcePermissionService;

/**
 * Implementation of ResourcePermissionService following the service.impl package structure.
 * Inherits all UC07 Resource Permission operations from {@link ResourcePermissionService}.
 */
public class ResourcePermissionServiceImpl extends ResourcePermissionService {

    public ResourcePermissionServiceImpl(
            final ResourcePermissionDao permissionRepository,
            final ProjectDao projectRepository,
            final PermissionService permissionService,
            final AuditService auditService,
            final List<ResourceMetadataResolver> resolverBeans
    ) {
        super(permissionRepository, projectRepository, permissionService, auditService, resolverBeans);
    }
}
