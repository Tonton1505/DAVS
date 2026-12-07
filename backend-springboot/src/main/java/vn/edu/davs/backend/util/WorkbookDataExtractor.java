package vn.edu.davs.backend.util;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamReader;

/**
 * Extracts real schema, column roles (DIMENSION / MEASURE), rows (up to 2,000), and chart
 * aggregations from uploaded workbook files (.xlsx, .csv, .tsv, .json, .twb, .twbx).
 */
public final class WorkbookDataExtractor {

    public static final int MAX_PARSED_ROWS = 2000;
    private static final int MAX_SAMPLE_ROWS = 20;
    private static final int MAX_CHART_ITEMS = 12;
    private static final int MAX_SHARED_STRINGS = 200_000;
    private static final int MAX_JSON_PARSE_BYTES = 5 * 1024 * 1024;
    private static final int MAX_EMBEDDED_FILE_BYTES = 25 * 1024 * 1024;
    private static final int MAX_SCHEMA_SAMPLE_ROWS = 50;
    private static final int MAX_JSON_KEY_SCAN_ROWS = 50;
    private static final double MAX_SAFE_JS_INTEGER = 9_007_199_254_740_991.0;
    private static final double MAX_EXCEL_SERIAL_DATE = 2_958_466.0;
    private static final LocalDate EXCEL_EPOCH_1900 = LocalDate.of(1899, 12, 30);
    private static final LocalDate EXCEL_EPOCH_PRE_LEAP_BUG = LocalDate.of(1899, 12, 31);
    private static final DateTimeFormatter TIME_FORMATTER = DateTimeFormatter.ofPattern("HH:mm:ss");
    private static final List<String> JSON_WRAPPER_KEYS = List.of("data", "rows", "items", "records");

