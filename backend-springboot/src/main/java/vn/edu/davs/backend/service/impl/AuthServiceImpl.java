package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.IAuthDao;
import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dto.AcceptTermsRequest;
import vn.edu.davs.backend.dto.ActivateInviteRequest;
import vn.edu.davs.backend.dto.AuthTokenResponse;
import vn.edu.davs.backend.dto.AuthUserDto;
import vn.edu.davs.backend.dto.LoginRequest;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.common.exception.FieldErrorItem;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.enu.SettingKey;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.AuthService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.SettingsService;

@Service
public class AuthServiceImpl implements AuthService {


    /**
     * Dummy BCrypt hash used when email is unknown so login verification runs in constant time.
     */
    private static final String DUMMY_BCRYPT_HASH =
            "$2a$10$7EqJtq98hPqEX7fNZaFWoOHiH/6W4E1I4wG7k3yN8wV1H2u8W7l2K";

    private static final long DEFAULT_REFRESH_TTL_DAYS = 1L;

    private static final long REMEMBER_ME_REFRESH_TTL_DAYS = 30L;

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();


    private final IAuthDao authRepository;

    private final PasswordEncoder passwordEncoder;

    private final JwtService jwtService;

    private final SecurityProperties securityProperties;

    private final SettingsService settingsService;

    private final AuditService auditService;

    private final IUserCreationDao userCreationRepository;


    public AuthServiceImpl(
            IAuthDao authRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            SecurityProperties securityProperties,
            SettingsService settingsService,
            AuditService auditService
    ) {
        this(authRepository, passwordEncoder, jwtService, securityProperties, settingsService, auditService, null);
    }

    @Autowired
    public AuthServiceImpl(
            IAuthDao authRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            SecurityProperties securityProperties,
            SettingsService settingsService,
            AuditService auditService,
            IUserCreationDao userCreationRepository
    ) {
        this.authRepository = authRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.securityProperties = securityProperties;
        this.settingsService = settingsService;
        this.auditService = auditService;
        this.userCreationRepository = userCreationRepository;
    }


    @Transactional(noRollbackFor = DavsException.class)
    @Override
    public AuthSessionResult login(LoginRequest request, String clientIp) {
        Instant now = Instant.now();
        String email = request.email().trim();
        String normalizedIp = normalizeIp(clientIp);

        Optional<IAuthDao.LoginAttemptState> attemptState = authRepository.findLoginAttempt(email, normalizedIp);
        if (attemptState.isPresent()
                && attemptState.get().lockedUntil() != null
                && attemptState.get().lockedUntil().isAfter(now)) {
            Instant lockedUntil = attemptState.get().lockedUntil();
            auditService.log(AuditEvent.of("AUTH_LOGIN_LOCKED", "USER", email)
                    .withStates(null, Map.of("email", email, "lockedUntil", lockedUntil.toString())));
            throw lockedException(lockedUntil);
        }

        Optional<AuthUserRecord> userOpt = authRepository.findActiveUserByEmail(email);
        String hashToVerify = userOpt.map(AuthUserRecord::passwordHash).orElse(DUMMY_BCRYPT_HASH);
        boolean passwordMatches = passwordEncoder.matches(request.password(), hashToVerify);

        if (userOpt.isEmpty() || !passwordMatches) {
            int maxFailures = Math.max(1, settingsService.getInt(SettingKey.LOGIN_MAX_FAILURES));
            int lockMinutes = Math.max(1, settingsService.getInt(SettingKey.LOGIN_LOCK_MINUTES));
            IAuthDao.LoginAttemptState updated = authRepository.recordFailure(
                    email, normalizedIp, maxFailures, lockMinutes, now
            );
            if (updated.lockedUntil() != null) {
                auditService.log(AuditEvent.of("AUTH_LOGIN_LOCKED", "USER", email)
                        .withStates(null, Map.of(
                                "email", email,
                                "failedCount", updated.failedCount(),
                                "lockedUntil", updated.lockedUntil().toString()
                        )));
                throw lockedException(updated.lockedUntil());
            }
            auditService.log(AuditEvent.of("AUTH_LOGIN_FAILED", "USER", email)
                    .withStates(null, Map.of("email", email, "failedCount", updated.failedCount())));
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }

        AuthUserRecord user = userOpt.get();
        if (!isUserPermittedToLogin(user)) {
            auditService.log(AuditEvent.of("AUTH_LOGIN_DENIED", user.id(), user.email(), "USER", user.id().toString())
                    .withStates(null, Map.of("status", user.status(), "siteRole", user.siteRole().name())));
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }

        authRepository.clearLoginAttempts(email, normalizedIp);
        if (securityProperties.getMfa().isEnabled() && authRepository.isMfaEnabled(user.id())) {
            String mfaToken = jwtService.generateMfaChallengeToken(user.id(), user.email(), request.rememberMe());
            auditService.log(AuditEvent.of("AUTH_MFA_CHALLENGE", user.id(), user.email(), "USER", user.id().toString()));
            return new AuthSessionResult(
                    new AuthTokenResponse(
                            null,
                            0L,
                            !user.termsAccepted(),
                            user.mustChangePassword(),
                            user.toDto(),
                            true,
                            mfaToken
                    ),
                    null,
                    0L
            );
        }

        return issueSessionForUser(user, request.rememberMe(), now, "AUTH_LOGIN_SUCCESS");
    }

