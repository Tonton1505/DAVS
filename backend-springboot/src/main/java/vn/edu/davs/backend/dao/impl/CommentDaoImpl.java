package vn.edu.davs.backend.dao.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import vn.edu.davs.backend.hibernateDao.HibernateCommentDao;

/**
 * Implementation of CommentDao following the dao.impl package structure.
 * Inherits full Hibernate Session operations from {@link HibernateCommentDao}.
 */
public class CommentDaoImpl extends HibernateCommentDao {

    public CommentDaoImpl(final EntityManager entityManager, final ObjectMapper objectMapper) {
        super(entityManager, objectMapper);
    }
}
