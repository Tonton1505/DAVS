package vn.edu.davs.backend.service;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Component;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.common.exception.FieldErrorItem;
import vn.edu.davs.backend.enu.ErrorCode;

/**
 * Validates and classifies user-submitted SQL before execution against MySQL or
 * sandboxed Workbook datasets (Stage 4 — SQL Query Workspace).
 */
@Component
public class SqlSafetyValidator {

    private static final int MAX_SQL_LENGTH = 20_000;

    private static final Set<String> FORBIDDEN_TOP_LEVEL_KEYWORDS = Set.of(
            "SET",
            "SHOW",
            "REPLACE",
            "USE",
            "EXPLAIN"
    );

    private static final Set<String> FORBIDDEN_KEYWORDS = Set.of(
            "DROP",
            "TRUNCATE",
            "ALTER",
            "CREATE",
            "GRANT",
            "REVOKE",
            "COPY",
            "CALL",
            "DO",
            "EXECUTE",
            "PREPARE",
            "DEALLOCATE",
            "LOAD",
            "OUTFILE",
            "DUMPFILE",
            "SHUTDOWN",
            "KILL",
            "VACUUM",
            "REINDEX",
            "UNLOCK",
            "ATTACH",
            "DETACH",
            "RENAME"
    );

    private static final Set<String> DUAL_USE_DDL_KEYWORDS = Set.of(
            "CLUSTER",
            "MERGE",
            "LOCK"
    );

    private static final Set<String> TABLE_INTRODUCER_KEYWORDS = Set.of(
            "FROM",
            "JOIN",
            "INTO",
            "UPDATE",
            "USING",
            "TABLE"
    );

    private static final Set<String> TABLE_CLAUSE_TERMINATORS = Set.of(
            "WHERE",
            "SET",
            "VALUES",
            "SELECT",
            "GROUP",
            "ORDER",
            "HAVING",
            "LIMIT",
            "OFFSET",
            "ON",
            "UNION",
            "INTERSECT",
            "EXCEPT",
            "WINDOW",
            "FETCH",
            "FOR",
            "RETURNING",
            "DEFAULT",
            "WITH"
    );

    private static final Set<String> FORBIDDEN_FUNCTIONS = Set.of(
            "PG_SLEEP",
            "PG_READ_FILE",
            "PG_READ_BINARY_FILE",
            "PG_LS_DIR",
            "PG_TERMINATE_BACKEND",
            "PG_CANCEL_BACKEND",
            "LO_IMPORT",
            "LO_EXPORT",
            "LOAD_FILE",
            "SLEEP",
            "BENCHMARK"
    );

    private static final Set<String> PROTECTED_SYSTEM_SCHEMAS = Set.of(
            "INFORMATION_SCHEMA",
            "PG_CATALOG",
            "PERFORMANCE_SCHEMA",
            "MYSQL",
            "SYS"
    );

    private static final Set<String> PROTECTED_DAVS_TABLES = Set.of(
            "USERS",
            "USER_GROUPS",
            "GROUPS",
            "GROUP_MEMBERS",
            "PERMISSIONS",
            "RESOURCE_PERMISSIONS",
            "PERMISSION_RULES",
            "PROJECTS",
            "WORKBOOKS",
            "WORKBOOK_VERSIONS",
            "DASHBOARDS",
            "DASHBOARD_TILES",
            "SHEETS",
            "DATA_SOURCES",
            "DATASOURCE_CONNECTIONS",
            "USER_ROW_FILTERS",
            "AUDIT_LOGS",
            "LOGIN_ATTEMPTS",
            "REFRESH_TOKENS",
            "MFA_SECRETS",
            "SYSTEM_SETTINGS",
            "LICENSE_POOLS",
            "USER_FAVORITES",
            "USER_RECENT_VIEWS",
            "COLLECTIONS",
            "COLLECTION_ITEMS",
            "COMMENTS",
            "CUSTOM_VIEWS",
            "LABELS",
            "RESOURCE_LABELS",
            "MYSQL_CONNECTIONS",
            "DATA_PIPELINES",
            "PIPELINE_RUNS",
            "SQL_QUERY_HISTORY",
            "AI_TRAINING_JOBS",
            "USER_NOTIFICATIONS",
            "KPI_ALERTS",
            "DASHBOARD_STORIES",
            "FLYWAY_SCHEMA_HISTORY"
    );

