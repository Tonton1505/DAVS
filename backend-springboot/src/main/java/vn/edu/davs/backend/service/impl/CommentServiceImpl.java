package vn.edu.davs.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.dao.CommentDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.CommentService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * Implementation of CommentService following the service.impl package structure.
 * Inherits all UC24 Comment operations from {@link CommentService}.
 */
public class CommentServiceImpl extends CommentService {

    public CommentServiceImpl(
            final CommentDao commentRepository,
            final PermissionService permissionService,
            final AuditService auditService,
            final ObjectMapper objectMapper
    ) {
        super(commentRepository, permissionService, auditService, objectMapper);
    }
}
