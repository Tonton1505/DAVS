package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dto.DashboardActionDto;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.SaveActionsRequest;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.common.exception.DavsException;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.DashboardActionService;

@RequiredArgsConstructor
@Service
public class DashboardActionServiceImpl implements DashboardActionService {


    private static final List<String> TRUSTED_DOMAINS = List.of(
            "bao-cao.congty.vn",
            "congty.vn",
            "davs.edu.vn",
            "analytics.company.com"
    );


    private final VizRepository vizRepository;

    @Override
    public List<String> getTrustedDomains() {
        return TRUSTED_DOMAINS;
    }


    @Transactional
    @Override
    public DashboardDto saveActions(UUID workbookId, UUID dashboardId, SaveActionsRequest request) {
        DashboardDto dashboard = vizRepository.findDashboardById(dashboardId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));

        List<DashboardActionDto> actions = request.actions();

        validateActions(actions);

        vizRepository.updateDashboardActions(dashboardId, actions);
        return vizRepository.findDashboardById(dashboardId).orElse(null);
    }

    /**
     * Validates UC18 dashboard actions against BUS-VIZ-12, BUS-VIZ-13, ERR-VIZ-07, and NFR-SEC-08.
     */
    public static void validateActions(List<DashboardActionDto> actions) {
        if (actions == null || actions.isEmpty()) {
            return;
        }

        // BUS-VIZ-13: Max 20 actions per dashboard
        if (actions.size() > MAX_ACTIONS_PER_DASHBOARD) {
            throw DavsException.withMessage(
                    ErrorCode.ERR_PRJ_02,
                    "Mỗi dashboard chỉ được cấu hình tối đa 20 hành động tương tác (BUS-VIZ-13).",
                    List.of()
            );
        }

        for (DashboardActionDto action : actions) {
            // [5a] ERR-VIZ-07: Sheet nguồn trùng sheet đích
            if (action.sourceSheetId() != null && action.targetSheetId() != null
                    && action.sourceSheetId().equals(action.targetSheetId())) {
                throw new DavsException(ErrorCode.ERR_VIZ_07);
            }

            // BUS-VIZ-12 & NFR-SEC-08: URL action only https and trusted domains
            if ("URL".equalsIgnoreCase(action.type())) {
                String url = action.targetUrl() == null ? "" : action.targetUrl().trim();
                if (!url.toLowerCase().startsWith("https://")) {
                    throw DavsException.withMessage(
                            ErrorCode.ERR_INT_02,
                            "URL hành động bắt buộc sử dụng giao thức HTTPS bảo mật (BUS-VIZ-12, NFR-SEC-08).",
                            List.of()
                    );
                }
                try {
                    String sanitizedUrl = url.replaceAll("\\{[^}]+\\}", "placeholder");
                    URI uri = URI.create(sanitizedUrl);
                    String host = uri.getHost();
                    if (host == null || host.isBlank()) {
                        throw DavsException.withMessage(
                                ErrorCode.ERR_INT_02,
                                "URL hành động không hợp lệ hoặc thiếu tên miền (BUS-VIZ-12).",
                                List.of()
                        );
                    }
                    boolean isTrusted = TRUSTED_DOMAINS.stream()
                            .anyMatch(td -> host.equalsIgnoreCase(td) || host.endsWith("." + td));
                    if (!isTrusted) {
                        throw DavsException.withMessage(
                                ErrorCode.ERR_INT_02,
                                "Tên miền \"" + host + "\" không thuộc danh sách tên miền tin cậy ("
                                        + String.join(", ", TRUSTED_DOMAINS)
                                        + ") theo BUS-VIZ-12 & NFR-SEC-08.",
                                List.of()
                        );
                    }
                } catch (IllegalArgumentException e) {
                    throw DavsException.withMessage(
                            ErrorCode.ERR_INT_02,
                            "Định dạng URL hành động không hợp lệ (BUS-VIZ-12).",
                            List.of()
                    );
                }
            }
        }
    }
}
