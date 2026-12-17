package vn.edu.davs.backend.service.impl;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IKpiAlertDao;
import vn.edu.davs.backend.dao.IKpiAlertDao.KpiAlertRow;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.KpiAlertService;
import vn.edu.davs.backend.service.UserNotificationService;

/**
 * Service implementation for KPI threshold alerts ({@code kpi_alerts}, V32).
 */
@RequiredArgsConstructor
@Service
public class KpiAlertServiceImpl implements KpiAlertService {

    private static final Set<String> VALID_OPERATORS = Set.of("GT", "LT", "EQ", "GTE", "LTE");

    private final IKpiAlertDao alertDao;
    private final UserNotificationService userNotificationService;

    @Override
    @Transactional(readOnly = true)
    public List<KpiAlertDto> listAlerts(DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        return alertDao.listAccessible(actor.getId(), isAdmin).stream()
                .map(KpiAlertServiceImpl::toDto)
                .toList();
    }

    @Override
    @Transactional
    public KpiAlertDto createAlert(CreateKpiAlertRequest request, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        String op = request.operator() != null ? request.operator().trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_OPERATORS.contains(op)) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_VIZ_01,
                    "Toán tử cảnh báo KPI không hợp lệ (chấp nhận GT, LT, EQ, GTE, LTE).",
                    List.of()
            );
        }
        KpiAlertRow saved = alertDao.insert(
                request.dashboardId(),
                request.sheetId(),
                request.fieldName().trim(),
                op,
                request.thresholdValue(),
                actor.getId()
        );
        userNotificationService.notifyUser(
                actor.getId(),
                "SYSTEM",
                "Đã tạo cảnh báo KPI: " + saved.fieldName(),
                "Cảnh báo kích hoạt khi " + saved.fieldName() + " " + saved.operator() + " " + saved.thresholdValue(),
                "/dashboards/" + saved.dashboardId()
        );
        return toDto(saved);
    }

    @Override
    @Transactional
    public void deleteAlert(UUID id, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        KpiAlertRow existing = alertDao.findById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        if (!isAdmin && !actor.getId().equals(existing.createdBy())) {
            throw new DavsException(ErrorCode.ERR_PRJ_03);
        }
        alertDao.deleteById(id);
    }

    private static KpiAlertDto toDto(KpiAlertRow row) {
        return new KpiAlertDto(
                row.id(),
                row.dashboardId(),
                row.sheetId(),
                row.fieldName(),
                row.operator(),
                row.thresholdValue(),
                row.isActive(),
                row.lastTriggeredAt(),
                row.createdBy(),
                row.createdAt()
        );
    }
}
