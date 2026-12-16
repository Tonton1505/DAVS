package vn.edu.davs.backend.share;


import vn.edu.davs.backend.service.impl.ShareServiceImpl;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import vn.edu.davs.backend.dto.DirectoryItemDto;
import vn.edu.davs.backend.dto.ShareRequest;
import vn.edu.davs.backend.dto.ShareResponse;
import vn.edu.davs.backend.enu.EmailTemplate;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ShareService;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

class ShareServiceTests {

    private JdbcTemplate jdbcTemplate;
    private PermissionService permissionService;
    private NotificationService notificationService;
    private AuditService auditService;
    private ShareService shareService;

    private DavsUser creatorUser;
    private DavsUser viewerUser;

    @BeforeEach
    void setUp() {
        jdbcTemplate = mock(JdbcTemplate.class);
        permissionService = mock(PermissionService.class);
        notificationService = mock(NotificationService.class);
        auditService = mock(AuditService.class);
        shareService = new ShareServiceImpl(jdbcTemplate, permissionService, notificationService, auditService);

        creatorUser = DavsUser.of(
                UUID.randomUUID(),
                "creator@congty.vn",
                "Creator User",
                SiteRole.CREATOR
        );

        viewerUser = DavsUser.of(
                UUID.randomUUID(),
                "viewer@congty.vn",
                "Viewer User",
                SiteRole.VIEWER
        );
    }

