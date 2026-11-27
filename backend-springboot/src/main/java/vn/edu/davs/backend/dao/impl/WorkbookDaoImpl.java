package vn.edu.davs.backend.dao.impl;

import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.dao.LabelDao;
import vn.edu.davs.backend.hibernateDao.HibernateWorkbookDao;

/**
 * Implementation of WorkbookDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateWorkbookDao}.
 */
public class WorkbookDaoImpl extends HibernateWorkbookDao {

    public WorkbookDaoImpl(final EntityManager entityManager, final LabelDao labelDao) {
        super(entityManager, labelDao);
    }
}
