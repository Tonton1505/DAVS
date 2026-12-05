package vn.edu.davs.backend.datasource;

import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IDatasourceDao;
import vn.edu.davs.backend.dto.DatasourceDto;
import vn.edu.davs.backend.dto.DiscoveredTableDto;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.StoredObject;
import vn.edu.davs.backend.service.AuditService;
import vn.edu.davs.backend.service.JobQueueService;
import vn.edu.davs.backend.service.NotificationService;
import vn.edu.davs.backend.service.SecretCryptoService;
import vn.edu.davs.backend.service.SettingsService;
import vn.edu.davs.backend.service.StorageService;
import vn.edu.davs.backend.service.impl.DatasourceAndModelServiceImpl;
import vn.edu.davs.backend.util.BinaryExportBuilder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DatasourceFileUploadTests {

    @Mock
    private IDatasourceDao repository;
    @Mock
    private SecretCryptoService secretCryptoService;
    @Mock
    private StorageService storageService;
    @Mock
    private SettingsService settingsService;
    @Mock
    private JobQueueService jobQueueService;
    @Mock
    private NotificationService notificationService;
    @Mock
    private AuditService auditService;

    private DatasourceAndModelServiceImpl service;
    private final DavsUser creator = DavsUser.of(UUID.randomUUID(), "creator@davs.local", "Creator", SiteRole.CREATOR);

    @BeforeEach
    void setUp() {
        service = new DatasourceAndModelServiceImpl(
                repository,
                secretCryptoService,
                storageService,
                settingsService,
                jobQueueService,
                notificationService,
                auditService
        );
    }

    @Test
    void uploadsValidXlsxFileAndExtractsRealColumnsAndRows() {
        byte[] xlsxBytes = BinaryExportBuilder.buildXlsx(
                "Sales",
                List.of("OrderNo", "Country", "Amount"),
                List.of(
                        Map.of("OrderNo", "ORD-1", "Country", "VN", "Amount", 120),
                        Map.of("OrderNo", "ORD-2", "Country", "UK", "Amount", 250)
                ),
                List.of("OrderNo", "Country", "Amount")
        );
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "sales_2026.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsxBytes
        );
        UUID dsId = UUID.randomUUID();
        stubInsertAndGet(dsId, "sales_2026", "EXCEL", "EXTRACT", "sales_2026.xlsx", 2L);

        DatasourceDto result = service.createDatasourceFromFile(file, null, "EXCEL", "EXTRACT", null, creator);

        assertThat(result.id()).isEqualTo(dsId);
        assertThat(result.connectorType()).isEqualTo("EXCEL");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<DiscoveredTableDto>> tablesCaptor = ArgumentCaptor.forClass(List.class);
        verify(repository).saveDiscoveredTables(eq(dsId), tablesCaptor.capture());
        DiscoveredTableDto table = tablesCaptor.getValue().get(0);
        assertThat(table.rowCount()).isEqualTo(2L);
        assertThat(table.columns()).extracting(DiscoveredTableDto.ColumnSchemaDto::name)
                .containsExactly("OrderNo", "Country", "Amount");
        assertThat(table.previewRows()).hasSize(2);
    }

    @Test
    void uploadsTxtTabDelimitedAndQuotedCsvFilesSuccessfully() {
        String txt = "Ma\tTen\tSoLuong\nSP01\tBan phim\t15\nSP02\tChuot\t30\n";
        MockMultipartFile txtFile = new MockMultipartFile(
                "file", "inventory.txt", "text/plain", txt.getBytes(StandardCharsets.UTF_8)
        );
        UUID txtId = UUID.randomUUID();
        stubInsertAndGet(txtId, "inventory", "CSV", "EXTRACT", "inventory.txt", 2L);

        DatasourceDto txtResult = service.createDatasourceFromFile(txtFile, "inventory", "CSV", "EXTRACT", null, creator);
        assertThat(txtResult.fileName()).isEqualTo("inventory.txt");

        String quotedCsv = "InvoiceNo,Description,Quantity\n536365,\"SET 3, VINTAGE EGGS\",6\n536366,\"LANTERN\",12\n";
        MockMultipartFile csvFile = new MockMultipartFile(
                "file", "retail.csv", "text/csv", quotedCsv.getBytes(StandardCharsets.UTF_8)
        );
        UUID csvId = UUID.randomUUID();
        stubInsertAndGet(csvId, "retail", "CSV", "EXTRACT", "retail.csv", 2L);

        DatasourceDto csvResult = service.createDatasourceFromFile(csvFile, "retail", "CSV", "EXTRACT", null, creator);
        assertThat(csvResult.fileName()).isEqualTo("retail.csv");
    }

    @Test
    void uploadsOle2BinaryXlsFileCleanly() {
        byte[] ole2Header = new byte[]{(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1};
        MockMultipartFile xlsFile = new MockMultipartFile(
                "file", "legacy.xls", "application/vnd.ms-excel", ole2Header
        );
        UUID xlsId = UUID.randomUUID();
        stubInsertAndGet(xlsId, "legacy", "EXCEL", "EXTRACT", "legacy.xls", 100L);

        DatasourceDto result = service.createDatasourceFromFile(xlsFile, null, "EXCEL", "EXTRACT", null, creator);
        assertThat(result.connectorType()).isEqualTo("EXCEL");
    }

    @Test
    void enforcesSupportedExtensionsValidXlsxStructureAnd500MbLimit() {
        MockMultipartFile badExt = new MockMultipartFile(
                "file", "script.json", "application/json", "{}".getBytes(StandardCharsets.UTF_8)
        );
        assertThatThrownBy(() -> service.createDatasourceFromFile(badExt, "bad", "CSV", "EXTRACT", null, creator))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_DAT_04);

        MockMultipartFile spoofedXlsx = new MockMultipartFile(
                "file", "fake.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "not a zip file".getBytes(StandardCharsets.UTF_8)
        );
        assertThatThrownBy(() -> service.createDatasourceFromFile(spoofedXlsx, "fake", "EXCEL", "EXTRACT", null, creator))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_DAT_04);

        MultipartFile oversized = mock(MultipartFile.class);
        when(oversized.isEmpty()).thenReturn(false);
        when(oversized.getSize()).thenReturn(500L * 1024L * 1024L + 1L);
        assertThatThrownBy(() -> service.createDatasourceFromFile(oversized, "huge", "CSV", "EXTRACT", null, creator))
                .isInstanceOf(DavsException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ERR_PRJ_05);
    }

    private void stubInsertAndGet(
            UUID dsId,
            String name,
            String connectorType,
            String mode,
            String fileName,
            long rowCount
    ) {
        when(storageService.put(any(), any(), eq(fileName), any(), any(), anyLong()))
                .thenReturn(new StoredObject(
                        vn.edu.davs.backend.enu.Bucket.DATASETS, "raw/" + fileName, fileName, 100L, "application/octet-stream"
                ));
        when(repository.insertDatasource(
                eq(name), any(), eq(connectorType), eq(mode), eq(creator.getId()), any(), any(), any(), eq(fileName), eq(rowCount)
        )).thenReturn(dsId);
        when(repository.findById(dsId)).thenReturn(Optional.of(new DatasourceDto(
                dsId, name, "Uploaded", connectorType, mode, mode, "ACTIVE", creator.getId(), null,
                fileName, rowCount, false, null, null, 0, null, null, null, Instant.now(), Instant.now()
        )));
    }
}
