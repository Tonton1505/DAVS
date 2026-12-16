package vn.edu.davs.backend.service.impl;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IRecycleBinDao;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.RecycleBinItemDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.RecycleBinService;
import vn.edu.davs.backend.service.SettingsService;

@Service
public class RecycleBinServiceImpl implements RecycleBinService {

    private static final int DEFAULT_TRASH_RETENTION_DAYS = 30;

    private final IRecycleBinDao recycleBinDao;
    private final SettingsService settingsService;
    private final AuditService auditService;

    public RecycleBinServiceImpl(IRecycleBinDao recycleBinDao, SettingsService settingsService) {
        this(recycleBinDao, settingsService, null);
    }

    @Autowired
    public RecycleBinServiceImpl(
            IRecycleBinDao recycleBinDao,
            SettingsService settingsService,
            AuditService auditService
    ) {
        this.recycleBinDao = recycleBinDao;
        this.settingsService = settingsService;
        this.auditService = auditService;
    }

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

    @Transactional
    @Override
    public void permanentDelete(String resourceType, UUID id, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        if (actor.getSiteRole() == null || !actor.getSiteRole().isAtLeast(SiteRole.CREATOR)) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        if (id == null) {
            throw new IllegalArgumentException("id must not be null");
        }
        String normalizedType = resourceType != null ? resourceType.trim().toUpperCase(Locale.ROOT) : "";
        if (!"PROJECT".equals(normalizedType) && !"WORKBOOK".equals(normalizedType)) {
            throw new IllegalArgumentException("Loại tài nguyên không hợp lệ: " + resourceType);
        }

        IRecycleBinDao.RecycleBinRow item = recycleBinDao.findDeletedItem(normalizedType, id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_09, "Không tìm thấy mục đã xóa trong Thùng rác."));

        if (actor.getSiteRole() != SiteRole.SITE_ADMIN && !actor.getId().equals(item.ownerId())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03, "Bạn chỉ có thể xóa vĩnh viễn tài nguyên do chính mình sở hữu.");
        }

        boolean deleted = recycleBinDao.permanentDelete(normalizedType, id);
        if (!deleted) {
            throw new DavsException(ErrorCode.ERR_PRJ_09, "Không tìm thấy mục đã xóa trong Thùng rác.");
        }

        if (auditService != null) {
            auditService.log(AuditEvent.of(
                    "RECYCLE_BIN_PERMANENT_DELETE",
                    actor.getId(),
                    actor.getEmail(),
                    normalizedType,
                    id.toString()
            ));
        }
    }
}
