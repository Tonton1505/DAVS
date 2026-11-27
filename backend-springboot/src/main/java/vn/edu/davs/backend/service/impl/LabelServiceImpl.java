package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.LabelDao;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.LabelService;

/**
 * Implementation of LabelService following the service.impl package structure.
 * Inherits all UC09 Data Label operations from {@link LabelService}.
 */
public class LabelServiceImpl extends LabelService {

    public LabelServiceImpl(final LabelDao labelRepository, final AuditService auditService) {
        super(labelRepository, auditService);
    }
}
