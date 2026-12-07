package vn.edu.davs.backend.project;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.GlobalExceptionHandler;
import vn.edu.davs.backend.dao.IProjectDao;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.ProjectDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto;
import vn.edu.davs.backend.dto.WorkbookDatasetDto.ColumnSchemaDto;
import vn.edu.davs.backend.enu.Bucket;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.rest.impl.WorkbookRestImpl;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.PermissionService;
import vn.edu.davs.backend.service.ProjectService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.WorkbookService;
import vn.edu.davs.backend.service.impl.WorkbookServiceImpl;
import vn.edu.davs.backend.util.WorkbookDataExtractor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Unit and MockMvc contract tests for Contract A ({@code GET /api/v1/workbooks/{id}/dataset}).
 */
class WorkbookDatasetTests {

    private IWorkbookDao workbookRepository;
    private IProjectDao projectRepository;
    private ProjectService projectService;
    private PermissionService permissionService;
    private StorageService storageService;
    private SettingsService settingsService;
    private AuditService auditService;
    private WorkbookService workbookService;

    private UUID defaultProjectId;
    private UUID privateProjectId;
    private UUID ownerId;
    private DavsUser owner;
    private DavsUser viewer;
    private ProjectDto defaultProject;
    private ProjectDto privateProject;

    @BeforeEach
    void setUp() {
        workbookRepository = mock(IWorkbookDao.class);
        projectRepository = mock(IProjectDao.class);
        projectService = mock(ProjectService.class);
        permissionService = mock(PermissionService.class);
        storageService = mock(StorageService.class);
        settingsService = mock(SettingsService.class);
        auditService = mock(AuditService.class);

        workbookService = new WorkbookServiceImpl(
                workbookRepository,
                projectRepository,
                projectService,
                permissionService,
                storageService,
                settingsService,
                auditService
        );

        defaultProjectId = UUID.randomUUID();
        privateProjectId = UUID.randomUUID();
        ownerId = UUID.randomUUID();
        owner = DavsUser.of(ownerId, "creator@davs.local", "Creator", SiteRole.CREATOR);
        viewer = DavsUser.of(UUID.randomUUID(), "viewer@davs.local", "Viewer", SiteRole.VIEWER);

        defaultProject = new ProjectDto(
                defaultProjectId,
                "Default",
                "Default project",
                null,
                ownerId,
                "CUSTOMIZABLE",
                true,
                1,
                Instant.now(),
                Instant.now()
        );
        privateProject = new ProjectDto(
                privateProjectId,
                "Finance Confidential",
                "Restricted project",
                null,
                ownerId,
                "LOCKED",
                false,
                1,
                Instant.now(),
                Instant.now()
        );
        when(projectRepository.findById(defaultProjectId)).thenReturn(Optional.of(defaultProject));
        when(projectRepository.findById(privateProjectId)).thenReturn(Optional.of(privateProject));
    }

