package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.IUserCreationDao;
import vn.edu.davs.backend.dao.IUserManagementDao;
import vn.edu.davs.backend.dto.ActivationLinkResponse;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.PageResponse;
import vn.edu.davs.backend.dto.UserManagementDto;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.model.DavsUser;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.UserManagementService;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.NotificationService;

@Service
public class UserManagementServiceImpl implements UserManagementService {


    private static final int INVITATION_TTL_DAYS = 7;

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private static final Logger LOG = LoggerFactory.getLogger(UserManagementService.class);


    private final IUserManagementDao repository;

    private final IUserCreationDao creationRepository;

    private final NotificationService notificationService;

    private final AuditService auditService;

    private final String baseUrl;


    public UserManagementServiceImpl(
            IUserManagementDao repository,
            IUserCreationDao creationRepository,
            NotificationService notificationService,
            AuditService auditService
    ) {
        this(repository, creationRepository, notificationService, auditService, "http://localhost:3000");
    }

    @Autowired
    public UserManagementServiceImpl(
            IUserManagementDao repository,
            IUserCreationDao creationRepository,
            NotificationService notificationService,
            AuditService auditService,
            @Value("${davs.base-url:http://localhost:3000}") String baseUrl
    ) {
        this.repository = repository;
        this.creationRepository = creationRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.baseUrl = baseUrl;
    }


    @Transactional(readOnly = true)
    @Override
    public PageResponse<UserManagementDto> searchUsers(
            String q,
            String role,
            String group,
            String status,
            int page,
            int size
    ) {
        return repository.searchUsers(q, role, group, status, page, size);
    }


