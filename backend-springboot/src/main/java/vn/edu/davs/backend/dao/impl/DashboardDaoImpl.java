package vn.edu.davs.backend.dao.impl;

import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateDashboardDao;

/**
 * Implementation of DashboardDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateDashboardDao}.
 */
public class DashboardDaoImpl extends HibernateDashboardDao {

    public DashboardDaoImpl(final EntityManager entityManager) {
        super(entityManager);
    }
}
