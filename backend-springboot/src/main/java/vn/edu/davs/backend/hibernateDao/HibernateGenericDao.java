package vn.edu.davs.backend.hibernateDao;

import jakarta.persistence.EntityManager;
import jakarta.persistence.NoResultException;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.TypedQuery;
import java.io.Serializable;
import java.util.Collections;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.hibernate.Session;
import vn.edu.davs.backend.util.HibernateSessionUtil;

/**
 * Generic Hibernate DAO base class following the architectural pattern from HD.educaze.
 * Provides standard CRUD and query operations across all entity DAOs.
 *
 * @param <PK> Primary Key type (e.g., UUID, String, Long)
 * @param <T>  Entity type
 */
public abstract class HibernateGenericDao<PK extends Serializable, T> {

    private static final Logger logger = LogManager.getLogger(HibernateGenericDao.class);

    private final Class<T> entityClass;

    @PersistenceContext
    private final EntityManager entityManager;

    public HibernateGenericDao(final Class<T> entityClass, final EntityManager entityManager) {
        this.entityClass = entityClass;
        this.entityManager = entityManager;
    }

    public EntityManager getEntityManager() {
        return this.entityManager;
    }

    public Session getSession() {
        return HibernateSessionUtil.currentSession(this.entityManager);
    }

    public T create(final T entity) {
        getEntityManager().persist(entity);
        return entity;
    }

    public T update(final T entity) {
        return getEntityManager().merge(entity);
    }

    public void deleteByPk(final PK id) {
        final T entity = findByPk(id);
        if (entity != null) {
            getEntityManager().remove(entity);
        }
    }

    public T findByPk(final PK id) {
        if (id == null) {
            return null;
        }
        return getEntityManager().find(this.entityClass, id);
    }

    public List<T> getAll() {
        try {
            final String hql = "SELECT e FROM " + this.entityClass.getSimpleName() + " e";
            final TypedQuery<T> query = getEntityManager().createQuery(hql, this.entityClass);
            return query.getResultList();
        } catch (NoResultException e) {
            return Collections.emptyList();
        }
    }

    public Integer getCount() {
        try {
            final String hql = "SELECT COUNT(e) FROM " + this.entityClass.getSimpleName() + " e";
            final TypedQuery<Long> countQuery = getEntityManager().createQuery(hql, Long.class);
            return countQuery.getSingleResult().intValue();
        } catch (NoResultException e) {
            return 0;
        }
    }

    public List<T> search(
            final String queryStr,
            final Integer upperLimit,
            final Integer lowerLimit,
            final String orderBy,
            final String orderType
    ) {
        try {
            final StringBuilder hql = new StringBuilder("SELECT e FROM ")
                    .append(this.entityClass.getSimpleName())
                    .append(" e");
            if (queryStr != null && !queryStr.isBlank()) {
                hql.append(" WHERE ").append(queryStr);
            }
            if (orderBy != null && !orderBy.isBlank() && !"null".equalsIgnoreCase(orderBy)) {
                final String safeDirection = "DESC".equalsIgnoreCase(orderType) ? "DESC" : "ASC";
                hql.append(" ORDER BY e.").append(orderBy).append(" ").append(safeDirection);
            }
            final TypedQuery<T> query = getEntityManager().createQuery(hql.toString(), this.entityClass);
            if (lowerLimit != null && lowerLimit >= 0) {
                query.setFirstResult(lowerLimit);
            }
            if (upperLimit != null && upperLimit > 0) {
                query.setMaxResults(upperLimit);
            }
            return query.getResultList();
        } catch (Exception e) {
            logger.error("Error executing search on {}: {}", this.entityClass.getSimpleName(), e.getMessage());
            return Collections.emptyList();
        }
    }
}
