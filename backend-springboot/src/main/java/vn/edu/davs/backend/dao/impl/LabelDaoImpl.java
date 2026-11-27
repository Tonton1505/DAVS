package vn.edu.davs.backend.dao.impl;

import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateLabelDao;

/**
 * Implementation of LabelDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateLabelDao}.
 */
public class LabelDaoImpl extends HibernateLabelDao {

    public LabelDaoImpl(final EntityManager entityManager) {
        super(entityManager);
    }
}
