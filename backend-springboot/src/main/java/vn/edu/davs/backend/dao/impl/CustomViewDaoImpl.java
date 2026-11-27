package vn.edu.davs.backend.dao.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateCustomViewDao;

/**
 * Implementation of CustomViewDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateCustomViewDao}.
 */
public class CustomViewDaoImpl extends HibernateCustomViewDao {

    public CustomViewDaoImpl(final EntityManager entityManager, final ObjectMapper objectMapper) {
        super(entityManager, objectMapper);
    }
}