    /**
     * Supported SQL DML statement categories in the SQL Query Workspace.
     */
    public enum SqlStatementType {
        SELECT,
        UPDATE,
        DELETE,
        INSERT
    }

    /**
     * Validated, single-statement SQL payload with comments stripped and trailing semicolon removed.
     */
    public record SqlValidationResult(
            SqlStatementType statementType,
            String normalizedSql
    ) {
    }

    /**
     * Strips comments safely, enforces single-statement execution, blocks DDL/DCL and
     * internal DAVS/PostgreSQL/MySQL system tables, and classifies the SQL operation.
     */
    public SqlValidationResult validateAndClassify(String rawSql) {
        return validateAndClassify(rawSql, "WORKBOOK");
    }

    /**
     * Strips comments safely, enforces single-statement execution, blocks DDL/DCL and
     * internal system tables, and classifies the SQL operation.
     *
     * <p>In {@code WORKBOOK} mode (isolated PostgreSQL session), all internal DAVS application
     * tables are blocked. In {@code MYSQL} mode (user's own external MySQL database), MySQL
     * system schemas remain blocked while user-defined tables (e.g. {@code users}, {@code projects})
     * are allowed for querying and DML.
     */
    public SqlValidationResult validateAndClassify(String rawSql, String sourceType) {
        boolean enforceDavsTableBlock = sourceType == null || !"MYSQL".equalsIgnoreCase(sourceType.trim());
        if (rawSql == null || rawSql.isBlank()) {
            throw invalidSql("Câu lệnh SQL không được để trống.");
        }
        if (rawSql.length() > MAX_SQL_LENGTH) {
            throw invalidSql("Câu lệnh SQL vượt quá độ dài tối đa 20.000 ký tự.");
        }

        String stripped = stripCommentsAndCheckSingleStatement(rawSql);
        String trimmed = stripped.trim();
        if (trimmed.isEmpty()) {
            throw invalidSql("Câu lệnh SQL không được để trống.");
        }

        List<Token> tokens = tokenizeOutsideSingleQuotes(trimmed);
        if (tokens.isEmpty()) {
            throw invalidSql("Không nhận diện được câu lệnh SQL hợp lệ.");
        }

        String firstKeyword = tokens.get(0).upperUnquoted();
        SqlStatementType statementType = switch (firstKeyword) {
            case "SELECT", "WITH" -> SqlStatementType.SELECT;
            case "UPDATE" -> SqlStatementType.UPDATE;
            case "DELETE" -> SqlStatementType.DELETE;
            case "INSERT" -> SqlStatementType.INSERT;
            default -> {
                if (FORBIDDEN_KEYWORDS.contains(firstKeyword)
                        || DUAL_USE_DDL_KEYWORDS.contains(firstKeyword)
                        || FORBIDDEN_TOP_LEVEL_KEYWORDS.contains(firstKeyword)) {
                    throw blockedSql("Không được phép thực thi lệnh `" + firstKeyword + "` trong SQL Workspace.");
                }
                throw blockedSql("Chỉ hỗ trợ các câu lệnh SELECT, WITH, INSERT, UPDATE, DELETE.");
            }
        };

        boolean inTableRefClause = false;
        boolean afterAsAlias = false;
        Deque<Boolean> tableRefStack = new ArrayDeque<>();
        for (int i = 0; i < tokens.size(); i++) {
            Token token = tokens.get(i);
            String upper = token.upperUnquoted();

            if (token.punctuation()) {
                if ("(".equals(token.rawUnquoted())) {
                    tableRefStack.push(inTableRefClause);
                    afterAsAlias = false;
                } else if (")".equals(token.rawUnquoted())) {
                    inTableRefClause = !tableRefStack.isEmpty() && tableRefStack.pop();
                    afterAsAlias = false;
                } else if (",".equals(token.rawUnquoted())) {
                    afterAsAlias = false;
                }
                continue;
            }

            if (!token.quotedIdentifier() && FORBIDDEN_KEYWORDS.contains(upper)) {
                throw blockedSql("Câu lệnh chứa từ khóa bị cấm vì lý do an toàn: `" + upper + "`.");
            }
            if (!token.quotedIdentifier() && DUAL_USE_DDL_KEYWORDS.contains(upper)) {
                String nextUpper = nextNonPunctuationUpper(tokens, i);
                boolean isDdlForm = ("LOCK".equals(upper)
                        && ("TABLE".equals(nextUpper) || "TABLES".equals(nextUpper) || "IN".equals(nextUpper)))
                        || ("MERGE".equals(upper) && "INTO".equals(nextUpper))
                        || ("CLUSTER".equals(upper) && ("USING".equals(nextUpper) || "VERBOSE".equals(nextUpper)));
                if (isDdlForm) {
                    throw blockedSql("Câu lệnh chứa từ khóa bị cấm vì lý do an toàn: `" + upper + "`.");
                }
            }
            if (!token.quotedIdentifier() && FORBIDDEN_FUNCTIONS.contains(upper)) {
                throw blockedSql("Không được phép gọi hàm hệ thống: `" + upper + "`.");
            }
            if (upper.startsWith("PG_") || PROTECTED_SYSTEM_SCHEMAS.contains(upper)) {
                throw blockedSql("Không được phép truy cập schema hoặc đối tượng hệ thống: `" + token.rawUnquoted() + "`.");
            }

            if (!token.quotedIdentifier() && "AS".equals(upper)) {
                afterAsAlias = true;
                continue;
            }

            if (!token.quotedIdentifier() && TABLE_INTRODUCER_KEYWORDS.contains(upper)) {
                inTableRefClause = true;
                afterAsAlias = false;
                continue;
            }

            if (!token.quotedIdentifier() && TABLE_CLAUSE_TERMINATORS.contains(upper)) {
                inTableRefClause = false;
                afterAsAlias = false;
                continue;
            }

            if (enforceDavsTableBlock && inTableRefClause && !afterAsAlias && PROTECTED_DAVS_TABLES.contains(upper)) {
                throw blockedSql("Không được phép truy cập bảng hệ thống DAVS: `" + token.rawUnquoted() + "`.");
            }
            afterAsAlias = false;
        }

        if ("WITH".equals(firstKeyword) && !containsTopLevelSelect(tokens)) {
            throw blockedSql("Biểu thức WITH chỉ được dùng kết hợp với truy vấn SELECT.");
        }

        return new SqlValidationResult(statementType, trimmed);
    }

