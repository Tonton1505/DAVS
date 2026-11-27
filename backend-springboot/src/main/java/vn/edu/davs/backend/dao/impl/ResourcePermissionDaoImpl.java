package vn.edu.davs.backend.dao.impl;

import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateResourcePermissionDao;

/**
 * Implementation of ResourcePermissionDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateResourcePermissionDao}.
 */
public class ResourcePermissionDaoImpl extends HibernateResourcePermissionDao {

    public ResourcePermissionDaoImpl(final EntityManager entityManager) {
        super(entityManager);
    }
}
