package vn.edu.davs.backend.project;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.util.WorkbookDataExtractor;
import vn.edu.davs.backend.util.WorkbookDataExtractor.ColumnSchema;
import vn.edu.davs.backend.util.WorkbookDataExtractor.ExtractedDataset;

import static org.assertj.core.api.Assertions.assertThat;

class WorkbookDataExtractorTests {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void csvWithBomSemicolonQuotedCommaAndMixedTypesClassifiesSchemasAccurately() {
        String csv = "\uFEFFInvoiceNo;CustomerID;Ma_KH;Phone;\"City, State\";OrderDate;Active;"
                + "Quantity;AmountPaid;Revenue\n"
                + "536365;17850;1001;0912345678;\"Hanoi, \"\"VN\"\"\";2026-01-10;true;12;150.5;\"$1,250.50\"\n"
                + "536366;17851;1002;0987654321;\"HCM, VN\";12/1/2010 8:26;false;6;80.0;\"$420.00\"\n";

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "Online_Retail.csv",
                csv.getBytes(StandardCharsets.UTF_8),
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.rows()).hasSize(2);
        assertThat(dataset.rows().get(0).get("City, State")).isEqualTo("Hanoi, \"VN\"");
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("InvoiceNo", "NUMBER", "DIMENSION"),
                new ColumnSchema("CustomerID", "NUMBER", "DIMENSION"),
                new ColumnSchema("Ma_KH", "NUMBER", "DIMENSION"),
                new ColumnSchema("Phone", "STRING", "DIMENSION"),
                new ColumnSchema("City, State", "STRING", "DIMENSION"),
                new ColumnSchema("OrderDate", "DATE", "DIMENSION"),
                new ColumnSchema("Active", "BOOLEAN", "DIMENSION"),
                new ColumnSchema("Quantity", "NUMBER", "MEASURE"),
                new ColumnSchema("AmountPaid", "NUMBER", "MEASURE"),
                new ColumnSchema("Revenue", "NUMBER", "MEASURE")
        );
    }

    @Test
    void csvCapsReturnedRowsAt2000WhileCountingFullTotalRows() {
        StringBuilder sb = new StringBuilder("Country,Quantity\n");
        for (int i = 1; i <= 2350; i++) {
            sb.append("Country_").append(i % 10).append(",").append(i).append("\n");
        }

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "large.csv",
                sb.toString().getBytes(StandardCharsets.UTF_8),
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2350);
        assertThat(dataset.rows()).hasSize(WorkbookDataExtractor.MAX_PARSED_ROWS);
        assertThat(dataset.rows().get(1999).get("Quantity")).isEqualTo("2000");
    }

    @Test
    void xlsxHandles2000RowCapAccurateTotalRowsBooleansAndBlankRows() throws Exception {
        byte[] xlsxBytes = buildSyntheticXlsx(2150);

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "sales_2150.xlsx",
                xlsxBytes,
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2150);
        assertThat(dataset.rows()).hasSize(WorkbookDataExtractor.MAX_PARSED_ROWS);
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("Region", "STRING", "DIMENSION"),
                new ColumnSchema("Active", "BOOLEAN", "DIMENSION"),
                new ColumnSchema("Sales", "NUMBER", "MEASURE")
        );
        assertThat(dataset.rows().get(0).get("Region")).isEqualTo("North");
        assertThat(dataset.rows().get(0).get("Active")).isEqualTo("true");
        assertThat(dataset.rows().get(1).get("Active")).isEqualTo("false");
    }

    @Test
    void duplicateAndBlankHeadersAreNormalizedWithoutOverwritingColumns() {
        String csv = "Name,Sales,,Sales\nA,10,x,20\n";

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "dup_headers.csv",
                csv.getBytes(StandardCharsets.UTF_8),
                objectMapper
        );

        assertThat(dataset.columns()).containsExactly("Name", "Sales", "Col_3", "Sales (2)");
        assertThat(dataset.rows().get(0))
                .containsEntry("Sales", "10")
                .containsEntry("Col_3", "x")
                .containsEntry("Sales (2)", "20");
    }

    @Test
    void jsonWrappedObjectWithSparseKeysPreservesAllColumnsAndTypes() {
        String json = "{\"data\":[{\"Region\":\"North\",\"Sales\":120,\"InStock\":true},"
                + "{\"Region\":\"South\",\"Sales\":250,\"Discount\":15}]}";

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "wrapped.json",
                json.getBytes(StandardCharsets.UTF_8),
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.columns()).containsExactly("Region", "Sales", "InStock", "Discount");
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("Region", "STRING", "DIMENSION"),
                new ColumnSchema("Sales", "NUMBER", "MEASURE"),
                new ColumnSchema("InStock", "BOOLEAN", "DIMENSION"),
                new ColumnSchema("Discount", "NUMBER", "MEASURE")
        );
    }

    @Test
    void emptyHeaderOnlyAndCorruptFilesNeverThrow() {
        ExtractedDataset empty = WorkbookDataExtractor.extractDataset("empty.csv", new byte[0], objectMapper);
        assertThat(empty.totalRows()).isZero();
        assertThat(empty.columns()).isEmpty();

        ExtractedDataset headerOnly = WorkbookDataExtractor.extractDataset(
                "header_only.csv",
                "Region,Sales\n   \n".getBytes(StandardCharsets.UTF_8),
                objectMapper
        );
        assertThat(headerOnly.totalRows()).isZero();
        assertThat(headerOnly.columns()).containsExactly("Region", "Sales");
        assertThat(headerOnly.rows()).isEmpty();

        ExtractedDataset corruptXlsx = WorkbookDataExtractor.extractDataset(
                "broken.xlsx",
                "not-a-zip".getBytes(StandardCharsets.UTF_8),
                objectMapper
        );
        assertThat(corruptXlsx.totalRows()).isZero();
        assertThat(corruptXlsx.columns()).isEmpty();
    }

    @Test
    void xlsxConvertsExcelSerialDatesViaStylesXmlAndPrefersSheet1() throws Exception {
        byte[] xlsxBytes = buildSyntheticXlsxWithDatesAndMultiSheets();

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "Superstore_Sales_2026.xlsx",
                xlsxBytes,
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.columns()).containsExactly("OrderDate", "ShipTimestamp", "Sales");
        assertThat(dataset.rows().get(0))
                .containsEntry("OrderDate", "2026-01-15")
                .containsEntry("ShipTimestamp", "2026-01-15 08:30:00")
                .containsEntry("Sales", "1500");
        assertThat(dataset.rows().get(1))
                .containsEntry("OrderDate", "2026-02-20")
                .containsEntry("ShipTimestamp", "2026-02-20 14:45:00")
                .containsEntry("Sales", "2400");
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("OrderDate", "DATE", "DIMENSION"),
                new ColumnSchema("ShipTimestamp", "DATE", "DIMENSION"),
                new ColumnSchema("Sales", "NUMBER", "MEASURE")
        );
    }

    @Test
    void vietnameseHeadersAndAmPmDatesClassifyMeasureVsDimensionCorrectly() {
        String csv = "Số hóa đơn,Ngày đặt,Số lượng,Doanh số\n"
                + "10001,01/15/2026 8:30 AM,5,1500000 VND\n"
                + "10002,01/16/2026 2:15 PM,8,2400000 VND\n";

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "ban_hang.csv",
                csv.getBytes(StandardCharsets.UTF_8),
                objectMapper
        );

        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("Số hóa đơn", "NUMBER", "DIMENSION"),
                new ColumnSchema("Ngày đặt", "DATE", "DIMENSION"),
                new ColumnSchema("Số lượng", "NUMBER", "MEASURE"),
                new ColumnSchema("Doanh số", "NUMBER", "MEASURE")
        );
    }

    @Test
    void twbxWithEmbeddedCsvExtractsTabularDataset() throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("workbook.twb"));
            zos.write("<workbook><worksheets><worksheet name=\"S1\"/></worksheets></workbook>"
                    .getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("Data/sales.csv"));
            zos.write("Region,Revenue\nNorth,1200\nSouth,3400\n".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }

        ExtractedDataset dataset = WorkbookDataExtractor.extractDataset(
                "Superstore.twbx",
                baos.toByteArray(),
                objectMapper
        );

        assertThat(dataset.totalRows()).isEqualTo(2);
        assertThat(dataset.columns()).containsExactly("Region", "Revenue");
        assertThat(dataset.columnSchemas()).containsExactly(
                new ColumnSchema("Region", "STRING", "DIMENSION"),
                new ColumnSchema("Revenue", "NUMBER", "MEASURE")
        );
    }

    @Test
    void normalizeMeasureValuesHandlesCurrenciesPercentagesBlanksAndZeroSafely() {
        List<ColumnSchema> schemas = List.of(
                new ColumnSchema("InvoiceNo", "NUMBER", "DIMENSION"),
                new ColumnSchema("Amount", "NUMBER", "MEASURE"),
                new ColumnSchema("Discount", "NUMBER", "MEASURE")
        );
        Map<String, Object> row1 = new LinkedHashMap<>();
        row1.put("InvoiceNo", "536365");
        row1.put("Amount", "$1,250.50");
        row1.put("Discount", "15%");

        Map<String, Object> row2 = new LinkedHashMap<>();
        row2.put("InvoiceNo", "536366");
        row2.put("Amount", "-0.0");
        row2.put("Discount", "");

        Map<String, Object> row3 = new LinkedHashMap<>();
        row3.put("InvoiceNo", "536367");
        row3.put("Amount", "12.00");
        row3.put("Discount", "N/A");

        List<Map<String, Object>> normalized = WorkbookDataExtractor.normalizeMeasureValues(
                List.of(row1, row2, row3),
                schemas
        );

        assertThat(normalized.get(0))
                .containsEntry("InvoiceNo", "536365")
                .containsEntry("Amount", 1250.5)
                .containsEntry("Discount", 15L);
        assertThat(normalized.get(1))
                .containsEntry("Amount", 0L)
                .containsEntry("Discount", "");
        assertThat(normalized.get(2))
                .containsEntry("Amount", 12L)
                .containsEntry("Discount", "N/A");
        assertThat(WorkbookDataExtractor.parseNumericValue(Double.NaN)).isNull();
        assertThat(WorkbookDataExtractor.parseNumericValue(Double.POSITIVE_INFINITY)).isNull();
    }

    @Test
    void buildDefinitionJsonIncludesColumnSchemasAndPicksRealMeasureOverInvoiceId() throws Exception {
        String csv = "InvoiceNo,Country,Quantity\n536365,UK,10\n536366,Germany,25\n";
        byte[] bytes = csv.getBytes(StandardCharsets.UTF_8);

        String defJson = WorkbookDataExtractor.buildDefinitionJson(
                "Online_Retail.csv",
                bytes,
                bytes.length,
                objectMapper
        );

        JsonNode root = objectMapper.readTree(defJson);
        assertThat(root.path("previewType").asText()).isEqualTo("TABULAR");
        assertThat(root.path("metricColumn").asText()).isEqualTo("Quantity");
        assertThat(root.path("columnSchemas").size()).isEqualTo(3);
        assertThat(root.path("columnSchemas").get(0).path("role").asText()).isEqualTo("DIMENSION");
        assertThat(root.path("columnSchemas").get(2).path("role").asText()).isEqualTo("MEASURE");
    }

    private byte[] buildSyntheticXlsx(int dataRowCount) throws Exception {
        String sharedStrings = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\"5\" uniqueCount=\"5\">"
                + "<si><t>Region</t></si>"
                + "<si><t>Active</t></si>"
                + "<si><t>Sales</t></si>"
                + "<si><t>North</t></si>"
                + "<si><t>South</t></si>"
                + "</sst>";

        StringBuilder sheet = new StringBuilder(64 * 1024);
        sheet.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>")
                .append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>")
                .append("<row r=\"1\">")
                .append("<c r=\"A1\" t=\"s\"><v>0</v></c>")
                .append("<c r=\"B1\" t=\"s\"><v>1</v></c>")
                .append("<c r=\"C1\" t=\"s\"><v>2</v></c>")
                .append("</row>");
        for (int i = 0; i < dataRowCount; i++) {
            int r = i + 2;
            int regionIdx = (i % 2 == 0) ? 3 : 4;
            int boolVal = (i % 2 == 0) ? 1 : 0;
            sheet.append("<row r=\"").append(r).append("\">")
                    .append("<c r=\"A").append(r).append("\" t=\"s\"><v>").append(regionIdx).append("</v></c>")
                    .append("<c r=\"B").append(r).append("\" t=\"b\"><v>").append(boolVal).append("</v></c>")
                    .append("<c r=\"C").append(r).append("\"><v>").append((i + 1) * 10).append("</v></c>")
                    .append("</row>");
        }
        // Add a trailing completely blank row to verify it is ignored
        sheet.append("<row r=\"").append(dataRowCount + 2).append("\"><c r=\"A").append(dataRowCount + 2)
                .append("\"><v>   </v></c></row>");
        sheet.append("</sheetData></worksheet>");

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("xl/sharedStrings.xml"));
            zos.write(sharedStrings.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            zos.write(sheet.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }

    private byte[] buildSyntheticXlsxWithDatesAndMultiSheets() throws Exception {
        String sharedStrings = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\"4\" uniqueCount=\"4\">"
                + "<si><t>OrderDate</t></si>"
                + "<si><t>ShipTimestamp</t></si>"
                + "<si><t>Sales</t></si>"
                + "<si><t>WrongSheetCol</t></si>"
                + "</sst>";

        String styles = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
                + "<numFmts count=\"1\">"
                + "<numFmt numFmtId=\"164\" formatCode=\"dd/mm/yyyy hh:mm\"/>"
                + "</numFmts>"
                + "<cellStyleXfs count=\"1\"><xf numFmtId=\"14\"/></cellStyleXfs>"
                + "<cellXfs count=\"3\">"
                + "<xf numFmtId=\"0\"/>"
                + "<xf numFmtId=\"14\"/>"
                + "<xf numFmtId=\"164\"/>"
                + "</cellXfs>"
                + "</styleSheet>";

        String sheet2 = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>"
                + "<row r=\"1\"><c r=\"A1\" t=\"s\"><v>3</v></c></row>"
                + "<row r=\"2\"><c r=\"A2\"><v>999</v></c></row>"
                + "</sheetData></worksheet>";

        // 46037 = 2026-01-15, 46037.354166666664 = 2026-01-15 08:30:00
        // 46073 = 2026-02-20, 46073.614583333336 = 2026-02-20 14:45:00
        String sheet1 = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>"
                + "<row r=\"1\">"
                + "<c r=\"A1\" t=\"s\"><v>0</v></c>"
                + "<c r=\"B1\" t=\"s\"><v>1</v></c>"
                + "<c r=\"C1\" t=\"s\"><v>2</v></c>"
                + "</row>"
                + "<row r=\"2\">"
                + "<c r=\"A2\" s=\"1\"><v>46037</v></c>"
                + "<c r=\"B2\" s=\"2\"><v>46037.354166666664</v></c>"
                + "<c r=\"C2\" s=\"0\"><v>1500</v></c>"
                + "</row>"
                + "<row r=\"3\">"
                + "<c r=\"A3\" s=\"1\"><v>46073</v></c>"
                + "<c r=\"B3\" s=\"2\"><v>46073.614583333336</v></c>"
                + "<c r=\"C3\" s=\"0\"><v>2400</v></c>"
                + "</row>"
                + "</sheetData></worksheet>";

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("xl/sharedStrings.xml"));
            zos.write(sharedStrings.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("xl/styles.xml"));
            zos.write(styles.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            // Put sheet2 before sheet1 in ZIP to verify sheet1 is still prioritized
            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet2.xml"));
            zos.write(sheet2.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            zos.write(sheet1.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }
}