    @Override
    public AuthSessionResult issueSessionForUser(
            AuthUserRecord user,
            boolean rememberMe,
            Instant now,
            String auditAction
    ) {
        authRepository.markLoginTimestamps(user.id(), now);
        AuthTokenPair tokens = issueTokens(user, rememberMe, now);
        auditService.log(AuditEvent.of(auditAction, user.id(), user.email(), "USER", user.id().toString())
                .withStates(null, Map.of(
                        "rememberMe", rememberMe,
                        "requiresTermsAcceptance", !user.termsAccepted()
                )));
        return new AuthSessionResult(
                new AuthTokenResponse(
                        tokens.accessToken(),
                        tokens.accessTtlSeconds(),
                        !user.termsAccepted(),
                        user.mustChangePassword(),
                        user.toDto()
                ),
                tokens.rawRefreshToken(),
                tokens.refreshTtlSeconds()
        );
    }


    @Transactional
    @Override
    public AuthUserDto acceptTerms(UUID userId, AcceptTermsRequest request) {
        if (!request.accepted()) {
            throw new DavsException(ErrorCode.ERR_AUTH_02);
        }
        AuthUserRecord before = authRepository.findActiveUserById(userId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));
        if (!isUserPermittedToLogin(before)) {
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }

        Instant now = Instant.now();
        authRepository.acceptTermsAndActivate(userId, now);
        AuthUserRecord after = authRepository.findActiveUserById(userId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));

        auditService.log(AuditEvent.of("AUTH_TERMS_ACCEPTED", after.id(), after.email(), "USER", after.id().toString())
                .withStates(
                        Map.of("status", before.status(), "termsAccepted", before.termsAccepted()),
                        Map.of("status", after.status(), "termsAccepted", after.termsAccepted())
                ));
        return after.toDto();
    }


    @Transactional
    @Override
    public AuthUserDto activateInvite(ActivateInviteRequest request) {
        if (!request.acceptTerms()) {
            throw new DavsException(ErrorCode.ERR_AUTH_02);
        }
        if (userCreationRepository == null || request.token() == null || request.token().isBlank()) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }

        Instant now = Instant.now();
        String tokenHash = sha256Hex(request.token().trim());
        IUserCreationDao.InvitationRecord invitation = userCreationRepository.findInvitationByTokenHash(tokenHash)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));

        if (invitation.acceptedAt() != null || invitation.expiresAt().isBefore(now)) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        if ("DISABLED".equalsIgnoreCase(invitation.userStatus())
                || "LOCKED".equalsIgnoreCase(invitation.userStatus())) {
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }

        String encodedPassword = passwordEncoder.encode(request.password());
        userCreationRepository.activateUserFromInvitation(invitation.id(), invitation.userId(), encodedPassword, now);

        AuthUserRecord activated = authRepository.findActiveUserById(invitation.userId())
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));

        auditService.log(AuditEvent.of(
                        "AUTH_INVITE_ACTIVATED",
                        activated.id(),
                        activated.email(),
                        "USER",
                        activated.id().toString())
                .withStates(
                        Map.of("status", invitation.userStatus()),
                        Map.of("status", activated.status(), "termsAccepted", activated.termsAccepted())
                ));
        return activated.toDto();
    }


    @Transactional
    @Override
    public AuthSessionResult refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        Instant now = Instant.now();
        String tokenHash = sha256Hex(rawRefreshToken);
        IAuthDao.RefreshTokenRecord existing = authRepository.findRefreshToken(tokenHash)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));

        if (!existing.isActive(now)) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }

        AuthUserRecord user = authRepository.findActiveUserById(existing.userId())
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));
        if (!isUserPermittedToLogin(user)) {
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }

        authRepository.revokeRefreshToken(tokenHash, now);
        AuthTokenPair rotated = issueTokens(user, existing.rememberMe(), now);
        return new AuthSessionResult(
                new AuthTokenResponse(
                        rotated.accessToken(),
                        rotated.accessTtlSeconds(),
                        !user.termsAccepted(),
                        user.mustChangePassword(),
                        user.toDto()
                ),
                rotated.rawRefreshToken(),
                rotated.refreshTtlSeconds()
        );
    }


    @Transactional
    @Override
    public void logout(String rawRefreshToken, DavsUser principal) {
        Instant now = Instant.now();
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            authRepository.revokeRefreshToken(sha256Hex(rawRefreshToken), now);
        }
        if (principal != null) {
            auditService.log(AuditEvent.of(
                    "AUTH_LOGOUT",
                    principal.getId(),
                    principal.getEmail(),
                    "USER",
                    principal.getId().toString()
            ));
        }
    }


    @Transactional(readOnly = true)
    @Override
    public AuthUserDto getCurrentUser(UUID userId) {
        AuthUserRecord user = authRepository.findActiveUserById(userId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_AUTH_05));
        if (!isUserPermittedToLogin(user)) {
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }
        return user.toDto();
    }

    @Override
    public boolean isUserPermittedToLogin(AuthUserRecord user) {
        if ("DISABLED".equals(user.status())
                || "LOCKED".equals(user.status())
                || "UNINVITED".equals(user.status())) {
            return false;
        }
        return authRepository.hasValidLicensePool(user.siteRole());
    }


    private AuthTokenPair issueTokens(AuthUserRecord user, boolean rememberMe, Instant now) {
        DavsUser principal = DavsUser.of(user.id(), user.email(), user.fullName(), user.siteRole());
        String accessToken = jwtService.generateAccessToken(principal);
        long accessTtlSeconds = securityProperties.getAccessTokenTtlMinutes() * 60L;

        String rawRefreshToken = generateOpaqueToken();
        long refreshTtlDays = rememberMe ? REMEMBER_ME_REFRESH_TTL_DAYS : DEFAULT_REFRESH_TTL_DAYS;
        long refreshTtlSeconds = refreshTtlDays * 24L * 3600L;
        Instant refreshExpiresAt = now.plusSeconds(refreshTtlSeconds);

        authRepository.saveRefreshToken(
                user.id(),
                sha256Hex(rawRefreshToken),
                rememberMe,
                refreshExpiresAt,
                now
        );
        return new AuthTokenPair(accessToken, accessTtlSeconds, rawRefreshToken, refreshTtlSeconds);
    }


    private static DavsException lockedException(Instant lockedUntil) {
        return new DavsException(
                ErrorCode.ERR_AUTH_03,
                List.of(new FieldErrorItem("lockedUntil", lockedUntil.toString()))
        );
    }


    private static String normalizeIp(String clientIp) {
        if (clientIp == null || clientIp.isBlank()) {
            return "unknown";
        }
        String trimmed = clientIp.trim();
        return trimmed.length() > 64 ? trimmed.substring(0, 64) : trimmed;
    }


    private static String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }


    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }


    private record AuthTokenPair(
            String accessToken,
            long accessTtlSeconds,
            String rawRefreshToken,
            long refreshTtlSeconds
    ) {
    }
}