    @Transactional(readOnly = true)
    @Override
    public UserManagementDto getUser(UUID userId) {
        return repository.findUserById(userId)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_SHR_01, userId.toString()));
    }


    @Transactional
    @Override
    public UserManagementDto changeRole(UUID userId, SiteRole newRole, DavsUser actor) {
        UserManagementDto target = getUser(userId);
        SiteRole currentRole = target.siteRole();
        if (currentRole == newRole) {
            return target;
        }

        // BUS-USR-05: Site must retain at least 1 active SITE_ADMIN
        if (currentRole == SiteRole.SITE_ADMIN
                && "ACTIVE".equalsIgnoreCase(target.status())
                && newRole != SiteRole.SITE_ADMIN
                && repository.countActiveSiteAdmins() <= 1) {
            throw new DavsException(ErrorCode.ERR_USR_LAST_ADMIN);
        }

        // [3b] BUS-USR-04: Cannot downgrade Creator/Admin to Explorer/Viewer if user owns active content
        if (currentRole.isAtLeast(SiteRole.CREATOR)
                && !newRole.isAtLeast(SiteRole.CREATOR)
                && target.ownedResourcesCount() > 0) {
            throw new DavsException(ErrorCode.ERR_USR_06);
        }

        // [3a] BUS-USR-01: Reserve license in new role pool if user is not DISABLED
        boolean consumesLicense = !"DISABLED".equalsIgnoreCase(target.status());
        if (consumesLicense) {
            if (!repository.reserveLicense(newRole, 1)) {
                throw new DavsException(ErrorCode.ERR_USR_04, newRole.name());
            }
            repository.releaseLicense(currentRole, 1);
        }

        repository.updateUserRole(userId, newRole);
        repository.revokeAllRefreshTokens(userId);
        UserManagementDto updated = getUser(userId);

        auditService.log(AuditEvent.of("USER_ROLE_CHANGE", actor.getId(), actor.getEmail(), "USER", userId.toString())
                .withStates(
                        Map.of("siteRole", currentRole.name()),
                        Map.of("siteRole", newRole.name())
                ));
        return updated;
    }


    @Transactional
    @Override
    public List<UserManagementDto> batchChangeRole(List<UUID> userIds, SiteRole newRole, DavsUser actor) {
        List<UserManagementDto> results = new ArrayList<>();
        for (UUID userId : userIds) {
            results.add(changeRole(userId, newRole, actor));
        }
        return results;
    }


    @Transactional
    @Override
    public UserManagementDto deactivateUser(UUID userId, DavsUser actor) {
        UserManagementDto target = getUser(userId);
        if ("DISABLED".equalsIgnoreCase(target.status())) {
            return target;
        }

        // BUS-USR-05: Cannot deactivate the last active SITE_ADMIN
        if (target.siteRole() == SiteRole.SITE_ADMIN
                && "ACTIVE".equalsIgnoreCase(target.status())
                && repository.countActiveSiteAdmins() <= 1) {
            throw new DavsException(ErrorCode.ERR_USR_LAST_ADMIN);
        }

        repository.updateUserStatus(userId, "DISABLED");
        repository.revokeAllRefreshTokens(userId);
        repository.releaseLicense(target.siteRole(), 1);

        UserManagementDto updated = getUser(userId);
        auditService.log(AuditEvent.of("USER_DEACTIVATE", actor.getId(), actor.getEmail(), "USER", userId.toString())
                .withStates(
                        Map.of("status", target.status()),
                        Map.of("status", "DISABLED")
                ));
        return updated;
    }


    @Transactional
    @Override
    public UserManagementDto activateUser(UUID userId, DavsUser actor) {
        UserManagementDto target = getUser(userId);
        if ("ACTIVE".equalsIgnoreCase(target.status())) {
            return target;
        }

        if ("DISABLED".equalsIgnoreCase(target.status())) {
            if (!repository.reserveLicense(target.siteRole(), 1)) {
                throw new DavsException(ErrorCode.ERR_USR_04, target.siteRole().name());
            }
        }

        repository.updateUserStatus(userId, "ACTIVE");
        UserManagementDto updated = getUser(userId);
        auditService.log(AuditEvent.of("USER_ACTIVATE", actor.getId(), actor.getEmail(), "USER", userId.toString())
                .withStates(
                        Map.of("status", target.status()),
                        Map.of("status", "ACTIVE")
                ));
        return updated;
    }


    @Transactional
    @Override
    public UserManagementDto resendInvite(UUID userId, DavsUser actor) {
        UserManagementDto target = getUser(userId);
        String rawInviteToken = generateOpaqueToken();
        Instant expiresAt = Instant.now().plus(INVITATION_TTL_DAYS, ChronoUnit.DAYS);
        creationRepository.insertInvitation(userId, sha256Hex(rawInviteToken), expiresAt, actor.getId());
        String activationLink = buildActivationLink(rawInviteToken);

        String nextStatus = target.status();
        try {
            notificationService.send(
                    EmailTemplate.INVITE,
                    target.email(),
                    Map.of(
                            "email", target.email(),
                            "role", target.siteRole().name(),
                            "inviteToken", rawInviteToken,
                            "inviteUrl", activationLink,
                            "expiresDays", INVITATION_TTL_DAYS
                    )
            );
            if ("UNINVITED".equalsIgnoreCase(target.status()) || "PENDING".equalsIgnoreCase(target.status())) {
                nextStatus = "PENDING";
                repository.updateUserStatus(userId, "PENDING");
            }
        } catch (Exception ex) {
            LOG.warn("Failed to resend invite email to {}: {}", target.email(), ex.getMessage());
            if ("PENDING".equalsIgnoreCase(target.status()) || "UNINVITED".equalsIgnoreCase(target.status())) {
                nextStatus = "UNINVITED";
                repository.updateUserStatus(userId, "UNINVITED");
            }
        }

        UserManagementDto updated = getUser(userId);
        auditService.log(AuditEvent.of("USER_RESEND_INVITE", actor.getId(), actor.getEmail(), "USER", userId.toString())
                .withStates(
                        Map.of("status", target.status()),
                        Map.of("status", nextStatus)
                ));
        return updated;
    }

    @Transactional
    @Override
    public ActivationLinkResponse generateActivationLink(UUID userId, DavsUser actor) {
        UserManagementDto target = getUser(userId);
        if ("DISABLED".equalsIgnoreCase(target.status()) || "LOCKED".equalsIgnoreCase(target.status())) {
            throw new DavsException(ErrorCode.ERR_AUTH_04);
        }
        String rawInviteToken = generateOpaqueToken();
        Instant expiresAt = Instant.now().plus(INVITATION_TTL_DAYS, ChronoUnit.DAYS);
        creationRepository.insertInvitation(userId, sha256Hex(rawInviteToken), expiresAt, actor.getId());
        String activationLink = buildActivationLink(rawInviteToken);

        auditService.log(AuditEvent.of("USER_ACTIVATION_LINK_GENERATED", actor.getId(), actor.getEmail(),
                        "USER", userId.toString())
                .withStates(null, Map.of("status", target.status(), "expiresAt", expiresAt.toString())));

        return new ActivationLinkResponse(
                target.id(),
                target.email(),
                target.status(),
                activationLink,
                expiresAt
        );
    }

    private String buildActivationLink(String rawInviteToken) {
        String normalizedBase = (baseUrl == null || baseUrl.isBlank())
                ? "http://localhost:3000"
                : baseUrl.trim().replaceAll("/+$", "");
        return normalizedBase + "/activate?token=" + rawInviteToken;
    }


    @Transactional
    @Override
    public void deleteUser(UUID userId, UUID newOwnerId, DavsUser actor) {
        UserManagementDto target = getUser(userId);

        // BUS-USR-05: Cannot delete the last active SITE_ADMIN
        if (target.siteRole() == SiteRole.SITE_ADMIN
                && "ACTIVE".equalsIgnoreCase(target.status())
                && repository.countActiveSiteAdmins() <= 1) {
            throw new DavsException(ErrorCode.ERR_USR_LAST_ADMIN);
        }

        int ownedCount = repository.countOwnedResources(userId);
        if (ownedCount > 0) {
            if (newOwnerId == null || newOwnerId.equals(userId)) {
                throw new DavsException(ErrorCode.ERR_USR_05);
            }
            UserManagementDto newOwner = repository.findUserById(newOwnerId)
                    .orElseThrow(() -> new DavsException(ErrorCode.ERR_USR_05));
            if ("DISABLED".equalsIgnoreCase(newOwner.status())) {
                throw new DavsException(ErrorCode.ERR_USR_05);
            }
            if (!newOwner.siteRole().isAtLeast(SiteRole.CREATOR)) {
                throw new DavsException(ErrorCode.ERR_USR_06);
            }
            repository.transferOwnership(userId, newOwnerId);
        } else if (newOwnerId != null && !newOwnerId.equals(userId)) {
            UserManagementDto newOwner = repository.findUserById(newOwnerId)
                    .orElseThrow(() -> new DavsException(ErrorCode.ERR_USR_05));
            if (!newOwner.siteRole().isAtLeast(SiteRole.CREATOR)) {
                throw new DavsException(ErrorCode.ERR_USR_06);
            }
            repository.transferOwnership(userId, newOwnerId);
        }

        if (!"DISABLED".equalsIgnoreCase(target.status())) {
            repository.releaseLicense(target.siteRole(), 1);
        }
        repository.softDeleteUser(userId);

        auditService.log(AuditEvent.of("USER_DELETE", actor.getId(), actor.getEmail(), "USER", userId.toString())
                .withStates(
                        Map.of(
                                "email", target.email(),
                                "siteRole", target.siteRole().name(),
                                "ownedResourcesCount", ownedCount
                        ),
                        newOwnerId != null ? Map.of("newOwnerId", newOwnerId.toString()) : Map.of("deleted", true)
                ));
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
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
