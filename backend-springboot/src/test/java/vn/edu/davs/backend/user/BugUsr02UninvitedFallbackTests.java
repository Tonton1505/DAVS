package vn.edu.davs.backend.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import vn.edu.davs.backend.config.SecurityProperties;
import vn.edu.davs.backend.dao.JdbcAuthRepository;
import vn.edu.davs.backend.dao.JdbcUserCreationRepository;
import vn.edu.davs.backend.dao.JdbcUserManagementRepository;
import vn.edu.davs.backend.dto.CreateUsersRequest;
import vn.edu.davs.backend.dto.CreateUsersResponse;
import vn.edu.davs.backend.dto.LoginRequest;
import vn.edu.davs.backend.dto.TempPasswordResponse;
import vn.edu.davs.backend.dto.UserInviteResponse;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.AuthMethod;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SettingKey;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.exception.DavsException;
import vn.edu.davs.backend.model.AuthUserRecord;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.security.JwtService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.AuthService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.UserCreationService;
import vn.edu.davs.backend.service.UserManagementService;

/**
 * Reproduces and verifies BUG-USR-02: UNINVITED fallback activation link, resend-invite fallback,
 * one-time temporary password issuance, and ERR-AUTH-06 on used/expired activation tokens.
 */
class BugUsr02UninvitedFallbackTests {

    private static final String TARGET_EMAIL = "viewer.e2e@davs.local";

    private JdbcUserCreationRepository creationRepo;
    private JdbcUserManagementRepository managementRepo;
    private JdbcAuthRepository authRepo;
    private NotificationService notificationService;
    private PasswordEncoder passwordEncoder;
    private UserCreationService userCreationService;
    private UserManagementService userManagementService;
    private AuthService authService;

    private DavsUser admin;
    private Map<UUID, StoredUser> users;
    private Map<String, StoredInvite> invitesByHash;