    private static final Pattern DATE_PATTERN = Pattern.compile(
            "^(\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4})"
                    + "([ T]\\d{1,2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(\\s?[AP]M|Z|[+-]\\d{2}:?\\d{2})?)?$",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern LEADING_ZERO_CODE_PATTERN = Pattern.compile("^[+-]?0\\d+$");
    private static final Pattern IDENTIFIER_TOKEN_PATTERN = Pattern.compile(
            "(^|[_\\s\\-./])(id|code|no|num|zip|zipcode|postal|postalcode|phone|tel|sku|stt|"
                    + "ma|ma\\s+so|so_hd|sohd|so\\s+hoa\\s+don|so\\s+chung\\s+tu|so\\s+thu\\s+tu|"
                    + "so_dt|sdt|so\\s+dien\\s+thoai|cccd|cmnd|mst|year|nam|month|thang|quarter|quy|"
                    + "invoiceno|orderno|customerid|orderid|productid|stockcode)($|[_\\s\\-./])",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CAMEL_IDENTIFIER_SUFFIX_PATTERN = Pattern.compile(
            ".*[a-z](Id|ID|Code|No|Num)$"
    );
    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern EXCEL_FORMAT_STRIP_PATTERN = Pattern.compile("\"[^\"]*\"|\\\\.|\\[[^\\]]*\\]");

    private WorkbookDataExtractor() {
        throw new UnsupportedOperationException("Utility class cannot be instantiated");
    }

    public static String buildDefinitionJson(
            String fileName,
            byte[] fileBytes,
            long sizeBytes,
            ObjectMapper objectMapper
    ) {
        String safeFileName = fileName != null ? fileName : "";
        String ext = FileUtil.getFileExtension(safeFileName);
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("fileName", safeFileName);
        root.put("extension", ext);
        root.put("sizeBytes", sizeBytes);

        ObjectMapper mapper = objectMapper != null ? objectMapper : new ObjectMapper();
        try {
            if (fileBytes == null || fileBytes.length == 0) {
                root.put("previewType", "FILE");
            } else {
                switch (ext) {
                    case "csv", "tsv" -> populateTabular(
                            root,
                            parseDelimited(fileBytes, "tsv".equals(ext) ? '\t' : ',')
                    );
                    case "xlsx" -> populateTabular(root, parseXlsx(fileBytes));
                    case "json" -> populateTabular(root, parseJsonArray(fileBytes, mapper));
                    case "twb" -> populateTableau(root, parseTwbXml(new ByteArrayInputStream(fileBytes)));
                    case "twbx" -> populateTableau(root, parseTwbx(fileBytes));
                    default -> root.put("previewType", "FILE");
                }
            }
        } catch (Exception ex) {
            root.put("previewType", "FILE");
            root.put("parseWarning", ex.getClass().getSimpleName());
        }

        try {
            return mapper.writeValueAsString(root);
        } catch (Exception ex) {
            return "{\"fileName\":\"" + safeFileName.replace("\"", "") + "\",\"previewType\":\"FILE\"}";
        }
    }

    public static TabularData extractXlsxTabular(byte[] bytes) throws Exception {
        if (bytes == null || bytes.length == 0) {
            return new TabularData(List.of(), List.of(), 0);
        }
        return parseXlsx(bytes);
    }

    public static TabularData extractDelimitedTabular(byte[] bytes, char delimiter) throws Exception {
        if (bytes == null || bytes.length == 0) {
            return new TabularData(List.of(), List.of(), 0);
        }
        return parseDelimited(bytes, delimiter);
    }

    /**
     * Extracts up to {@link #MAX_PARSED_ROWS} (2,000) real tabular rows and inferred column schemas
     * for real-data Sheet Builder, Dashboard Designer, and Dashboard View rendering.
     */
    public static ExtractedDataset extractDataset(
            String fileName,
            byte[] fileBytes,
            ObjectMapper objectMapper
    ) {
        if (fileBytes == null || fileBytes.length == 0) {
            return new ExtractedDataset(List.of(), List.of(), 0, List.of());
        }
        String ext = FileUtil.getFileExtension(fileName != null ? fileName : "");
        ObjectMapper mapper = objectMapper != null ? objectMapper : new ObjectMapper();
        try {
            TabularData data = switch (ext) {
                case "csv", "tsv" -> parseDelimited(fileBytes, "tsv".equals(ext) ? '\t' : ',');
                case "xlsx" -> parseXlsx(fileBytes);
                case "json" -> parseJsonArray(fileBytes, mapper);
                case "twbx" -> parseTwbxEmbeddedTabular(fileBytes);
                default -> null;
            };
            if (data == null || data.columns.isEmpty()) {
                return new ExtractedDataset(List.of(), List.of(), 0, List.of());
            }
            List<ColumnSchema> schemas = inferColumnSchemas(data.columns, data.rows);
            return new ExtractedDataset(data.columns, schemas, data.totalRows, data.rows);
        } catch (Exception ex) {
            return new ExtractedDataset(List.of(), List.of(), 0, List.of());
        }
    }

    /**
     * Infers {@code dataType} (STRING, NUMBER, DATE, BOOLEAN) and BI {@code role}
     * (DIMENSION, MEASURE) for each column from observed non-blank cell values.
     */
    public static List<ColumnSchema> inferColumnSchemas(
            List<String> columns,
            List<Map<String, Object>> rows
    ) {
        if (columns == null || columns.isEmpty()) {
            return List.of();
        }
        List<Map<String, Object>> safeRows = rows != null ? rows : List.of();
        List<ColumnSchema> schemas = new ArrayList<>(columns.size());
        for (String col : columns) {
            String dataType = detectColumnDataType(safeRows, col);
            String role = ("NUMBER".equals(dataType) && !isIdentifierColumnName(col))
                    ? "MEASURE"
                    : "DIMENSION";
            schemas.add(new ColumnSchema(col, dataType, role));
        }
        return schemas;
    }

    /**
     * Normalizes numeric {@code MEASURE} cells in extracted rows into JSON-friendly {@link Number}
     * values ({@link Long} for exact integers, {@link Double} for decimals) while preserving blank
     * cells and keeping {@code DIMENSION} values untouched.
     */
    public static List<Map<String, Object>> normalizeMeasureValues(
            List<Map<String, Object>> rows,
            List<ColumnSchema> schemas
    ) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        Set<String> measureColumns = new HashSet<>();
        if (schemas != null) {
            for (ColumnSchema schema : schemas) {
                if (schema != null
                        && "MEASURE".equals(schema.role())
                        && "NUMBER".equals(schema.dataType())) {
                    measureColumns.add(schema.name());
                }
            }
        }
        if (measureColumns.isEmpty()) {
            return new ArrayList<>(rows);
        }
        List<Map<String, Object>> normalized = new ArrayList<>(rows.size());
        for (Map<String, Object> row : rows) {
            if (row == null) {
                continue;
            }
            Map<String, Object> copy = new LinkedHashMap<>(row.size());
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                String key = entry.getKey();
                Object val = entry.getValue();
                if (measureColumns.contains(key)) {
                    Number parsed = parseNumericValue(val);
                    copy.put(key, parsed != null ? parsed : val);
                } else {
                    copy.put(key, val);
                }
            }
            normalized.add(copy);
        }
        return normalized;
    }