    private static String nextNonPunctuationUpper(List<Token> tokens, int currentIndex) {
        for (int j = currentIndex + 1; j < tokens.size(); j++) {
            Token t = tokens.get(j);
            if (!t.punctuation()) {
                return t.quotedIdentifier() ? "" : t.upperUnquoted();
            }
        }
        return "";
    }

    /**
     * Wraps a {@code SELECT} query with a safe outer row cap unless it already declares a smaller LIMIT.
     */
    public String applySelectRowLimit(String normalizedSelectSql, int maxRows) {
        if (normalizedSelectSql == null || normalizedSelectSql.isBlank()) {
            return normalizedSelectSql;
        }
        int safeCap = Math.max(1, maxRows);
        return "SELECT * FROM (" + normalizedSelectSql + ") AS _davs_sql_result LIMIT " + safeCap;
    }

    private static boolean containsTopLevelSelect(List<Token> tokens) {
        for (int i = 1; i < tokens.size(); i++) {
            Token tok = tokens.get(i);
            if (!tok.quotedIdentifier() && "SELECT".equals(tok.upperUnquoted())) {
                return true;
            }
        }
        return false;
    }

    private static String stripCommentsAndCheckSingleStatement(String rawSql) {
        StringBuilder sb = new StringBuilder(rawSql.length());
        int len = rawSql.length();
        boolean inSingleQuote = false;
        boolean inDoubleQuote = false;
        boolean inBacktick = false;
        boolean terminatedBySemicolon = false;

        int i = 0;
        while (i < len) {
            char c = rawSql.charAt(i);
            char next = i + 1 < len ? rawSql.charAt(i + 1) : '\0';

            if (inSingleQuote) {
                sb.append(c);
                if (c == '\\' && next != '\0') {
                    sb.append(next);
                    i += 2;
                    continue;
                }
                if (c == '\'' && next == '\'') {
                    sb.append(next);
                    i += 2;
                    continue;
                }
                if (c == '\'') {
                    inSingleQuote = false;
                }
                i++;
                continue;
            }

            if (inDoubleQuote) {
                sb.append(c);
                if (c == '"' && next == '"') {
                    sb.append(next);
                    i += 2;
                    continue;
                }
                if (c == '"') {
                    inDoubleQuote = false;
                }
                i++;
                continue;
            }

            if (inBacktick) {
                sb.append(c);
                if (c == '`' && next == '`') {
                    sb.append(next);
                    i += 2;
                    continue;
                }
                if (c == '`') {
                    inBacktick = false;
                }
                i++;
                continue;
            }

            // Line comments: -- ... or # ...
            if ((c == '-' && next == '-') || c == '#') {
                sb.append(' ');
                while (i < len && rawSql.charAt(i) != '\n' && rawSql.charAt(i) != '\r') {
                    i++;
                }
                continue;
            }

            // Block comments: /* ... */
            if (c == '/' && next == '*') {
                int end = rawSql.indexOf("*/", i + 2);
                if (end < 0) {
                    throw invalidSql("Ghi chú khối `/* ... */` chưa được đóng đúng cú pháp.");
                }
                sb.append(' ');
                i = end + 2;
                continue;
            }

            if (c == ';') {
                if (terminatedBySemicolon) {
                    throw blockedSql("Không cho phép chạy nhiều câu lệnh SQL cùng lúc.");
                }
                terminatedBySemicolon = true;
                i++;
                continue;
            }

            if (!Character.isWhitespace(c) && terminatedBySemicolon) {
                throw blockedSql("Không cho phép chạy nhiều câu lệnh SQL cùng lúc (phát hiện lệnh sau dấu `;`).");
            }

            if (c == '\'') {
                inSingleQuote = true;
            } else if (c == '"') {
                inDoubleQuote = true;
            } else if (c == '`') {
                inBacktick = true;
            }
            sb.append(c);
            i++;
        }

        if (inSingleQuote || inDoubleQuote || inBacktick) {
            throw invalidSql("Chuỗi ký tự hoặc tên cột/bảng chưa đóng dấu ngoặc đúng cú pháp.");
        }

        return sb.toString();
    }