    @Test
    void testShareSuccess() {
        UUID resId = UUID.randomUUID();
        UUID recipientUserId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), eq("colleague@congty.vn"), eq("colleague@congty.vn")))
                .thenReturn(Map.of(
                        "id", recipientUserId,
                        "email", "colleague@congty.vn",
                        "full_name", "Colleague User"
                ));
        when(jdbcTemplate.queryForObject(anyString(), eq(String.class), eq(resId)))
                .thenReturn("Báo cáo tháng");

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                List.of("colleague@congty.vn"),
                "VIEW",
                "Mời bạn xem",
                true
        );

        ShareResponse res = shareService.shareContent(req, creatorUser);

        assertNotNull(res);
        assertTrue(res.success());
        assertEquals(1, res.sharedCount());
        assertNotNull(res.shareLink());
        assertNotNull(res.embedCode());
        verify(notificationService).sendAsync(eq(EmailTemplate.SHARE), eq("colleague@congty.vn"), any());
        verify(auditService).log(any());
    }

    @Test
    void testShareRecipientNotFoundThrowsError() {
        UUID resId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), any(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));
        when(jdbcTemplate.queryForMap(anyString(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                List.of("unknown_user"),
                "VIEW",
                "Mời bạn xem",
                false
        );

        DavsException ex = assertThrows(DavsException.class, () ->
                shareService.shareContent(req, creatorUser)
        );
        assertEquals(ErrorCode.ERR_SHR_01, ex.getErrorCode());
    }

    @Test
    void testShareExternalRecipientThrowsForbidden() {
        UUID resId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), any(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));
        when(jdbcTemplate.queryForMap(anyString(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                List.of("outsider@gmail.com"),
                "VIEW",
                "Mời bạn xem",
                false
        );

        // ERR-SHR-02: external policy forbids sharing
        DavsException ex = assertThrows(DavsException.class, () ->
                shareService.shareContent(req, creatorUser)
        );
        assertEquals(ErrorCode.ERR_SHR_02, ex.getErrorCode());
    }

    @Test
    void testViewerCannotGrantEditPermission() {
        UUID resId = UUID.randomUUID();

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                List.of("colleague@congty.vn"),
                "EDIT", // Viewer trying to grant EDIT (BUS-SHR-06)
                "Mời chỉnh sửa",
                false
        );

        DavsException ex = assertThrows(DavsException.class, () ->
                shareService.shareContent(req, viewerUser)
        );
        assertEquals(ErrorCode.ERR_PRJ_03, ex.getErrorCode());
    }

    @Test
    void testMaxRecipientsExceededThrowsException() {
        UUID resId = UUID.randomUUID();
        List<String> largeList = new ArrayList<>();
        for (int i = 0; i < 105; i++) {
            largeList.add("user" + i + "@congty.vn");
        }

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                largeList,
                "VIEW",
                null,
                false
        );

        // BUS-SHR-07: max 100 recipients
        assertThrows(IllegalArgumentException.class, () ->
                shareService.shareContent(req, creatorUser)
        );
    }

    @Test
    void testShareInternalDavsLocalRecipientSucceeds() {
        UUID resId = UUID.randomUUID();
        UUID recipientUserId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), eq("viewer@davs.local"), eq("viewer@davs.local")))
                .thenReturn(Map.of(
                        "id", recipientUserId,
                        "email", "viewer@davs.local",
                        "full_name", "Demo Viewer"
                ));

        ShareRequest req = new ShareRequest(
                "DASHBOARD",
                resId,
                List.of("viewer@davs.local"),
                "VIEW",
                "Mời bạn xem",
                false
        );

        ShareResponse res = shareService.shareContent(req, creatorUser);

        assertNotNull(res);
        assertTrue(res.success());
        assertEquals(1, res.sharedCount());
        assertEquals(List.of("viewer@davs.local"), res.recipients());
        verify(auditService).log(any());
    }

    @Test
    void testSearchDirectoryMarksDavsLocalInternalAndGmailExternal() {
        UUID internalId = UUID.randomUUID();
        UUID externalId = UUID.randomUUID();

        when(jdbcTemplate.queryForList(anyString(), eq("%@%"), eq("%@%")))
                .thenReturn(List.of(
                        Map.of("id", internalId, "email", "viewer@davs.local", "full_name", "Demo Viewer"),
                        Map.of("id", externalId, "email", "outsider@gmail.com", "full_name", "Outsider")
                ));
        when(jdbcTemplate.queryForList(anyString(), eq("%@%")))
                .thenReturn(List.of());

        List<DirectoryItemDto> items = shareService.searchDirectory("@", creatorUser);

        assertEquals(2, items.size());
        assertEquals("viewer@davs.local", items.get(0).email());
        assertFalse(items.get(0).isExternal());
        assertEquals("outsider@gmail.com", items.get(1).email());
        assertTrue(items.get(1).isExternal());
    }

    @Test
    void testShareSpoofedInternalSuffixThrowsForbidden() {
        UUID resId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), any(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));
        when(jdbcTemplate.queryForMap(anyString(), any()))
                .thenThrow(new EmptyResultDataAccessException(1));

        ShareRequest req = new ShareRequest(
                "WORKBOOK",
                resId,
                List.of("spoof@fakedavs.local"),
                "VIEW",
                "Mời bạn xem",
                false
        );

        DavsException ex = assertThrows(DavsException.class, () ->
                shareService.shareContent(req, creatorUser)
        );
        assertEquals(ErrorCode.ERR_SHR_02, ex.getErrorCode());
    }

    @Test
    void testShareToGroupRecordsGroupShareAndGrantsGroupPermissionRule() {
        UUID resId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), eq("All Users"), eq("All Users")))
                .thenThrow(new EmptyResultDataAccessException(1));
        when(jdbcTemplate.queryForMap(anyString(), eq("All Users")))
                .thenReturn(Map.of(
                        "id", groupId,
                        "name", "All Users"
                ));

        ShareRequest req = new ShareRequest(
                "DASHBOARD",
                resId,
                List.of("All Users"),
                "INTERACT",
                "Chia sẻ nhóm",
                false
        );

        ShareResponse res = shareService.shareContent(req, creatorUser);

        assertNotNull(res);
        assertTrue(res.success());
        assertEquals(1, res.sharedCount());
        assertEquals(List.of("All Users"), res.recipients());

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Object[]> argsCaptor = ArgumentCaptor.forClass(Object[].class);
        verify(jdbcTemplate, times(2)).update(sqlCaptor.capture(), argsCaptor.capture());

        String shareSql = sqlCaptor.getAllValues().get(0);
        Object[] shareArgs = argsCaptor.getAllValues().get(0);
        assertTrue(shareSql.contains("INSERT INTO content_shares"));
        assertEquals("GROUP", shareArgs[3]);
        assertEquals(groupId, shareArgs[4]);
        assertEquals("All Users", shareArgs[5]);
        assertEquals("INTERACT", shareArgs[6]);

        String ruleSql = sqlCaptor.getAllValues().get(1);
        Object[] ruleArgs = argsCaptor.getAllValues().get(1);
        assertTrue(ruleSql.contains("INSERT INTO permission_rules"));
        assertTrue(ruleSql.contains("subject_type, subject_id"));
        assertFalse(ruleSql.contains("principal_type"));
        assertFalse(ruleSql.contains("principal_id"));
        assertEquals("GROUP", ruleArgs[0]);
        assertEquals(groupId, ruleArgs[1]);
        assertEquals("DASHBOARD", ruleArgs[2]);
        assertEquals(resId, ruleArgs[3]);
        assertEquals("INTERACT", ruleArgs[4]);
    }

    @Test
    @SuppressWarnings("unchecked")
    void testShareDashboardToUserQueriesDashboardNameAndGrantsSubjectColumns() {
        UUID resId = UUID.randomUUID();
        UUID recipientUserId = UUID.randomUUID();

        when(jdbcTemplate.queryForMap(anyString(), eq("viewer@davs.local"), eq("viewer@davs.local")))
                .thenReturn(Map.of(
                        "id", recipientUserId,
                        "email", "viewer@davs.local",
                        "full_name", "Demo Viewer"
                ));
        when(jdbcTemplate.queryForObject(eq("SELECT name FROM dashboards WHERE id = ?"), eq(String.class), eq(resId)))
                .thenReturn("Báo cáo Doanh thu Q4");

        ShareRequest req = new ShareRequest(
                "DASHBOARD",
                resId,
                List.of("viewer@davs.local"),
                "VIEW",
                "Mời xem",
                true
        );

        ShareResponse res = shareService.shareContent(req, creatorUser);

        assertNotNull(res);
        assertTrue(res.success());
        assertEquals(1, res.sharedCount());

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Object[]> argsCaptor = ArgumentCaptor.forClass(Object[].class);
        verify(jdbcTemplate, times(2)).update(sqlCaptor.capture(), argsCaptor.capture());

        String ruleSql = sqlCaptor.getAllValues().get(1);
        Object[] ruleArgs = argsCaptor.getAllValues().get(1);
        assertTrue(ruleSql.contains("subject_type, subject_id"));
        assertEquals("USER", ruleArgs[0]);
        assertEquals(recipientUserId, ruleArgs[1]);
        assertEquals("DASHBOARD", ruleArgs[2]);
        assertEquals(resId, ruleArgs[3]);
        assertEquals("VIEW", ruleArgs[4]);

        ArgumentCaptor<Map<String, Object>> payloadCaptor = ArgumentCaptor.forClass(Map.class);
        verify(notificationService).sendAsync(eq(EmailTemplate.SHARE), eq("viewer@davs.local"), payloadCaptor.capture());
        assertEquals("Báo cáo Doanh thu Q4", payloadCaptor.getValue().get("resourceName"));
    }
}