    /**
     * Parses a cell value into a finite {@link Number} ({@link Long} for safe whole integers,
     * {@link Double} for decimals), or returns {@code null} for blank/non-numeric values.
     */
    public static Number parseNumericValue(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number num) {
            double val = num.doubleValue();
            return Double.isFinite(val) ? num : null;
        }
        Double parsed = parseDoubleOrNull(raw.toString());
        if (parsed == null) {
            return null;
        }
        if (parsed == 0.0) {
            return 0L;
        }
        if (parsed == Math.rint(parsed) && Math.abs(parsed) <= MAX_SAFE_JS_INTEGER) {
            return parsed.longValue();
        }
        return parsed;
    }

    private static void populateTabular(Map<String, Object> root, TabularData data) {
        if (data == null || data.columns.isEmpty()) {
            root.put("previewType", "FILE");
            return;
        }
        List<ColumnSchema> schemas = inferColumnSchemas(data.columns, data.rows);
        root.put("previewType", "TABULAR");
        root.put("columns", data.columns);
        root.put("columnSchemas", schemas);
        root.put("totalRows", data.totalRows);
        root.put("sampleRows", data.rows.subList(0, Math.min(MAX_SAMPLE_ROWS, data.rows.size())));
        buildChartSeries(root, data, schemas);
    }

    private static void populateTableau(Map<String, Object> root, TableauMeta meta) {
        root.put("previewType", "TABLEAU");
        root.put("sheets", meta.sheets);
        root.put("dashboards", meta.dashboards);
        root.put("datasources", meta.datasources);
    }

    private static void buildChartSeries(
            Map<String, Object> root,
            TabularData data,
            List<ColumnSchema> schemas
    ) {
        String labelCol = null;
        String secondaryLabelCol = null;
        String metricCol = null;

        for (ColumnSchema schema : schemas) {
            if ("MEASURE".equals(schema.role()) && metricCol == null) {
                metricCol = schema.name();
            } else if ("DIMENSION".equals(schema.role())) {
                if (labelCol == null) {
                    labelCol = schema.name();
                } else if (secondaryLabelCol == null) {
                    secondaryLabelCol = schema.name();
                }
            }
        }
        if (labelCol == null) {
            labelCol = data.columns.get(0);
        }

        root.put("labelColumn", labelCol);
        root.put("metricColumn", metricCol != null ? metricCol : "Số dòng");
        root.put("primarySeries", aggregateSeries(data.rows, labelCol, metricCol));

        if (secondaryLabelCol != null) {
            root.put("secondaryLabelColumn", secondaryLabelCol);
            root.put("secondarySeries", aggregateSeries(data.rows, secondaryLabelCol, metricCol));
        } else {
            root.put("secondarySeries", Collections.emptyList());
        }
    }

    private static String detectColumnDataType(List<Map<String, Object>> rows, String col) {
        int checked = 0;
        int numeric = 0;
        int dateMatches = 0;
        int boolMatches = 0;
        for (Map<String, Object> row : rows) {
            Object val = row.get(col);
            if (val == null) {
                continue;
            }
            if (val instanceof Boolean) {
                checked++;
                boolMatches++;
            } else if (val instanceof Number) {
                checked++;
                numeric++;
            } else {
                String text = val.toString().trim();
                if (text.isEmpty()) {
                    continue;
                }
                checked++;
                if (isBooleanLiteral(text)) {
                    boolMatches++;
                } else if (DATE_PATTERN.matcher(text).matches()) {
                    dateMatches++;
                } else if (parseDoubleOrNull(text) != null) {
                    numeric++;
                }
            }
            if (checked >= MAX_SCHEMA_SAMPLE_ROWS) {
                break;
            }
        }
        if (checked == 0) {
            return "STRING";
        }
        if (boolMatches * 2 >= checked) {
            return "BOOLEAN";
        }
        if (dateMatches * 2 >= checked) {
            return "DATE";
        }
        if (numeric * 2 >= checked) {
            return "NUMBER";
        }
        return "STRING";
    }

    private static boolean isBooleanLiteral(String text) {
        String lower = text.toLowerCase(Locale.ROOT);
        return "true".equals(lower)
                || "false".equals(lower)
                || "yes".equals(lower)
                || "no".equals(lower)
                || "có".equals(lower)
                || "không".equals(lower);
    }

    private static boolean isIdentifierColumnName(String col) {
        if (col == null || col.isBlank()) {
            return false;
        }
        String trimmed = col.trim();
        if (CAMEL_IDENTIFIER_SUFFIX_PATTERN.matcher(trimmed).matches()) {
            return true;
        }
        String ascii = stripAccents(trimmed);
        return IDENTIFIER_TOKEN_PATTERN.matcher(ascii).find();
    }

    private static String stripAccents(String input) {
        String replaced = input.replace('đ', 'd').replace('Đ', 'D');
        String normalized = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        return DIACRITICS_PATTERN.matcher(normalized).replaceAll("");
    }

    private static List<Map<String, Object>> aggregateSeries(
            List<Map<String, Object>> rows,
            String groupCol,
            String metricCol
    ) {
        Map<String, Double> totals = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            Object rawKey = row.get(groupCol);
            String key = rawKey != null && !rawKey.toString().isBlank() ? rawKey.toString().trim() : "(Trống)";
            double inc = 1.0;
            if (metricCol != null) {
                Object rawVal = row.get(metricCol);
                Double parsed = rawVal != null ? parseDoubleOrNull(rawVal.toString()) : null;
                inc = parsed != null ? parsed : 0.0;
            }
            totals.merge(key, inc, Double::sum);
        }
        List<Map<String, Object>> series = new ArrayList<>();
        totals.entrySet().stream()
                .sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
                .limit(MAX_CHART_ITEMS)
                .forEach(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", entry.getKey());
                    item.put("value", Math.round(entry.getValue() * 100.0) / 100.0);
                    series.add(item);
                });
        return series;
    }

    private static Double parseDoubleOrNull(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        // Reject padded identifier codes like "00123" or phone numbers like "0912345678"
        if (LEADING_ZERO_CODE_PATTERN.matcher(trimmed).matches()) {
            return null;
        }
        // Reject international phone numbers like "+84912345678"
        if (trimmed.startsWith("+") && trimmed.length() >= 9 && !trimmed.contains(".")) {
            return null;
        }
        String normalized = trimmed
                .replace("$", "")
                .replace("€", "")
                .replace("£", "")
                .replace("¥", "")
                .replace("₫", "")
                .replace("%", "")
                .replaceAll("(?i)\\b(vnd|usd|eur)\\b", "")
                .replace(",", "")
                .trim();
        if (normalized.isEmpty() || LEADING_ZERO_CODE_PATTERN.matcher(normalized).matches()) {
            return null;
        }
        try {
            double val = Double.parseDouble(normalized);
            return Double.isFinite(val) ? val : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static TabularData parseDelimited(byte[] bytes, char delimiter) throws Exception {
        List<String> columns = new ArrayList<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        int totalRows = 0;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new ByteArrayInputStream(bytes), StandardCharsets.UTF_8))) {
            String headerLine = null;
            String candidate;
            while ((candidate = reader.readLine()) != null) {
                if (!candidate.replace("\uFEFF", "").isBlank()) {
                    headerLine = candidate.replace("\uFEFF", "");
                    break;
                }
            }
            if (headerLine == null) {
                return new TabularData(columns, rows, 0);
            }
            char effectiveDelimiter = delimiter == ','
                    ? detectDelimiter(headerLine)
                    : delimiter;
            List<String> rawHeaders = splitCsvLine(headerLine, effectiveDelimiter);
            columns = normalizeUniqueHeaders(rawHeaders);

            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) {
                    continue;
                }
                List<String> vals = splitCsvLine(line, effectiveDelimiter);
                if (!hasNonBlankCell(vals)) {
                    continue;
                }
                totalRows++;
                if (rows.size() < MAX_PARSED_ROWS) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 0; i < columns.size(); i++) {
                        row.put(columns.get(i), i < vals.size() ? vals.get(i).trim() : "");
                    }
                    rows.add(row);
                }
            }
        }
        return new TabularData(columns, rows, totalRows);
    }

    private static char detectDelimiter(String headerLine) {
        int commas = countUnquotedChar(headerLine, ',');
        int semicolons = countUnquotedChar(headerLine, ';');
        int tabs = countUnquotedChar(headerLine, '\t');
        if (tabs > commas && tabs >= semicolons) {
            return '\t';
        }
        if (semicolons > commas) {
            return ';';
        }
        return ',';
    }

    private static int countUnquotedChar(String line, char target) {
        int count = 0;
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch == target && !inQuotes) {
                count++;
            }
        }
        return count;
    }

    private static List<String> normalizeUniqueHeaders(List<String> rawHeaders) {
        List<String> result = new ArrayList<>(rawHeaders.size());
        Map<String, Integer> seenCounts = new HashMap<>();
        for (int i = 0; i < rawHeaders.size(); i++) {
            String base = rawHeaders.get(i) != null ? rawHeaders.get(i).trim() : "";
            if (base.isEmpty()) {
                base = "Col_" + (i + 1);
            }
            int count = seenCounts.getOrDefault(base, 0) + 1;
            seenCounts.put(base, count);
            result.add(count == 1 ? base : base + " (" + count + ")");
        }
        return result;
    }

    private static boolean hasNonBlankCell(List<String> cells) {
        for (String cell : cells) {
            if (cell != null && !cell.isBlank()) {
                return true;
            }
        }
        return false;
    }

    public static List<String> splitCsvLine(String line, char delimiter) {
        List<String> tokens = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    current.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch == delimiter && !inQuotes) {
                tokens.add(current.toString());
                current.setLength(0);
            } else {
                current.append(ch);
            }
        }
        tokens.add(current.toString());
        return tokens;
    }

    private static TabularData parseJsonArray(byte[] bytes, ObjectMapper mapper) throws Exception {
        if (bytes.length > MAX_JSON_PARSE_BYTES) {
            return null;
        }
        JsonNode root = mapper.readTree(bytes);
        JsonNode arrayNode = root;
        if (root != null && root.isObject()) {
            for (String key : JSON_WRAPPER_KEYS) {
                JsonNode child = root.get(key);
                if (child != null && child.isArray()) {
                    arrayNode = child;
                    break;
                }
            }
        }
        if (arrayNode == null || !arrayNode.isArray() || arrayNode.isEmpty()) {
            return null;
        }
        Set<String> columnSet = new LinkedHashSet<>();
        int keyScanLimit = Math.min(arrayNode.size(), MAX_JSON_KEY_SCAN_ROWS);
        for (int i = 0; i < keyScanLimit; i++) {
            JsonNode item = arrayNode.get(i);
            if (item != null && item.isObject()) {
                item.fieldNames().forEachRemaining(columnSet::add);
            }
        }
        if (columnSet.isEmpty()) {
            return null;
        }
        List<String> columns = new ArrayList<>(columnSet);
        List<Map<String, Object>> rows = new ArrayList<>();
        int totalRows = 0;
        for (int i = 0; i < arrayNode.size(); i++) {
            JsonNode item = arrayNode.get(i);
            if (item == null || !item.isObject()) {
                continue;
            }
            totalRows++;
            if (rows.size() < MAX_PARSED_ROWS) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (String col : columns) {
                    JsonNode cell = item.get(col);
                    if (cell == null || cell.isNull()) {
                        row.put(col, "");
                    } else if (cell.isNumber()) {
                        row.put(col, cell.numberValue());
                    } else if (cell.isBoolean()) {
                        row.put(col, cell.booleanValue());
                    } else if (cell.isContainerNode()) {
                        row.put(col, mapper.writeValueAsString(cell));
                    } else {
                        row.put(col, cell.asText());
                    }
                }
                rows.add(row);
            }
        }
        return new TabularData(columns, rows, totalRows);
    }

    private static TabularData parseXlsx(byte[] bytes) throws Exception {
        List<String> sharedStrings = Collections.emptyList();
        Set<Integer> dateStyleIndices = Collections.emptySet();
        String firstSheetEntry = null;
        boolean hasSheet1 = false;

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String name = entry.getName().toLowerCase(Locale.ROOT);
                if ("xl/sharedstrings.xml".equals(name)) {
                    byte[] payload = readBoundedBytes(zis, MAX_EMBEDDED_FILE_BYTES);
                    if (payload != null) {
                        sharedStrings = parseSharedStrings(new ByteArrayInputStream(payload));
                    }
                } else if ("xl/styles.xml".equals(name)) {
                    byte[] payload = readBoundedBytes(zis, MAX_JSON_PARSE_BYTES);
                    if (payload != null) {
                        dateStyleIndices = parseXlsxDateStyleIndices(new ByteArrayInputStream(payload));
                    }
                } else if (name.startsWith("xl/worksheets/sheet") && name.endsWith(".xml")) {
                    if ("xl/worksheets/sheet1.xml".equals(name)) {
                        hasSheet1 = true;
                    }
                    if (firstSheetEntry == null) {
                        firstSheetEntry = name;
                    }
                }
            }
        }

        String targetSheet = hasSheet1 ? "xl/worksheets/sheet1.xml" : firstSheetEntry;
        if (targetSheet == null) {
            return null;
        }

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (targetSheet.equals(entry.getName().toLowerCase(Locale.ROOT))) {
                    return parseXlsxSheet(zis, sharedStrings, dateStyleIndices);
                }
            }
        }
        return null;
    }

    private static Set<Integer> parseXlsxDateStyleIndices(InputStream is) throws Exception {
        Set<Integer> customDateFmtIds = new HashSet<>();
        Set<Integer> dateStyleIndices = new HashSet<>();
        XMLInputFactory factory = createSafeXmlFactory();
        XMLStreamReader reader = factory.createXMLStreamReader(is);
        boolean inCellXfs = false;
        int cellXfIndex = 0;

        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    String local = reader.getLocalName();
                    if ("numFmt".equals(local)) {
                        int id = parseIntOrDefault(reader.getAttributeValue(null, "numFmtId"), -1);
                        String code = reader.getAttributeValue(null, "formatCode");
                        if (id >= 0 && isDateFormatCode(code)) {
                            customDateFmtIds.add(id);
                        }
                    } else if ("cellXfs".equals(local)) {
                        inCellXfs = true;
                        cellXfIndex = 0;
                    } else if ("xf".equals(local) && inCellXfs) {
                        int numFmtId = parseIntOrDefault(reader.getAttributeValue(null, "numFmtId"), -1);
                        if (isBuiltInDateNumFmtId(numFmtId) || customDateFmtIds.contains(numFmtId)) {
                            dateStyleIndices.add(cellXfIndex);
                        }
                        cellXfIndex++;
                    }
                } else if (event == XMLStreamConstants.END_ELEMENT && "cellXfs".equals(reader.getLocalName())) {
                    inCellXfs = false;
                }
            }
        } finally {
            reader.close();
        }
        return dateStyleIndices;
    }

    private static boolean isBuiltInDateNumFmtId(int id) {
        return (id >= 14 && id <= 22)
                || (id >= 27 && id <= 36)
                || (id >= 45 && id <= 47)
                || (id >= 50 && id <= 58);
    }

    private static boolean isDateFormatCode(String formatCode) {
        if (formatCode == null || formatCode.isBlank()) {
            return false;
        }
        String firstSection = formatCode.split(";", 2)[0];
        String cleaned = EXCEL_FORMAT_STRIP_PATTERN.matcher(firstSection)
                .replaceAll("")
                .toLowerCase(Locale.ROOT);
        if (cleaned.indexOf('y') >= 0 || cleaned.indexOf('d') >= 0) {
            return true;
        }
        return cleaned.indexOf('m') >= 0
                && (cleaned.indexOf('/') >= 0 || cleaned.indexOf('-') >= 0 || cleaned.indexOf(':') >= 0);
    }

    private static String formatExcelSerialDate(String rawVal) {
        if (rawVal == null || rawVal.isBlank()) {
            return rawVal;
        }
        try {
            double serial = Double.parseDouble(rawVal.trim());
            if (!Double.isFinite(serial) || serial < 1.0 || serial >= MAX_EXCEL_SERIAL_DATE) {
                return rawVal;
            }
            long days = (long) Math.floor(serial);
            long seconds = Math.round((serial - days) * 86_400.0);
            if (seconds >= 86_400L) {
                days++;
                seconds = 0L;
            }
            LocalDate date = days >= 60L
                    ? EXCEL_EPOCH_1900.plusDays(days)
                    : EXCEL_EPOCH_PRE_LEAP_BUG.plusDays(days);
            if (seconds == 0L) {
                return date.toString();
            }
            return date + " " + LocalTime.ofSecondOfDay(seconds).format(TIME_FORMATTER);
        } catch (NumberFormatException ex) {
            return rawVal;
        }
    }

    private static int parseIntOrDefault(String raw, int fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static List<String> parseSharedStrings(InputStream is) throws Exception {
        List<String> strings = new ArrayList<>();
        XMLInputFactory factory = createSafeXmlFactory();
        XMLStreamReader reader = factory.createXMLStreamReader(is);
        StringBuilder current = null;
        try {
            while (reader.hasNext() && strings.size() < MAX_SHARED_STRINGS) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    String local = reader.getLocalName();
                    if ("si".equals(local)) {
                        current = new StringBuilder();
                    } else if ("t".equals(local) && current != null) {
                        current.append(reader.getElementText());
                    }
                } else if (event == XMLStreamConstants.END_ELEMENT && "si".equals(reader.getLocalName())) {
                    strings.add(current != null ? current.toString() : "");
                    current = null;
                }
            }
        } finally {
            reader.close();
        }
        return strings;
    }

    private static TabularData parseXlsxSheet(
            InputStream is,
            List<String> sharedStrings,
            Set<Integer> dateStyleIndices
    ) throws Exception {
        XMLInputFactory factory = createSafeXmlFactory();
        XMLStreamReader reader = factory.createXMLStreamReader(is);
        List<String> columns = new ArrayList<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        List<String> currentRow = null;
        boolean currentRowHasValue = false;
        String currentType = null;
        int currentStyleIdx = -1;
        int currentColIdx = -1;
        int totalRows = 0;

        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    String local = reader.getLocalName();
                    if ("row".equals(local)) {
                        currentRow = (columns.isEmpty() || rows.size() < MAX_PARSED_ROWS) ? new ArrayList<>() : null;
                        currentRowHasValue = false;
                        currentColIdx = -1;
                    } else if ("c".equals(local)) {
                        currentType = reader.getAttributeValue(null, "t");
                        currentStyleIdx = parseIntOrDefault(reader.getAttributeValue(null, "s"), -1);
                        if (currentRow != null) {
                            String ref = reader.getAttributeValue(null, "r");
                            int targetIdx = ref != null ? columnIndexFromRef(ref) : currentColIdx + 1;
                            while (currentRow.size() <= targetIdx) {
                                currentRow.add("");
                            }
                            currentColIdx = targetIdx;
                        }
                    } else if ("v".equals(local)) {
                        String rawVal = reader.getElementText();
                        if ("s".equals(currentType)) {
                            int idx = parseIntOrDefault(rawVal, -1);
                            rawVal = idx >= 0 && idx < sharedStrings.size() ? sharedStrings.get(idx) : "";
                        } else if ("b".equals(currentType)) {
                            rawVal = "1".equals(rawVal.trim()) ? "true" : "false";
                        } else if ((currentType == null || "n".equals(currentType))
                                && dateStyleIndices.contains(currentStyleIdx)) {
                            rawVal = formatExcelSerialDate(rawVal);
                        }
                        if (!rawVal.isBlank()) {
                            currentRowHasValue = true;
                        }
                        if (currentRow != null && currentColIdx >= 0) {
                            currentRow.set(currentColIdx, rawVal);
                        }
                    } else if ("is".equals(local)) {
                        String inlineVal = readInlineString(reader);
                        if (!inlineVal.isBlank()) {
                            currentRowHasValue = true;
                        }
                        if (currentRow != null && currentColIdx >= 0) {
                            currentRow.set(currentColIdx, inlineVal);
                        }
                    }
                } else if (event == XMLStreamConstants.END_ELEMENT && "row".equals(reader.getLocalName())) {
                    if (currentRowHasValue) {
                        if (columns.isEmpty() && currentRow != null) {
                            columns = normalizeUniqueHeaders(currentRow);
                        } else if (!columns.isEmpty()) {
                            totalRows++;
                            if (currentRow != null && rows.size() < MAX_PARSED_ROWS) {
                                Map<String, Object> map = new LinkedHashMap<>();
                                for (int i = 0; i < columns.size(); i++) {
                                    map.put(columns.get(i), i < currentRow.size() ? currentRow.get(i).trim() : "");
                                }
                                rows.add(map);
                            }
                        }
                    }
                    currentRow = null;
                    currentRowHasValue = false;
                }
            }
        } finally {
            reader.close();
        }
        return new TabularData(columns, rows, totalRows);
    }

    private static String readInlineString(XMLStreamReader reader) throws Exception {
        StringBuilder sb = new StringBuilder();
        while (reader.hasNext()) {
            int event = reader.next();
            if (event == XMLStreamConstants.START_ELEMENT && "t".equals(reader.getLocalName())) {
                sb.append(reader.getElementText());
            } else if (event == XMLStreamConstants.END_ELEMENT && "is".equals(reader.getLocalName())) {
                break;
            }
        }
        return sb.toString();
    }

    private static int columnIndexFromRef(String ref) {
        int col = 0;
        for (int i = 0; i < ref.length(); i++) {
            char ch = ref.charAt(i);
            if (Character.isLetter(ch)) {
                col = col * 26 + (Character.toUpperCase(ch) - 'A' + 1);
            } else {
                break;
            }
        }
        return Math.max(0, col - 1);
    }

    private static TabularData parseTwbxEmbeddedTabular(byte[] bytes) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) {
                    continue;
                }
                String name = entry.getName().toLowerCase(Locale.ROOT);
                if (name.endsWith(".xlsx")) {
                    byte[] payload = readBoundedBytes(zis, MAX_EMBEDDED_FILE_BYTES);
                    return payload != null ? parseXlsx(payload) : null;
                }
                if (name.endsWith(".csv") || name.endsWith(".tsv")) {
                    byte[] payload = readBoundedBytes(zis, MAX_EMBEDDED_FILE_BYTES);
                    return payload != null ? parseDelimited(payload, name.endsWith(".tsv") ? '\t' : ',') : null;
                }
            }
        }
        return null;
    }

    private static byte[] readBoundedBytes(InputStream is, int maxBytes) throws Exception {
        byte[] chunk = is.readNBytes(maxBytes + 1);
        return chunk.length > maxBytes ? null : chunk;
    }

    private static TableauMeta parseTwbx(byte[] bytes) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.getName().toLowerCase(Locale.ROOT).endsWith(".twb")) {
                    return parseTwbXml(zis);
                }
            }
        }
        return new TableauMeta(Collections.emptyList(), Collections.emptyList(), Collections.emptyList());
    }

    private static TableauMeta parseTwbXml(InputStream is) throws Exception {
        List<String> sheets = new ArrayList<>();
        List<String> dashboards = new ArrayList<>();
        List<String> datasources = new ArrayList<>();
        XMLInputFactory factory = createSafeXmlFactory();
        XMLStreamReader reader = factory.createXMLStreamReader(is);
        try {
            while (reader.hasNext()) {
                if (reader.next() == XMLStreamConstants.START_ELEMENT) {
                    String local = reader.getLocalName();
                    String name = reader.getAttributeValue(null, "name");
                    String caption = reader.getAttributeValue(null, "caption");
                    if ("worksheet".equals(local) && name != null && !sheets.contains(name)) {
                        sheets.add(name);
                    } else if ("dashboard".equals(local) && name != null && !dashboards.contains(name)) {
                        dashboards.add(name);
                    } else if ("datasource".equals(local)) {
                        String dsName = caption != null && !caption.isBlank() ? caption : name;
                        if (dsName != null && !"Parameters".equals(dsName) && !datasources.contains(dsName)) {
                            datasources.add(dsName);
                        }
                    }
                }
            }
        } finally {
            reader.close();
        }
        return new TableauMeta(sheets, dashboards, datasources);
    }

    private static XMLInputFactory createSafeXmlFactory() {
        XMLInputFactory factory = XMLInputFactory.newInstance();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        return factory;
    }

    public record ColumnSchema(String name, String dataType, String role) {
    }

    public record TabularData(List<String> columns, List<Map<String, Object>> rows, int totalRows) {
    }

    public record ExtractedDataset(
            List<String> columns,
            List<ColumnSchema> columnSchemas,
            int totalRows,
            List<Map<String, Object>> rows
    ) {
    }

    private record TableauMeta(List<String> sheets, List<String> dashboards, List<String> datasources) {
    }
}
