package vn.edu.davs.backend.service;

import java.util.UUID;
import vn.edu.davs.backend.dto.LineageGraphDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Business contract for Data Lineage graph resolution ({@code /api/v1/lineage/{resourceType}/{resourceId}}).
 */
public interface LineageService {

    LineageGraphDto getLineage(String resourceType, UUID resourceId, DavsUser actor);
}
