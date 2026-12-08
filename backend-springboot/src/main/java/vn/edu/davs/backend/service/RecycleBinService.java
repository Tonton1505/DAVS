package vn.edu.davs.backend.service;

import java.util.List;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.model.DavsUser;

/**
 * Service listing soft-deleted items visible in the Recycle Bin (Contract B).
 */
public interface RecycleBinService {

    List<RecycleBinItemDto> listRecycleBin(DavsUser actor);
}
