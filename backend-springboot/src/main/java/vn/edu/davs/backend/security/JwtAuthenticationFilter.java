package vn.edu.davs.backend.security;

import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.ConnectedAppService;

import vn.edu.davs.backend.exception.DavsException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Extracts and validates the {@code Authorization: Bearer <jwt>} or Connected App token on every request.
 */
@Slf4j
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";
    private static final String CONNECTED_APP_TOKEN_PREFIX = "davs_jwt_";

    private final JwtService jwtService;
    private final ObjectProvider<ConnectedAppService> connectedAppServiceProvider;

    public JwtAuthenticationFilter(JwtService jwtService) {
        this(jwtService, null);
    }

    @Autowired
    public JwtAuthenticationFilter(
            JwtService jwtService,
            ObjectProvider<ConnectedAppService> connectedAppServiceProvider
    ) {
        this.jwtService = jwtService;
        this.connectedAppServiceProvider = connectedAppServiceProvider;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(BEARER_PREFIX.length()).trim();
        try {
            DavsUser user = null;
            if (token.startsWith(CONNECTED_APP_TOKEN_PREFIX)) {
                ConnectedAppService connectedAppService = connectedAppServiceProvider != null
                        ? connectedAppServiceProvider.getIfAvailable()
                        : null;
                if (connectedAppService != null) {
                    user = connectedAppService.resolveUserFromAppToken(token).orElse(null);
                }
                if (user == null) {
                    SecurityContextHolder.clearContext();
                }
            } else {
                user = jwtService.parseAndValidateAccessToken(token);
            }
            if (user != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                        user,
                        null,
                        user.getAuthorities()
                );
                auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        } catch (DavsException ex) {
            log.debug("JWT validation failed: {}", ex.getMessage());
            SecurityContextHolder.clearContext();
        }

        filterChain.doFilter(request, response);
    }
}
