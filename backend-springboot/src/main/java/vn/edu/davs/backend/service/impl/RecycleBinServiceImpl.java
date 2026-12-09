package vn.edu.davs.backend.service.impl;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IRecycleBinDao;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.RecycleBinService;
import vn.edu.davs.backend.service.SettingsService;

@RequiredArgsConstructor
@Service
public class RecycleBinServiceImpl implements RecycleBinService {

    private static final int DEFAULT_TRASH_RETENTION_DAYS = 30;

    private final IRecycleBinDao recycleBinDao;
    private final SettingsService settingsService;

    @Transactional(readOnly = true)
    @Override
    public List<RecycleBinItemDto> listRecycleBin(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        if (actor.getSiteRole() == null || !actor.getSiteRole().isAtLeast(SiteRole.CREATOR)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        UUID ownerFilter = actor.getSiteRole() == SiteRole.SITE_ADMIN ? null : actor.getId();
        int retentionDays = settingsService != null
                ? settingsService.getInt(SettingKey.TRASH_RETENTION_DAYS)
                : DEFAULT_TRASH_RETENTION_DAYS;
        Instant retentionCutoff = Instant.now().minus(Duration.ofDays(retentionDays));

        return recycleBinDao.listDeletedItems(ownerFilter).stream()
                .filter(row -> row.deletedAt() == null || !row.deletedAt().isBefore(retentionCutoff))
                .map(IRecycleBinDao.RecycleBinRow::toDto)
                .toList();
    }
}
