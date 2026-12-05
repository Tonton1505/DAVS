package vn.edu.davs.backend.viewer;


import com.fasterxml.jackson.databind.ObjectMapper;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.GroupMembershipProvider;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dao.PermissionRuleStore;
import vn.edu.davs.backend.dto.AuditEvent;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.ExportLimitsDto;
import vn.edu.davs.backend.dto.ExportRequest;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.Effect;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.ResourceType;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.enu.SubjectType;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.PermissionRule;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.rest.impl.ExportRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.ExportService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.impl.ExportServiceImpl;
import vn.edu.davs.backend.service.impl.PermissionServiceImpl;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class ExportDataTests {

    @Mock
    private IDashboardDao dashboardRepository;
    @Mock
    private IWorkbookDao workbookRepository;
    @Mock
    private PermissionService permissionService;
    @Mock
    private AuditService auditService;

    private ExportService exportService;

    private final DavsUser admin = DavsUser.of(UUID.randomUUID(), "admin@davs.local", "Site Admin", SiteRole.SITE_ADMIN);
    private final DavsUser viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.vn", "Viewer User", SiteRole.VIEWER);
    private final UUID dashboardId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        exportService = new ExportServiceImpl(
                dashboardRepository,
                workbookRepository,
                permissionService,
                auditService,
                null,
                new ObjectMapper()
        );
    }

    @Test
    void exportLimitsReturnsStandard500kRows() {
        ExportLimitsDto limits = exportService.getLimits();
        assertThat(limits.maxRows()).isEqualTo(500_000L);
        assertThat(limits.maxBytes()).isEqualTo(100L * 1024 * 1024);
        assertThat(limits.timeoutSeconds()).isEqualTo(30);
    }

    @Test
    void userWithoutDownloadPermissionIsForbiddenWithERR_PRJ_03() {
        DashboardDto dto = new DashboardDto(
                dashboardId, UUID.randomUUID(), "Dashboard", "", "{}", UUID.randomUUID(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), any(ResourceRef.class))).thenReturn(false);

        ExportRequest req = new ExportRequest(dashboardId, null, "CSV", "view", null, null, Map.of());

        assertThatThrownBy(() -> exportService.export(req, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);
    }

    @Test
    void exportOver500kRowsThrowsERR_EXP_01() {
        DashboardDto dto = new DashboardDto(
                dashboardId, UUID.randomUUID(), "Dashboard", "", "{}", UUID.randomUUID(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), any(ResourceRef.class))).thenReturn(true);

        ExportRequest req = new ExportRequest(dashboardId, null, "CSV", "view", null, null, Map.of("__mock_exceed_limit__", true));

        assertThatThrownBy(() -> exportService.export(req, viewer))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_EXP_01);
    }

    @Test
    void exportCsvReturnsValidCsvPayloadWithUtf8Bom() {
        DashboardDto dto = new DashboardDto(
                dashboardId, UUID.randomUUID(), "Doanh số Q4", "", "{}", UUID.randomUUID(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), any(ResourceRef.class))).thenReturn(true);

        ExportRequest req = new ExportRequest(dashboardId, null, "CSV", "view", null, null, Map.of());

        ExportService.ExportResult res = exportService.export(req, viewer);

        assertThat(res).isNotNull();
        assertThat(res.filename()).contains("Doanh_số_Q4");
        assertThat(res.filename()).endsWith(".csv");
        // Verify UTF-8 BOM
        assertThat(res.data()[0]).isEqualTo((byte) 0xEF);
        assertThat(res.data()[1]).isEqualTo((byte) 0xBB);
        assertThat(res.data()[2]).isEqualTo((byte) 0xBF);
        String text = new String(res.data(), StandardCharsets.UTF_8);
        assertThat(text).contains("Tháng,Doanh số (triệu VND),Khu vực");
    }

    @Test
    void exportExcelPdfAndPngReturnValidBinaryFormatsForViewers() {
        DashboardDto dto = new DashboardDto(
                dashboardId, UUID.randomUUID(), "Doanh số Q4", "", "{}", UUID.randomUUID(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(eq(viewer), eq(Capability.DOWNLOAD), any(ResourceRef.class))).thenReturn(true);

        ExportService.ExportResult xlsx = exportService.export(
                new ExportRequest(dashboardId, null, "EXCEL", "view", null, null, Map.of()),
                viewer
        );
        assertThat(xlsx.filename()).endsWith(".xlsx");
        assertThat(xlsx.data()[0]).isEqualTo((byte) 'P');
        assertThat(xlsx.data()[1]).isEqualTo((byte) 'K');

        ExportService.ExportResult pdf = exportService.export(
                new ExportRequest(dashboardId, null, "PDF", "view", "Ngang", "A4", Map.of()),
                viewer
        );
        String pdfText = new String(pdf.data(), StandardCharsets.US_ASCII);
        assertThat(pdfText).startsWith("%PDF-1.4");
        assertThat(pdfText).contains("xref");
        assertThat(pdfText.trim()).endsWith("%%EOF");

        ExportService.ExportResult png = exportService.export(
                new ExportRequest(dashboardId, null, "PNG", "view", null, null, Map.of()),
                viewer
        );
        assertThat(png.data().length).isGreaterThan(32);
        assertThat(png.data()[0]).isEqualTo((byte) 0x89);
        assertThat(png.data()[1]).isEqualTo((byte) 0x50);
    }

    @Test
    void workbookWithoutDashboardRowExportsAllFormatsWithTabularData() throws Exception {
        UUID workbookId = UUID.fromString("ed7a2861-5e27-48bd-85f5-1ed52608f015");
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Online Retail", "Sales",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                20480L, "Online Retail.xlsx", Instant.now(), Instant.now()
        );
        String tabularDef = """
                {
                  "fileName": "Online Retail.xlsx",
                  "previewType": "TABULAR",
                  "columns": ["InvoiceNo", "Description", "Quantity", "Country"],
                  "totalRows": 500,
                  "sampleRows": [
                    {
                      "InvoiceNo": "536365",
                      "Description": "WHITE HANGING, HEART",
                      "Quantity": 6,
                      "Country": "United Kingdom"
                    },
                    {
                      "InvoiceNo": "536366",
                      "Description": "HAND WARMER UNION JACK",
                      "Quantity": 12,
                      "Country": "France"
                    }
                  ],
                  "primarySeries": [
                    {"name": "United Kingdom", "value": 6},
                    {"name": "France", "value": 12}
                  ]
                }
                """;
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.of(tabularDef));
        when(permissionService.can(admin, Capability.DOWNLOAD, ResourceRef.workbook(workbookId))).thenReturn(true);

        ExportService.ExportResult pdf = exportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Dọc", "A3", Map.of()),
                admin
        );
        assertThat(pdf.filename()).startsWith("Online_Retail_").endsWith(".pdf");
        String pdfText = new String(pdf.data(), StandardCharsets.US_ASCII);
        assertThat(pdfText).startsWith("%PDF-1.4");
        assertThat(pdfText).contains("DAVS Report: Online Retail");
        assertThat(pdfText).contains("/MediaBox [0 0 842 1191]");
        assertThat(pdfText).contains("InvoiceNo");
        assertThat(pdfText).contains("536365");

        ExportService.ExportResult xlsx = exportService.export(
                new ExportRequest(workbookId, null, "EXCEL", "view", null, null, Map.of()),
                admin
        );
        assertThat(xlsx.filename()).endsWith(".xlsx");
        String sheetXml = readXlsxSheetXml(xlsx.data());
        assertThat(sheetXml).contains("InvoiceNo").contains("WHITE HANGING, HEART");

        ExportService.ExportResult csv = exportService.export(
                new ExportRequest(workbookId, null, "CSV", "full_data", null, null, Map.of()),
                admin
        );
        String csvText = new String(csv.data(), StandardCharsets.UTF_8);
        assertThat(csvText).contains("InvoiceNo,Description,Quantity,Country");
        assertThat(csvText).contains("536365,\"WHITE HANGING, HEART\",6,United Kingdom");

        ExportService.ExportResult png = exportService.export(
                new ExportRequest(workbookId, null, "PNG", "view", null, null, Map.of()),
                admin
        );
        assertThat(png.data()[0]).isEqualTo((byte) 0x89);
        assertThat(png.data()[1]).isEqualTo((byte) 0x50);

        ArgumentCaptor<AuditEvent> auditCaptor = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditService, org.mockito.Mockito.atLeastOnce()).log(auditCaptor.capture());
        assertThat(auditCaptor.getValue().resourceType()).isEqualTo("WORKBOOK");
        assertThat(auditCaptor.getValue().resourceId()).isEqualTo(workbookId.toString());
    }

    @Test
    void siteAdminAndDeniedUserFollowPermissionRulesForWorkbookExport() {
        UUID workbookId = UUID.fromString("ed7a2861-5e27-48bd-85f5-1ed52608f015");
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Online Retail", "Sales",
                1, UUID.randomUUID(), "Other", "IMPORTED", false,
                20480L, "Online Retail.xlsx", Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.empty());

        PermissionRuleStore ruleStore = (resource, userId, groupIds) -> {
            if (userId.equals(viewer.getId())) {
                return List.of(new PermissionRule(
                        UUID.randomUUID(), SubjectType.USER, viewer.getId(),
                        ResourceType.WORKBOOK, workbookId, Capability.DOWNLOAD, Effect.DENY
                ));
            }
            return List.of();
        };
        GroupMembershipProvider groupProvider = userId -> Set.of();
        PermissionService realPermissions = new PermissionServiceImpl(ruleStore, groupProvider, List.of());

        ExportService realExportService = new ExportServiceImpl(
                dashboardRepository, workbookRepository, realPermissions, auditService, null, new ObjectMapper()
        );

        ExportService.ExportResult adminPdf = realExportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Ngang", "A4", Map.of()),
                admin
        );
        assertThat(new String(adminPdf.data(), StandardCharsets.US_ASCII)).startsWith("%PDF-1.4");

        assertThatThrownBy(() -> realExportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Ngang", "A4", Map.of()),
                viewer
        ))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_03);
    }

    @Test
    void workbookLinkedDashboardResolvesViaFindByWorkbookId() {
        UUID workbookId = UUID.randomUUID();
        DashboardDto linkedDash = new DashboardDto(
                dashboardId, workbookId, "Retail Overview", "", "{}", admin.getId(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of(linkedDash));
        when(permissionService.can(admin, Capability.DOWNLOAD, new ResourceRef(ResourceType.DASHBOARD, dashboardId)))
                .thenReturn(true);

        ExportService.ExportResult res = exportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Ngang", "A4", Map.of()),
                admin
        );
        assertThat(res.filename()).contains("Retail_Overview").endsWith(".pdf");
    }

    @Test
    void exportControllerHandlesUnicodeFilenamesAndReturns403ForMissingResource() throws Exception {
        UUID workbookId = UUID.randomUUID();
        DashboardDto dto = new DashboardDto(
                dashboardId, workbookId, "Báo cáo bán hàng", "", "{}", admin.getId(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(dto));
        when(permissionService.can(admin, Capability.DOWNLOAD, new ResourceRef(ResourceType.DASHBOARD, dashboardId)))
                .thenReturn(true);

        MockMvc mockMvc = MockMvcBuilders
                .standaloneSetup(new ExportRestImpl(exportService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return DavsUser.class.isAssignableFrom(parameter.getParameterType());
                    }

                    @Override
                    public Object resolveArgument(
                            MethodParameter parameter,
                            ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest,
                            WebDataBinderFactory binderFactory
                    ) {
                        return admin;
                    }
                })
                .build();

        MvcResult okResult = mockMvc.perform(post("/api/v1/exports")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dashboardId\":\"" + dashboardId + "\",\"format\":\"PDF\",\"scope\":\"view\"}"))
                .andExpect(status().isOk())
                .andReturn();

        assertThat(okResult.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .contains("attachment;")
                .contains("filename*=UTF-8''B%C3%A1o_c%C3%A1o_b%C3%A1n_h%C3%A0ng_");
        assertThat(new String(okResult.getResponse().getContentAsByteArray(), StandardCharsets.US_ASCII))
                .startsWith("%PDF-1.4");

        UUID unknownId = UUID.randomUUID();
        when(dashboardRepository.findById(unknownId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(unknownId)).thenReturn(List.of());
        when(workbookRepository.findById(unknownId)).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/v1/exports")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dashboardId\":\"" + unknownId + "\",\"format\":\"PDF\",\"scope\":\"view\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));
    }

    private String readXlsxSheetXml(byte[] xlsxBytes) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(xlsxBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("xl/worksheets/sheet1.xml".equals(entry.getName())) {
                    return new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        return "";
    }
}
