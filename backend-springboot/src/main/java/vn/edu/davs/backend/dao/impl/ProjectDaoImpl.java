package vn.edu.davs.backend.dao.impl;

import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateProjectDao;

/**
 * Implementation of ProjectDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateProjectDao}.
 */
public class ProjectDaoImpl extends HibernateProjectDao {

    public ProjectDaoImpl(final EntityManager entityManager) {
        super(entityManager);
    }
}
