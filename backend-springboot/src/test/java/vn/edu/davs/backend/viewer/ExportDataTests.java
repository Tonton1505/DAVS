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
import vn.edu.davs.backend.enu.Bucket;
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
import vn.edu.davs.backend.service.StorageService;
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

    @Test
    void filtersRealStorageDatasetWithCrossAndGlobalFiltersAndPrintsFilterHeader() throws Exception {
        StorageService storageService = org.mockito.Mockito.mock(StorageService.class);
        ExportService storageExportService = new ExportServiceImpl(
                dashboardRepository,
                workbookRepository,
                null,
                permissionService,
                auditService,
                null,
                new ObjectMapper(),
                storageService
        );

        UUID workbookId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Online Retail", "Sales",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                4096L, "Online_Retail.csv", Instant.now(), Instant.now()
        );
        IWorkbookDao.VersionRow versionRow = new IWorkbookDao.VersionRow(
                UUID.randomUUID(), workbookId, 1, "projects/online_retail.csv", "Online_Retail.csv",
                4096L, "Initial", admin.getId(), admin.getFullName(), Instant.now(), true, false
        );

        // Build 35 rows where Germany only appears after row 25 (beyond 20 sampleRows)
        StringBuilder csvBuilder = new StringBuilder("InvoiceNo,Country,Category,Quantity\n");
        for (int i = 1; i <= 25; i++) {
            csvBuilder.append("536").append(100 + i).append(",United Kingdom,Office,").append(i).append("\n");
        }
        csvBuilder.append("536901,Germany,Tech,42\n");
        csvBuilder.append("536902,Germany,Office,15\n");
        csvBuilder.append("536903,France,Tech,88\n");
        byte[] csvBytes = csvBuilder.toString().getBytes(StandardCharsets.UTF_8);

        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.of("{}"));
        when(workbookRepository.findVersion(workbookId, 1, 1)).thenReturn(Optional.of(versionRow));
        when(storageService.get(Bucket.WORKBOOKS, versionRow.objectKey()))
                .thenAnswer(inv -> new ByteArrayInputStream(csvBytes));
        when(permissionService.can(admin, Capability.DOWNLOAD, ResourceRef.workbook(workbookId))).thenReturn(true);

        Map<String, Object> combinedFilters = Map.of(
                "crossFilter", Map.of("sourceTileId", "tile-1", "field", "Country", "value", "Germany"),
                "globalFilters", Map.of("Category", "Tech", "Region", "Tất cả")
        );

        ExportService.ExportResult csv = storageExportService.export(
                new ExportRequest(workbookId, null, "CSV", "view", null, null, combinedFilters),
                admin
        );
        String csvText = new String(csv.data(), StandardCharsets.UTF_8);
        assertThat(csvText).contains("Bộ lọc áp dụng:");
        assertThat(csvText).contains("Country = Germany");
        assertThat(csvText).contains("Category = Tech");
        assertThat(csvText).contains("InvoiceNo,Country,Category,Quantity");
        assertThat(csvText).contains("536901,Germany,Tech,42");
        assertThat(csvText).doesNotContain("United Kingdom");
        assertThat(csvText).doesNotContain("536902");
        assertThat(csvText).doesNotContain("France");

        ExportService.ExportResult xlsx = storageExportService.export(
                new ExportRequest(workbookId, null, "EXCEL", "view", null, null, combinedFilters),
                admin
        );
        String sheetXml = readXlsxSheetXml(xlsx.data());
        assertThat(sheetXml).contains("Bộ lọc áp dụng:");
        assertThat(sheetXml).contains("Country = Germany");
        assertThat(sheetXml).contains("536901");
        assertThat(sheetXml).doesNotContain("United Kingdom");
        assertThat(sheetXml).doesNotContain("536902");

        ExportService.ExportResult pdf = storageExportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Ngang", "A4", combinedFilters),
                admin
        );
        String pdfText = new String(pdf.data(), StandardCharsets.US_ASCII);
        assertThat(pdfText).contains("Bo loc ap dung:");
        assertThat(pdfText).contains("Country = Germany");
        assertThat(pdfText).contains("536901");
        assertThat(pdfText).doesNotContain("United Kingdom");
        assertThat(pdfText).doesNotContain("France");

        ExportService.ExportResult png = storageExportService.export(
                new ExportRequest(workbookId, null, "PNG", "view", null, null, combinedFilters),
                admin
        );
        assertThat(png.data()[0]).isEqualTo((byte) 0x89);
        assertThat(png.data()[1]).isEqualTo((byte) 0x50);
    }

    @Test
    void zeroFilteredRowsExportsHeaderOnlyWithoutFallingBackToFakeSampleData() throws Exception {
        UUID workbookId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Online Retail", "Sales",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                2048L, "Online_Retail.xlsx", Instant.now(), Instant.now()
        );
        String tabularDef = """
                {
                  "fileName": "Online_Retail.xlsx",
                  "previewType": "TABULAR",
                  "columns": ["InvoiceNo", "Quantity", "Country"],
                  "totalRows": 2,
                  "sampleRows": [
                    {"InvoiceNo": "536365", "Quantity": 6, "Country": "United Kingdom"},
                    {"InvoiceNo": "536366", "Quantity": 12, "Country": "Germany"}
                  ]
                }
                """;
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.of(tabularDef));
        when(permissionService.can(admin, Capability.DOWNLOAD, ResourceRef.workbook(workbookId))).thenReturn(true);

        Map<String, Object> noMatchFilter = Map.of("Country", "Antarctica");

        ExportService.ExportResult csv = exportService.export(
                new ExportRequest(workbookId, null, "CSV", "view", null, null, noMatchFilter),
                admin
        );
        String csvText = new String(csv.data(), StandardCharsets.UTF_8);
        String[] lines = csvText.replace("\uFEFF", "").trim().split("\\R");
        assertThat(lines).hasSize(3);
        assertThat(lines[0]).isEqualTo("Báo cáo: Online Retail");
        assertThat(lines[1]).isEqualTo("Bộ lọc áp dụng: Country = Antarctica");
        assertThat(lines[2]).isEqualTo("InvoiceNo,Quantity,Country");
        assertThat(csvText).doesNotContain("Miền Bắc").doesNotContain("United Kingdom").doesNotContain("Germany");

        ExportService.ExportResult xlsx = exportService.export(
                new ExportRequest(workbookId, null, "XLSX", "view", null, null, noMatchFilter),
                admin
        );
        String sheetXml = readXlsxSheetXml(xlsx.data());
        assertThat(sheetXml).contains("Bộ lọc áp dụng: Country = Antarctica");
        assertThat(sheetXml).contains("InvoiceNo").contains("Country");
        assertThat(sheetXml).doesNotContain("536365").doesNotContain("Miền Bắc");

        ExportService.ExportResult pdf = exportService.export(
                new ExportRequest(workbookId, null, "PDF", "view", "Ngang", "A4", noMatchFilter),
                admin
        );
        String pdfText = new String(pdf.data(), StandardCharsets.US_ASCII);
        assertThat(pdfText).contains("Bo loc ap dung: Country = Antarctica");
        assertThat(pdfText).contains("InvoiceNo   |   Quantity   |   Country");
        assertThat(pdfText).contains("Khong co du lieu phu hop voi bo loc hien tai \\(0 dong\\).");
        assertThat(pdfText).doesNotContain("Mien Bac");

        ExportService.ExportResult png = exportService.export(
                new ExportRequest(workbookId, null, "PNG", "view", null, null, noMatchFilter),
                admin
        );
        assertThat(png.data()[0]).isEqualTo((byte) 0x89);
        assertThat(png.data()[1]).isEqualTo((byte) 0x50);
    }

    @Test
    void multiValueInFilterQuotesCsvFilterBannerAndWildcardsAreIgnored() {
        UUID workbookId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Global Sales", "Sales",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                2048L, "global.csv", Instant.now(), Instant.now()
        );
        String tabularDef = """
                {
                  "fileName": "global.csv",
                  "previewType": "TABULAR",
                  "columns": ["Country", "Quantity"],
                  "totalRows": 3,
                  "sampleRows": [
                    {"Country": "United Kingdom", "Quantity": 10},
                    {"Country": "Germany", "Quantity": 20},
                    {"Country": "France", "Quantity": 30}
                  ]
                }
                """;
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.of(tabularDef));
        when(permissionService.can(admin, Capability.DOWNLOAD, ResourceRef.workbook(workbookId))).thenReturn(true);

        // Multi-value filter (comma in banner must be CSV-quoted)
        ExportService.ExportResult multiCsv = exportService.export(
                new ExportRequest(
                        workbookId, null, "CSV", "view", null, null,
                        Map.of("filters", List.of(Map.of(
                                "field", "Country",
                                "operator", "IN",
                                "values", List.of("Germany", "France")
                        )))
                ),
                admin
        );
        String multiText = new String(multiCsv.data(), StandardCharsets.UTF_8);
        assertThat(multiText).contains("\"Bộ lọc áp dụng: Country = Germany, France\"");
        assertThat(multiText).contains("Germany,20").contains("France,30");
        assertThat(multiText).doesNotContain("United Kingdom");

        // Wildcard filters ("ALL", "Tất cả") produce unfiltered export with no filter banner
        ExportService.ExportResult allCsv = exportService.export(
                new ExportRequest(
                        workbookId, null, "CSV", "view", null, null,
                        Map.of("Country", "Tất cả", "Region", "ALL")
                ),
                admin
        );
        String allText = new String(allCsv.data(), StandardCharsets.UTF_8);
        assertThat(allText).doesNotContain("Bộ lọc áp dụng:");
        assertThat(allText).contains("United Kingdom,10").contains("Germany,20").contains("France,30");
    }

    @Test
    void definitionFallbackNormalizesCurrencyMeasuresAndHeaderAliasFiltersWork() throws Exception {
        UUID workbookId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wbRow = new IWorkbookDao.WorkbookRow(
                workbookId, UUID.randomUUID(), "Default", "Revenue Sheet", "Sales",
                1, admin.getId(), admin.getFullName(), "IMPORTED", false,
                1024L, "rev.csv", Instant.now(), Instant.now()
        );
        String defWithCurrencyStrings = """
                {
                  "fileName": "rev.csv",
                  "previewType": "TABULAR",
                  "columns": ["Country", "Revenue"],
                  "totalRows": 2,
                  "sampleRows": [
                    {"Country": "Germany", "Revenue": "$1,250.50"},
                    {"Country": "France", "Revenue": "$400.00"}
                  ]
                }
                """;
        when(dashboardRepository.findById(workbookId)).thenReturn(Optional.empty());
        when(dashboardRepository.findByWorkbookId(workbookId)).thenReturn(List.of());
        when(workbookRepository.findById(workbookId)).thenReturn(Optional.of(wbRow));
        when(workbookRepository.findDefinitionById(workbookId)).thenReturn(Optional.of(defWithCurrencyStrings));
        when(permissionService.can(admin, Capability.DOWNLOAD, ResourceRef.workbook(workbookId))).thenReturn(true);

        ExportService.ExportResult xlsx = exportService.export(
                new ExportRequest(workbookId, null, "XLSX", "view", null, null, Map.of("Country", "Germany")),
                admin
        );
        String sheetXml = readXlsxSheetXml(xlsx.data());
        // Numeric measure cell written as <v>1250.5</v>, not raw text "$1,250.50"
        assertThat(sheetXml).contains("<v>1250.5</v>").doesNotContain("France");

        // Header alias filter ("Khu vực" -> "Vung") on default demo dashboard
        DashboardDto demoDash = new DashboardDto(
                dashboardId, UUID.randomUUID(), "Demo", "", "{}", admin.getId(), Instant.now(), Instant.now()
        );
        when(dashboardRepository.findById(dashboardId)).thenReturn(Optional.of(demoDash));
        when(permissionService.can(admin, Capability.DOWNLOAD, new ResourceRef(ResourceType.DASHBOARD, dashboardId)))
                .thenReturn(true);

        ExportService.ExportResult filteredDemo = exportService.export(
                new ExportRequest(dashboardId, null, "CSV", "view", null, null, Map.of("Khu vực", "Miền Bắc")),
                admin
        );
        String demoCsv = new String(filteredDemo.data(), StandardCharsets.UTF_8);
        assertThat(demoCsv).contains("Bộ lọc áp dụng: Khu vực = Miền Bắc");
        assertThat(demoCsv).contains("Miền Bắc").doesNotContain("Miền Nam").doesNotContain("Miền Trung");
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
