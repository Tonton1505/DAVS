package vn.edu.davs.backend.security;

import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.security.UserActivityService.UserSessionSnapshot;
import vn.edu.davs.backend.service.SettingsService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Enforces live account validity, role consistency, pending-terms/MFA onboarding guards,
 * and configurable idle session timeout on authenticated requests.
 */
@Component
public class LastActivityFilter extends OncePerRequestFilter {

    private static final long TOUCH_THROTTLE_SECONDS = 60L;

    private final SettingsService settingsService;
    private final UserActivityService userActivityService;
    private final SecurityErrorResponseWriter errorResponseWriter;
    private final SecurityProperties securityProperties;
    private final Clock clock;

    public LastActivityFilter(
            SettingsService settingsService,
            UserActivityService userActivityService,
            SecurityErrorResponseWriter errorResponseWriter
    ) {
        this(settingsService, userActivityService, errorResponseWriter, null, Clock.systemUTC());
    }

    public LastActivityFilter(
            SettingsService settingsService,
            UserActivityService userActivityService,
            SecurityErrorResponseWriter errorResponseWriter,
            Clock clock
    ) {
        this(settingsService, userActivityService, errorResponseWriter, null, clock);
    }

    @Autowired
    public LastActivityFilter(
            SettingsService settingsService,
            UserActivityService userActivityService,
            SecurityErrorResponseWriter errorResponseWriter,
            SecurityProperties securityProperties
    ) {
        this(settingsService, userActivityService, errorResponseWriter, securityProperties, Clock.systemUTC());
    }

    public LastActivityFilter(
            SettingsService settingsService,
            UserActivityService userActivityService,
            SecurityErrorResponseWriter errorResponseWriter,
            SecurityProperties securityProperties,
            Clock clock
    ) {
        this.settingsService = settingsService;
        this.userActivityService = userActivityService;
        this.errorResponseWriter = errorResponseWriter;
        this.securityProperties = securityProperties;
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null
                && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof DavsUser user) {

            Optional<UserSessionSnapshot> snapshotOpt = userActivityService.findSessionSnapshot(user.getId());
            if (snapshotOpt.isEmpty()) {
                // Fail-closed: soft-deleted user or missing snapshot must not retain API access
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_05);
                return;
            }

            UserSessionSnapshot snapshot = snapshotOpt.get();
            if ("DISABLED".equalsIgnoreCase(snapshot.status())
                    || "LOCKED".equalsIgnoreCase(snapshot.status())
                    || "UNINVITED".equalsIgnoreCase(snapshot.status())) {
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_05);
                return;
            }

            if (snapshot.siteRole() != null && snapshot.siteRole() != user.getSiteRole()) {
                // Role changed since token issuance -> force re-auth/refresh to obtain fresh claims
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_05);
                return;
            }

            String requestUri = request.getRequestURI() != null ? request.getRequestURI() : "";
            if ("PENDING".equalsIgnoreCase(snapshot.status()) && !isPendingAllowedPath(requestUri)) {
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_04);
                return;
            }

            if (securityProperties != null
                    && securityProperties.getMfa().isEnabled()
                    && securityProperties.getMfa().isRequired()
                    && Boolean.FALSE.equals(snapshot.mfaEnabled())
                    && !isMfaOnboardingAllowedPath(requestUri)) {
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_04);
                return;
            }

            Instant now = clock.instant();
            Duration sessionTimeout = settingsService.getSessionTimeout();
            Instant lastActivity = snapshot.lastActivityAt();

            if (lastActivity != null && lastActivity.plus(sessionTimeout).isBefore(now)) {
                SecurityContextHolder.clearContext();
                errorResponseWriter.writeError(request, response, ErrorCode.ERR_AUTH_05);
                return;
            }

            if (lastActivity == null || lastActivity.plusSeconds(TOUCH_THROTTLE_SECONDS).isBefore(now)) {
                userActivityService.touchLastActivity(user.getId(), now);
            }
        }

        filterChain.doFilter(request, response);
    }

    private static boolean isPendingAllowedPath(String uri) {
        return uri.equals("/api/v1/auth/accept-terms")
                || uri.equals("/api/v1/auth/logout")
                || uri.equals("/api/v1/auth/me")
                || uri.equals("/api/v1/auth/change-password")
                || uri.startsWith("/api/v1/auth/mfa/");
    }

    private static boolean isMfaOnboardingAllowedPath(String uri) {
        return uri.startsWith("/api/v1/auth/mfa/")
                || uri.equals("/api/v1/auth/logout")
                || uri.equals("/api/v1/auth/me")
                || uri.equals("/api/v1/auth/accept-terms")
                || uri.equals("/api/v1/auth/change-password");
    }
}