    @BeforeEach
    void setUp() {
        creationRepo = mock(JdbcUserCreationRepository.class);
        managementRepo = mock(JdbcUserManagementRepository.class);
        authRepo = mock(JdbcAuthRepository.class);
        notificationService = mock(NotificationService.class);
        AuditService auditService = mock(AuditService.class);
        SettingsService settingsService = mock(SettingsService.class);
        JobQueueService jobQueueService = mock(JobQueueService.class);

        when(settingsService.getInt(SettingKey.LOGIN_MAX_FAILURES)).thenReturn(5);
        when(settingsService.getInt(SettingKey.LOGIN_LOCK_MINUTES)).thenReturn(15);

        passwordEncoder = new BCryptPasswordEncoder();
        SecurityProperties props = new SecurityProperties();
        props.setJwtSecret("dGVzdC1qd3Qtc2VjcmV0LWtleS1mb3ItYnVnLXVzci0wMi1tdXN0LWJlLWxvbmc=");
        JwtService jwtService = new JwtService(props);

        users = new ConcurrentHashMap<>();
        invitesByHash = new ConcurrentHashMap<>();
        admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Admin", SiteRole.SITE_ADMIN);

        // Simulate SMTP failure in production (e.g. Render without SMTP config)
        doThrow(new MailSendException("Connection refused: SMTP unavailable"))
                .when(notificationService)
                .send(eq(EmailTemplate.INVITE), anyString(), any());

        when(creationRepo.existsActiveEmail(anyString())).thenAnswer(inv -> {
            String email = inv.getArgument(0);
            return users.values().stream().anyMatch(u -> u.email.equalsIgnoreCase(email));
        });
        when(creationRepo.reserveLicenses(any(), anyInt())).thenReturn(true);
        when(creationRepo.insertInvitedUser(anyString(), anyString(), any(), any(), any(), any()))
                .thenAnswer(inv -> {
                    UUID id = UUID.randomUUID();
                    users.put(id, new StoredUser(
                            id, inv.getArgument(0), inv.getArgument(1), inv.getArgument(4), "PENDING", true));
                    return id;
                });
        doAnswer(inv -> {
            StoredUser user = users.get(inv.getArgument(0));
            if (user != null) {
                user.status = inv.getArgument(1);
            }
            return null;
        }).when(creationRepo).updateUserStatus(any(UUID.class), anyString());
        doAnswer(inv -> {
            UUID userId = inv.getArgument(0);
            String tokenHash = inv.getArgument(1);
            Instant expiresAt = inv.getArgument(2);
            // Invalidate previous unaccepted tokens for same user
            invitesByHash.values().stream()
                    .filter(rec -> rec.userId.equals(userId) && rec.acceptedAt == null)
                    .forEach(rec -> rec.expiresAt = Instant.now().minusSeconds(1));
            invitesByHash.put(tokenHash, new StoredInvite(UUID.randomUUID(), userId, expiresAt));
            return null;
        }).when(creationRepo).insertInvitation(any(UUID.class), anyString(), any(Instant.class), any(UUID.class));

        when(managementRepo.findUserById(any(UUID.class))).thenAnswer(inv -> {
            StoredUser u = users.get(inv.getArgument(0));
            if (u == null) {
                return Optional.empty();
            }
            return Optional.of(new UserManagementDto(
                    u.id, u.email, "Viewer E2E", u.role, "LOCAL", u.status, List.of(), null, 0, Instant.now()));
        });
        doAnswer(inv -> {
            StoredUser user = users.get(inv.getArgument(0));
            if (user != null) {
                user.status = inv.getArgument(1);
            }
            return null;
        }).when(managementRepo).updateUserStatus(any(UUID.class), anyString());
        doAnswer(inv -> {
            StoredUser user = users.get(inv.getArgument(0));
            if (user != null) {
                user.passwordHash = inv.getArgument(1);
                user.mustChangePassword = true;
                if (SetStatusHelpers.isUnactivated(user.status)) {
                    user.status = "ACTIVE";
                }
            }
            return null;
        }).when(managementRepo).setTemporaryPassword(any(UUID.class), anyString());
        doAnswer(inv -> {
            UUID userId = inv.getArgument(0);
            invitesByHash.values().stream()
                    .filter(rec -> rec.userId.equals(userId) && rec.acceptedAt == null)
                    .forEach(rec -> rec.expiresAt = Instant.now().minusSeconds(1));
            return null;
        }).when(managementRepo).invalidatePendingInvitations(any(UUID.class));

        when(authRepo.hasValidLicensePool(any())).thenReturn(true);
        when(authRepo.findValidInvitationByTokenHash(anyString(), any(Instant.class))).thenAnswer(inv -> {
            String tokenHash = inv.getArgument(0);
            Instant now = inv.getArgument(1);
            StoredInvite invite = invitesByHash.get(tokenHash);
            if (invite == null || invite.acceptedAt != null || !invite.expiresAt.isAfter(now)) {
                return Optional.empty();
            }
            return Optional.of(new JdbcAuthRepository.InvitationRecord(invite.id, invite.userId, invite.expiresAt));
        });
        doAnswer(inv -> {
            UUID inviteId = inv.getArgument(0);
            Instant now = inv.getArgument(1);
            invitesByHash.values().stream()
                    .filter(rec -> rec.id.equals(inviteId))
                    .forEach(rec -> rec.acceptedAt = now);
            return null;
        }).when(authRepo).markInvitationAccepted(any(UUID.class), any(Instant.class));
        when(authRepo.findActiveUserById(any(UUID.class))).thenAnswer(inv -> Optional.ofNullable(users.get(inv.getArgument(0)))
                .map(StoredUser::toAuthRecord));
        when(authRepo.findActiveUserByEmail(anyString())).thenAnswer(inv -> {
            String email = inv.getArgument(0);
            return users.values().stream()
                    .filter(u -> u.email.equalsIgnoreCase(email))
                    .findFirst()
                    .map(StoredUser::toAuthRecord);
        });
        doAnswer(inv -> {
            StoredUser user = users.get(inv.getArgument(0));
            if (user != null) {
                user.passwordHash = inv.getArgument(1);
                user.mustChangePassword = false;
                if (SetStatusHelpers.isUnactivated(user.status)) {
                    user.status = "ACTIVE";
                }
            }
            return null;
        }).when(authRepo).updatePasswordAndActivate(any(UUID.class), anyString(), any(Instant.class));

        userCreationService = new UserCreationService(
                creationRepo, passwordEncoder, notificationService, auditService, settingsService, jobQueueService);
        userManagementService = new UserManagementService(
                managementRepo, creationRepo, notificationService, auditService, passwordEncoder);
        authService = new AuthService(authRepo, passwordEncoder, jwtService, props, settingsService, auditService);
    }