    private static List<Token> tokenizeOutsideSingleQuotes(String sql) {
        List<Token> tokens = new ArrayList<>();
        int len = sql.length();
        int i = 0;

        while (i < len) {
            char c = sql.charAt(i);
            if (c == '\'') {
                i = skipSingleQuotedLiteral(sql, i);
                continue;
            }
            if (c == '"' || c == '`') {
                int end = findClosingQuote(sql, i, c);
                String inner = sql.substring(i + 1, end);
                tokens.add(new Token(inner, true, false));
                i = end + 1;
                continue;
            }
            if (Character.isLetter(c) || c == '_') {
                int start = i;
                while (i < len) {
                    char cur = sql.charAt(i);
                    if (Character.isLetterOrDigit(cur) || cur == '_') {
                        i++;
                    } else {
                        break;
                    }
                }
                tokens.add(new Token(sql.substring(start, i), false, false));
                continue;
            }
            if (c == ',' || c == '.' || c == '(' || c == ')') {
                tokens.add(new Token(String.valueOf(c), false, true));
            }
            i++;
        }
        return tokens;
    }

    private static int skipSingleQuotedLiteral(String sql, int startQuoteIdx) {
        int i = startQuoteIdx + 1;
        int len = sql.length();
        while (i < len) {
            char cur = sql.charAt(i);
            char next = i + 1 < len ? sql.charAt(i + 1) : '\0';
            if (cur == '\\' && next != '\0') {
                i += 2;
                continue;
            }
            if (cur == '\'' && next == '\'') {
                i += 2;
                continue;
            }
            if (cur == '\'') {
                return i + 1;
            }
            i++;
        }
        return len;
    }

    private static int findClosingQuote(String sql, int startIdx, char quoteChar) {
        int i = startIdx + 1;
        int len = sql.length();
        while (i < len) {
            char cur = sql.charAt(i);
            char next = i + 1 < len ? sql.charAt(i + 1) : '\0';
            if (cur == quoteChar && next == quoteChar) {
                i += 2;
                continue;
            }
            if (cur == quoteChar) {
                return i;
            }
            i++;
        }
        return len - 1;
    }

    private static DavsException invalidSql(String message) {
        return DavsException.withMessage(
                ErrorCode.ERR_VIZ_01,
                message,
                List.of(new FieldErrorItem("sql", message))
        );
    }

    private static DavsException blockedSql(String message) {
        return DavsException.withMessage(
                ErrorCode.ERR_PRJ_08,
                message,
                List.of(new FieldErrorItem("sql", message))
        );
    }

    private record Token(String rawUnquoted, boolean quotedIdentifier, boolean punctuation) {
        String upperUnquoted() {
            return rawUnquoted.toUpperCase(Locale.ROOT);
        }
    }
}
