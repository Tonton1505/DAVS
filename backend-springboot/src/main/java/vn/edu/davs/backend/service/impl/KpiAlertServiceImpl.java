package vn.edu.davs.backend.service.impl;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IKpiAlertDao;
import vn.edu.davs.backend.dao.IKpiAlertDao.KpiAlertRow;
import vn.edu.davs.backend.dto.CreateKpiAlertRequest;
import vn.edu.davs.backend.dto.DashboardViewDto;
import vn.edu.davs.backend.dto.KpiAlertDto;
import vn.edu.davs.backend.dto.KpiAlertEvaluationResultDto;
import vn.edu.davs.backend.dto.QueryRequest;
import vn.edu.davs.backend.dto.QueryResultDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.DashboardService;
import vn.edu.davs.backend.service.KpiAlertService;
import vn.edu.davs.backend.service.UserNotificationService;
import vn.edu.davs.backend.service.WorkbookService;

/**
 * Service implementation for KPI threshold alerts ({@code kpi_alerts}, V32).
 */
@Slf4j
@RequiredArgsConstructor
@Service
public class KpiAlertServiceImpl implements KpiAlertService {

    private static final UUID DEFAULT_Q4_DASHBOARD_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000501");
    private static final UUID DEFAULT_Q4_WORKBOOK_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000401");
    private static final Set<String> VALID_OPERATORS = Set.of("GT", "LT", "EQ", "GTE", "LTE");

    private final IKpiAlertDao alertDao;
    private final UserNotificationService userNotificationService;
    private final DashboardService dashboardService;
    private final WorkbookService workbookService;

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

    @Override
    @Transactional
    public List<KpiAlertEvaluationResultDto> evaluateAlerts(UUID dashboardId, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        List<KpiAlertRow> alerts = alertDao.listAccessible(actor.getId(), isAdmin).stream()
                .filter(KpiAlertRow::isActive)
                .filter(a -> dashboardId == null || dashboardId.equals(a.dashboardId()))
                .toList();

        Instant now = Instant.now();
        List<KpiAlertEvaluationResultDto> results = new ArrayList<>(alerts.size());
        for (KpiAlertRow alert : alerts) {
            results.add(evaluateSingle(alert, actor, now));
        }
        return results;
    }

    private KpiAlertEvaluationResultDto evaluateSingle(KpiAlertRow alert, DavsUser actor, Instant now) {
        List<Map<String, Object>> rows;
        try {
            if (DEFAULT_Q4_DASHBOARD_ID.equals(alert.dashboardId())
                    || DEFAULT_Q4_WORKBOOK_ID.equals(alert.dashboardId())) {
                QueryResultDto queryResult = dashboardService.executeQuery(
                        new QueryRequest(alert.dashboardId(), null, Map.of(), Map.of(), null),
                        actor
                );
                rows = queryResult != null && queryResult.data() != null ? queryResult.data() : List.of();
            } else {
                DashboardViewDto view = dashboardService.getDashboardView(alert.dashboardId(), actor);
                if (view == null || view.workbookId() == null) {
                    return new KpiAlertEvaluationResultDto(
                            alert.id(), alert.dashboardId(), alert.fieldName(), alert.operator(),
                            alert.thresholdValue(), null, false,
                            "Không tìm thấy dữ liệu nguồn của dashboard.", now
                    );
                }
                WorkbookDatasetDto dataset = workbookService.getFullWorkbookDataset(view.workbookId(), actor);
                rows = dataset != null && dataset.rows() != null ? dataset.rows() : List.of();
            }
        } catch (Exception ex) {
            log.debug("Could not evaluate KPI alert {} on dashboard {}: {}",
                    alert.id(), alert.dashboardId(), ex.getMessage());
            return new KpiAlertEvaluationResultDto(
                    alert.id(), alert.dashboardId(), alert.fieldName(), alert.operator(),
                    alert.thresholdValue(), null, false,
                    "Không thể đọc dữ liệu dashboard để kiểm tra ngưỡng.", now
            );
        }

        Double actualSum = computeFieldSum(rows, alert.fieldName());
        if (actualSum == null) {
            return new KpiAlertEvaluationResultDto(
                    alert.id(), alert.dashboardId(), alert.fieldName(), alert.operator(),
                    alert.thresholdValue(), null, false,
                    "Không tìm thấy giá trị số cho trường \"" + alert.fieldName() + "\".", now
            );
        }

        boolean triggered = matchesOperator(actualSum, alert.operator(), alert.thresholdValue());
        String opSymbol = formatOperatorSymbol(alert.operator());
        String message = triggered
                ? String.format(
                        Locale.ROOT,
                        "Đã kích hoạt: tổng %s = %.2f (%s %.2f).",
                        alert.fieldName(), actualSum, opSymbol, alert.thresholdValue()
                )
                : String.format(
                        Locale.ROOT,
                        "Trong ngưỡng an toàn: tổng %s = %.2f (ngưỡng %s %.2f).",
                        alert.fieldName(), actualSum, opSymbol, alert.thresholdValue()
                );

        if (triggered) {
            alertDao.updateLastTriggeredAt(alert.id(), now);
            userNotificationService.notifyUser(
                    actor.getId(),
                    "KPI_ALERT",
                    "Cảnh báo KPI: " + alert.fieldName() + " vượt ngưỡng",
                    message,
                    "/dashboards/" + alert.dashboardId()
            );
        }

        return new KpiAlertEvaluationResultDto(
                alert.id(), alert.dashboardId(), alert.fieldName(), alert.operator(),
                alert.thresholdValue(), actualSum, triggered, message, now
        );
    }

    static Double computeFieldSum(List<Map<String, Object>> rows, String fieldName) {
        if (rows == null || rows.isEmpty() || fieldName == null || fieldName.isBlank()) {
            return null;
        }
        String targetLower = fieldName.trim().toLowerCase(Locale.ROOT);
        double sum = 0.0;
        boolean foundAny = false;
        for (Map<String, Object> row : rows) {
            if (row == null) {
                continue;
            }
            Object value = row.get(fieldName);
            if (value == null) {
                for (Map.Entry<String, Object> entry : row.entrySet()) {
                    if (entry.getKey() != null && entry.getKey().trim().toLowerCase(Locale.ROOT).equals(targetLower)) {
                        value = entry.getValue();
                        break;
                    }
                }
            }
            Double num = toFiniteDouble(value);
            if (num != null) {
                sum += num;
                foundAny = true;
            }
        }
        return foundAny ? Math.round(sum * 100.0) / 100.0 : null;
    }

    private static Double toFiniteDouble(Object value) {
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        if (value instanceof String s) {
            String cleaned = s.trim().replace(",", "");
            if (cleaned.isEmpty()) {
                return null;
            }
            try {
                double d = Double.parseDouble(cleaned);
                return Double.isFinite(d) ? d : null;
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static boolean matchesOperator(double actual, String operator, double threshold) {
        return switch (operator) {
            case "GT" -> actual > threshold;
            case "GTE" -> actual >= threshold;
            case "LT" -> actual < threshold;
            case "LTE" -> actual <= threshold;
            case "EQ" -> Math.abs(actual - threshold) < 1e-6;
            default -> false;
        };
    }

    private static String formatOperatorSymbol(String operator) {
        return switch (operator) {
            case "GT" -> ">";
            case "GTE" -> ">=";
            case "LT" -> "<";
            case "LTE" -> "<=";
            case "EQ" -> "=";
            default -> operator;
        };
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