    @Test
    void extractsFullDatasetFromStorageWithSchemasAndNormalizedMeasureNumbers() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Online Retail", "Online_Retail.csv", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/online-retail.csv", "Online_Retail.csv", false);
        String csv = "InvoiceNo,Country,InvoiceDate,Quantity,UnitPrice\n"
                + "536365,United Kingdom,2026-01-10,12,\"$1,250.50\"\n"
                + "536366,Germany,2026-01-11,,\"$420.00\"\n";

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenReturn(new ByteArrayInputStream(csv.getBytes(StandardCharsets.UTF_8)));

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(wbId, viewer);

        assertThat(dataset.workbookId()).isEqualTo(wbId);
        assertThat(dataset.name()).isEqualTo("Online Retail");
        assertThat(dataset.fileName()).isEqualTo("Online_Retail.csv");
        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.returnedRows()).isEqualTo(2);
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchemaDto("InvoiceNo", "NUMBER", "DIMENSION"),
                new ColumnSchemaDto("Country", "STRING", "DIMENSION"),
                new ColumnSchemaDto("InvoiceDate", "DATE", "DIMENSION"),
                new ColumnSchemaDto("Quantity", "NUMBER", "MEASURE"),
                new ColumnSchemaDto("UnitPrice", "NUMBER", "MEASURE")
        );
        assertThat(dataset.rows().get(0))
                .containsEntry("InvoiceNo", "536365")
                .containsEntry("Country", "United Kingdom")
                .containsEntry("InvoiceDate", "2026-01-10")
                .containsEntry("Quantity", 12L)
                .containsEntry("UnitPrice", 1250.5);
        // Blank measure cell stays blank instead of being fabricated as 0
        assertThat(dataset.rows().get(1))
                .containsEntry("Quantity", "")
                .containsEntry("UnitPrice", 420L);
    }

    @Test
    void capsReturnedRowsAt2000WhilePreservingTotalRows() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Large Retail", "large.csv", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/large.csv", "large.csv", false);

        StringBuilder csv = new StringBuilder("Country,Quantity\n");
        for (int i = 1; i <= 2250; i++) {
            csv.append("Country_").append(i % 5).append(",").append(i).append("\n");
        }

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenReturn(new ByteArrayInputStream(csv.toString().getBytes(StandardCharsets.UTF_8)));

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(wbId, owner);

        assertThat(dataset.totalRows()).isEqualTo(2250);
        assertThat(dataset.returnedRows()).isEqualTo(WorkbookDataExtractor.MAX_PARSED_ROWS);
        assertThat(dataset.rows()).hasSize(WorkbookDataExtractor.MAX_PARSED_ROWS);
        assertThat(dataset.rows().get(1999).get("Quantity")).isEqualTo(2000L);
    }

    @Test
    void fallsBackToPersistedDefinitionAndLazyInfersSchemasWhenStorageUnavailable() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Legacy Sales", "legacy.xlsx", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/missing.xlsx", "legacy.xlsx", false);

        // Simulates an older workbook whose definition JSON has columns + sampleRows but no columnSchemas
        String legacyDefinitionJson = """
                {
                  "fileName": "legacy.xlsx",
                  "previewType": "TABULAR",
                  "columns": ["InvoiceNo", "Region", "OrderDate", "Revenue"],
                  "totalRows": 450,
                  "sampleRows": [
                    {"InvoiceNo": "10001", "Region": "North", "OrderDate": "2026-01-15", "Revenue": "$1,500.00"},
                    {"InvoiceNo": "10002", "Region": "South", "OrderDate": "2026-01-16", "Revenue": "$2,250.50"}
                  ]
                }
                """;

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenThrow(new IllegalStateException("MinIO object not found"));
        when(workbookRepository.findDefinitionById(wbId)).thenReturn(Optional.of(legacyDefinitionJson));

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(wbId, viewer);

        assertThat(dataset.fileName()).isEqualTo("legacy.xlsx");
        assertThat(dataset.totalRows()).isEqualTo(450);
        assertThat(dataset.returnedRows()).isEqualTo(2);
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchemaDto("InvoiceNo", "NUMBER", "DIMENSION"),
                new ColumnSchemaDto("Region", "STRING", "DIMENSION"),
                new ColumnSchemaDto("OrderDate", "DATE", "DIMENSION"),
                new ColumnSchemaDto("Revenue", "NUMBER", "MEASURE")
        );
        assertThat(dataset.rows().get(0).get("Revenue")).isEqualTo(1500L);
        assertThat(dataset.rows().get(1).get("Revenue")).isEqualTo(2250.5);
    }

    @Test
    void skipsStorageWhenVersionIsPurgedAndValidatesOrReinfersDefinitionSchemas() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Archived Sales", "archived.csv", 1);
        IWorkbookDao.VersionRow purgedVersion = versionRow(wbId, 1, "projects/purged.csv", "archived.csv", true);

        // Definition contains corrupted/invalid role in columnSchemas -> must re-infer cleanly
        String corruptedSchemaDef = """
                {
                  "fileName": "archived.csv",
                  "columns": ["Region", "Sales"],
                  "columnSchemas": [
                    {"name": "Region", "dataType": "INVALID_TYPE", "role": "DIMENSION"},
                    {"name": "Sales", "dataType": "NUMBER", "role": "BAD_ROLE"}
                  ],
                  "totalRows": 2,
                  "sampleRows": [
                    {"Region": "North", "Sales": "100"},
                    {"Region": "South", "Sales": "250.5"}
                  ]
                }
                """;

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(purgedVersion));
        when(workbookRepository.findDefinitionById(wbId)).thenReturn(Optional.of(corruptedSchemaDef));

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(wbId, owner);

        verify(storageService, never()).get(any(), any());
        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchemaDto("Region", "STRING", "DIMENSION"),
                new ColumnSchemaDto("Sales", "NUMBER", "MEASURE")
        );
        assertThat(dataset.rows().get(0).get("Sales")).isEqualTo(100L);
        assertThat(dataset.rows().get(1).get("Sales")).isEqualTo(250.5);
    }

    @Test
    void returnsCleanEmptyDatasetForNonTabularWorkbook() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Tableau XML", "sales.twb", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/sales.twb", "sales.twb", false);

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenReturn(new ByteArrayInputStream("<workbook/>".getBytes(StandardCharsets.UTF_8)));
        when(workbookRepository.findDefinitionById(wbId))
                .thenReturn(Optional.of("{\"fileName\":\"sales.twb\",\"previewType\":\"TABLEAU\",\"sheets\":[\"S1\"]}"));

        WorkbookDatasetDto dataset = workbookService.getWorkbookDataset(wbId, owner);

        assertThat(dataset.workbookId()).isEqualTo(wbId);
        assertThat(dataset.fileName()).isEqualTo("sales.twb");
        assertThat(dataset.totalRows()).isZero();
        assertThat(dataset.returnedRows()).isZero();
        assertThat(dataset.columnSchemas()).isEmpty();
        assertThat(dataset.rows()).isEmpty();
    }

    @Test
    void enforcesViewPermissionAndMissingWorkbookError() {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow privateWb = workbookRow(wbId, privateProjectId, "Secret Q4", "secret.csv", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/secret.csv", "secret.csv", false);

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(privateWb));
        when(permissionService.can(viewer, Capability.VIEW, ResourceRef.workbook(wbId))).thenReturn(false);

        // Viewer without VIEW permission on private project -> ERR_PRJ_03
        assertThatThrownBy(() -> workbookService.getWorkbookDataset(wbId, viewer))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        // Null actor -> ERR_PRJ_03
        assertThatThrownBy(() -> workbookService.getWorkbookDataset(wbId, null))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_03);

        // Viewer granted VIEW permission -> allowed
        when(permissionService.can(viewer, Capability.VIEW, ResourceRef.workbook(wbId))).thenReturn(true);
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenReturn(new ByteArrayInputStream("Dept,Budget\nFinance,500\n".getBytes(StandardCharsets.UTF_8)));

        WorkbookDatasetDto allowedDataset = workbookService.getWorkbookDataset(wbId, viewer);
        assertThat(allowedDataset.totalRows()).isEqualTo(1);
        assertThat(allowedDataset.rows().get(0).get("Budget")).isEqualTo(500L);

        // Unknown / deleted workbook -> ERR_PRJ_02
        UUID unknownId = UUID.randomUUID();
        when(workbookRepository.findById(unknownId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> workbookService.getWorkbookDataset(unknownId, owner))
                .isInstanceOf(DavsException.class)
                .extracting(ex -> ((DavsException) ex).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_02);
    }

    @Test
    void restEndpointServesContractAJsonAndReturns403WhenDenied() throws Exception {
        UUID wbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow wb = workbookRow(wbId, defaultProjectId, "Online Retail", "Online_Retail.csv", 1);
        IWorkbookDao.VersionRow version = versionRow(wbId, 1, "projects/online-retail.csv", "Online_Retail.csv", false);
        String csv = "Country,InvoiceDate,Quantity\nUnited Kingdom,2026-01-10,12\n";

        when(workbookRepository.findById(wbId)).thenReturn(Optional.of(wb));
        when(workbookRepository.findVersion(wbId, 1, 1)).thenReturn(Optional.of(version));
        when(storageService.get(Bucket.WORKBOOKS, version.objectKey()))
                .thenReturn(new ByteArrayInputStream(csv.getBytes(StandardCharsets.UTF_8)));

        MockMvc mockMvc = buildMockMvc(viewer);

        mockMvc.perform(get("/api/v1/workbooks/{id}/dataset", wbId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.workbookId").value(wbId.toString()))
                .andExpect(jsonPath("$.name").value("Online Retail"))
                .andExpect(jsonPath("$.fileName").value("Online_Retail.csv"))
                .andExpect(jsonPath("$.totalRows").value(1))
                .andExpect(jsonPath("$.returnedRows").value(1))
                .andExpect(jsonPath("$.columnSchemas.length()").value(3))
                .andExpect(jsonPath("$.columnSchemas[0].name").value("Country"))
                .andExpect(jsonPath("$.columnSchemas[0].dataType").value("STRING"))
                .andExpect(jsonPath("$.columnSchemas[0].role").value("DIMENSION"))
                .andExpect(jsonPath("$.columnSchemas[1].dataType").value("DATE"))
                .andExpect(jsonPath("$.columnSchemas[2].name").value("Quantity"))
                .andExpect(jsonPath("$.columnSchemas[2].dataType").value("NUMBER"))
                .andExpect(jsonPath("$.columnSchemas[2].role").value("MEASURE"))
                .andExpect(jsonPath("$.rows[0].Country").value("United Kingdom"))
                .andExpect(jsonPath("$.rows[0].InvoiceDate").value("2026-01-10"))
                .andExpect(jsonPath("$.rows[0].Quantity").value(12));

        UUID privateWbId = UUID.randomUUID();
        IWorkbookDao.WorkbookRow privateWb = workbookRow(privateWbId, privateProjectId, "Private", "p.csv", 1);
        when(workbookRepository.findById(privateWbId)).thenReturn(Optional.of(privateWb));
        when(permissionService.can(viewer, Capability.VIEW, ResourceRef.workbook(privateWbId))).thenReturn(false);

        mockMvc.perform(get("/api/v1/workbooks/{id}/dataset", privateWbId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-03"));

        UUID missingId = UUID.randomUUID();
        when(workbookRepository.findById(missingId)).thenReturn(Optional.empty());
        mockMvc.perform(get("/api/v1/workbooks/{id}/dataset", missingId))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("ERR-PRJ-02"));
    }

    private MockMvc buildMockMvc(DavsUser actor) {
        return MockMvcBuilders
                .standaloneSetup(new WorkbookRestImpl(workbookService))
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
                        return actor;
                    }
                })
                .build();
    }

    private IWorkbookDao.WorkbookRow workbookRow(
            UUID wbId,
            UUID projectId,
            String name,
            String fileName,
            int currentVersion
    ) {
        return new IWorkbookDao.WorkbookRow(
                wbId,
                projectId,
                projectId.equals(defaultProjectId) ? "Default" : "Finance Confidential",
                name,
                "Test workbook",
                currentVersion,
                ownerId,
                "Creator",
                "IMPORTED",
                false,
                1024L,
                fileName,
                Instant.now(),
                Instant.now()
        );
    }

    private IWorkbookDao.VersionRow versionRow(
            UUID wbId,
            int versionNumber,
            String objectKey,
            String fileName,
            boolean purged
    ) {
        return new IWorkbookDao.VersionRow(
                UUID.randomUUID(),
                wbId,
                versionNumber,
                objectKey,
                fileName,
                1024L,
                "Initial",
                ownerId,
                "Creator",
                Instant.now(),
                true,
                purged
        );
    }
}
