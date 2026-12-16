package vn.edu.davs.backend.service;

import java.util.List;
import java.util.UUID;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Service listing and permanently deleting soft-deleted items visible in the Recycle Bin (Contract B).
 */
public interface RecycleBinService {

    List<RecycleBinItemDto> listRecycleBin(DavsUser actor);

    void permanentDelete(String resourceType, UUID id, DavsUser actor);
}