    @Test
    void smtpFailureReturnsFallbackActivationLinkAndAcceptInviteActivatesUserOnce() {
        CreateUsersResponse createdRes = userCreationService.createUsers(
                new CreateUsersRequest(AuthMethod.LOCAL, List.of(TARGET_EMAIL), SiteRole.VIEWER),
                admin
        );

        assertThat(createdRes.createdCount()).isEqualTo(1);
        assertThat(createdRes.uninvitedCount()).isEqualTo(1);
        CreateUsersResponse.CreatedUserItem item = createdRes.created().get(0);
        assertThat(item.status()).isEqualTo("UNINVITED");
        assertThat(item.activationUrl()).contains("/accept-invite?token=");
        assertThat(item.activationExpiresAt()).isAfter(Instant.now().plusSeconds(70 * 3600L));

        String rawToken = item.activationUrl().substring(item.activationUrl().indexOf("token=") + 6);

        // User opens fallback activation link and sets password -> UNINVITED -> ACTIVE
        var activatedSession = authService.acceptInvite(rawToken, "StrongPass@2026");
        assertThat(activatedSession.response().accessToken()).isNotBlank();
        assertThat(users.get(item.id()).status).isEqualTo("ACTIVE");

        // User can now log in normally with chosen password
        var loginRes = authService.login(new LoginRequest(TARGET_EMAIL, "StrongPass@2026", false), "127.0.0.1");
        assertThat(loginRes.response().accessToken()).isNotBlank();

        // One-time token reuse is rejected with ERR-AUTH-06
        assertThatThrownBy(() -> authService.acceptInvite(rawToken, "AnotherPass@2026"))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_AUTH_06);
    }

    @Test
    void expiredOrUnknownActivationTokenRejectedWithErrAuth06() {
        assertThatThrownBy(() -> authService.acceptInvite("invalid-or-expired-token", "StrongPass@2026"))
                .isInstanceOf(DavsException.class)
                .satisfies(ex -> {
                    DavsException dex = (DavsException) ex;
                    assertThat(dex.getErrorCode()).isEqualTo(ErrorCode.ERR_AUTH_06);
                    assertThat(dex.getMessage()).contains("không hợp lệ");
                });
    }

    @Test
    void resendInviteFallbackAndIssueTempPasswordEnableLogin() {
        CreateUsersResponse createdRes = userCreationService.createUsers(
                new CreateUsersRequest(AuthMethod.LOCAL, List.of(TARGET_EMAIL), SiteRole.VIEWER),
                admin
        );
        UUID userId = createdRes.created().get(0).id();
        String firstUrl = createdRes.created().get(0).activationUrl();
        String firstToken = firstUrl.substring(firstUrl.indexOf("token=") + 6);

        // Resend invite while SMTP is down -> invalidates old token and returns fresh fallback URL
        UserInviteResponse resent = userManagementService.resendInvite(userId, admin);
        assertThat(resent.emailSent()).isFalse();
        assertThat(resent.status()).isEqualTo("UNINVITED");
        assertThat(resent.activationUrl()).contains("/accept-invite?token=");
        assertThat(resent.activationUrl()).isNotEqualTo(firstUrl);

        assertThatThrownBy(() -> authService.acceptInvite(firstToken, "StrongPass@2026"))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_AUTH_06);

        // Admin issues one-time temporary password -> user becomes ACTIVE with mustChangePassword=true
        AtomicReference<String> issuedPassword = new AtomicReference<>();
        TempPasswordResponse tempRes = userManagementService.issueTemporaryPassword(userId, admin);
        issuedPassword.set(tempRes.temporaryPassword());
        assertThat(tempRes.status()).isEqualTo("ACTIVE");
        assertThat(tempRes.mustChangePassword()).isTrue();
        assertThat(tempRes.temporaryPassword()).hasSizeGreaterThanOrEqualTo(12);
        verify(managementRepo).revokeAllRefreshTokens(userId);
        verify(managementRepo).invalidatePendingInvitations(userId);

        var loginRes = authService.login(new LoginRequest(TARGET_EMAIL, issuedPassword.get(), false), "127.0.0.1");
        assertThat(loginRes.response().accessToken()).isNotBlank();
        assertThat(loginRes.response().mustChangePassword()).isTrue();
    }

    private static final class SetStatusHelpers {
        private static boolean isUnactivated(String status) {
            return "UNINVITED".equals(status) || "PENDING".equals(status);
        }
    }

    private static final class StoredUser {
        final UUID id;
        final String email;
        String passwordHash;
        final SiteRole role;
        String status;
        boolean mustChangePassword;

        StoredUser(UUID id, String email, String passwordHash, SiteRole role, String status, boolean mustChangePassword) {
            this.id = id;
            this.email = email;
            this.passwordHash = passwordHash;
            this.role = role;
            this.status = status;
            this.mustChangePassword = mustChangePassword;
        }

        AuthUserRecord toAuthRecord() {
            return new AuthUserRecord(
                    id, email, passwordHash, "Viewer E2E", role, status, mustChangePassword, Instant.now());
        }
    }

    private static final class StoredInvite {
        final UUID id;
        final UUID userId;
        Instant expiresAt;
        Instant acceptedAt;

        StoredInvite(UUID id, UUID userId, Instant expiresAt) {
            this.id = id;
            this.userId = userId;
            this.expiresAt = expiresAt;
        }
    }
}
