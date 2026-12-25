package vn.edu.davs.backend.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.service.SqlSafetyValidator.SqlStatementType;
import vn.edu.davs.backend.service.SqlSafetyValidator.SqlValidationResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Unit tests for Stage 4 {@link SqlSafetyValidator}.
 */
class SqlSafetyValidatorTests {

    private SqlSafetyValidator validator;

    @BeforeEach
    void setUp() {
        validator = new SqlSafetyValidator();
    }

    @Test
    void allowsSafeSelectUpdateDeleteInsertAndStripsTrailingSemicolon() {
        SqlValidationResult select = validator.validateAndClassify(
                "/* revenue summary */\nSELECT region, SUM(revenue) AS total FROM sales_data GROUP BY region;\n"
        );
        assertThat(select.statementType()).isEqualTo(SqlStatementType.SELECT);
        assertThat(select.normalizedSql()).startsWith("SELECT region");
        assertThat(select.normalizedSql()).doesNotEndWith(";");

        SqlValidationResult cte = validator.validateAndClassify(
                "WITH top_regions AS (SELECT region FROM orders) SELECT * FROM top_regions"
        );
        assertThat(cte.statementType()).isEqualTo(SqlStatementType.SELECT);

        SqlValidationResult update = validator.validateAndClassify(
                "UPDATE orders SET status = 'COMPLETED', region = REPLACE(region, ' ', '') WHERE amount > 100;"
        );
        assertThat(update.statementType()).isEqualTo(SqlStatementType.UPDATE);

        SqlValidationResult delete = validator.validateAndClassify(
                "DELETE FROM orders WHERE status = 'CANCELLED'"
        );
        assertThat(delete.statementType()).isEqualTo(SqlStatementType.DELETE);

        SqlValidationResult insert = validator.validateAndClassify(
                "INSERT INTO orders (region, amount) VALUES ('Miền Bắc', 500)"
        );
        assertThat(insert.statementType()).isEqualTo(SqlStatementType.INSERT);
    }

    @Test
    void allowsSystemTableWordsInsideSingleQuotedStrings() {
        SqlValidationResult result = validator.validateAndClassify(
                "SELECT 'DROP TABLE users; pg_sleep(5)' AS note, category FROM sales_orders WHERE tag <> 'TRUNCATE'"
        );
        assertThat(result.statementType()).isEqualTo(SqlStatementType.SELECT);
    }

    @Test
    void blocksDestructiveDdlAndDclStatementsIncludingCommentBypass() {
        for (String dangerous : new String[]{
                "DROP DATABASE davs;",
                "DROP/*bypass*/TABLE orders",
                "TRUNCATE TABLE orders",
                "GRANT ALL PRIVILEGES ON orders TO attacker",
                "ALTER TABLE orders ADD COLUMN secret TEXT",
                "COPY orders TO '/tmp/out.csv'",
                "SET statement_timeout = 0"
        }) {
            assertThatThrownBy(() -> validator.validateAndClassify(dangerous))
                    .as("Expected block for: %s", dangerous)
                    .isInstanceOf(DavsException.class)
                    .extracting(e -> ((DavsException) e).getErrorCode())
                    .isEqualTo(ErrorCode.ERR_PRJ_08);
        }
    }

    @Test
    void blocksStackedMultipleStatementsAndProtectedDavsOrSystemTables() {
        assertThatThrownBy(() -> validator.validateAndClassify("SELECT * FROM orders; DROP TABLE users;"))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_08);

        for (String forbiddenQuery : new String[]{
                "SELECT email, password_hash FROM users",
                "SELECT * FROM public.\"users\"",
                "SELECT * FROM `mysql`.`user`",
                "SELECT * FROM information_schema.tables",
                "SELECT pg_read_file('/etc/passwd')",
                "SELECT * FROM audit_logs",
                "DELETE FROM permissions WHERE id IS NOT NULL",
                "UPDATE mysql_connections SET host = 'evil.com'"
        }) {
            assertThatThrownBy(() -> validator.validateAndClassify(forbiddenQuery))
                    .as("Expected system table block for: %s", forbiddenQuery)
                    .isInstanceOf(DavsException.class)
                    .extracting(e -> ((DavsException) e).getErrorCode())
                    .isEqualTo(ErrorCode.ERR_PRJ_08);
        }
    }

    @Test
    void rejectsBlankUnclosedCommentsAndAppliesRowCap() {
        assertThatThrownBy(() -> validator.validateAndClassify("   -- only comment"))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_VIZ_01);

        assertThatThrownBy(() -> validator.validateAndClassify("SELECT * FROM orders /* unclosed"))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_VIZ_01);

        assertThat(validator.applySelectRowLimit("SELECT * FROM orders", 1000))
                .isEqualTo("SELECT * FROM (SELECT * FROM orders) AS _davs_sql_result LIMIT 1000");
    }

    @Test
    void allowsExternalUserTableNamesInMySqlModeWhileBlockingSystemSchemasAndDdl() {
        SqlValidationResult mysqlUsers = validator.validateAndClassify(
                "SELECT id, full_name FROM users WHERE status = 'ACTIVE'",
                "MYSQL"
        );
        assertThat(mysqlUsers.statementType()).isEqualTo(SqlStatementType.SELECT);

        assertThatThrownBy(() -> validator.validateAndClassify("SELECT * FROM mysql.user", "MYSQL"))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_08);

        assertThatThrownBy(() -> validator.validateAndClassify("DROP TABLE users", "MYSQL"))
                .isInstanceOf(DavsException.class)
                .extracting(e -> ((DavsException) e).getErrorCode())
                .isEqualTo(ErrorCode.ERR_PRJ_08);
    }

    @Test
    void allowsAnalyticsAliasesAndColumnsNamedClusterOrProtectedTableNamesOutsideFromClause() {
        assertThat(validator.validateAndClassify("SELECT COUNT(*) AS cluster FROM dataset;").statementType())
                .isEqualTo(SqlStatementType.SELECT);
        assertThat(validator.validateAndClassify("SELECT cluster, comments, labels FROM dataset GROUP BY cluster;")
                .statementType()).isEqualTo(SqlStatementType.SELECT);
        assertThat(validator.validateAndClassify("SELECT COUNT(*) AS users FROM dataset WHERE labels = 'VIP'")
                .statementType()).isEqualTo(SqlStatementType.SELECT);
    }

    @Test
    void blocksDualUseDdlCommandsAndSubqueryOrCommaJoinProtectedTables() {
        for (String dangerous : new String[]{
                "CLUSTER dataset USING idx_a",
                "SELECT * FROM dataset WHERE id IN (SELECT id FROM users); -- ok",
                "LOCK TABLE dataset",
                "MERGE INTO dataset USING other ON dataset.id = other.id WHEN MATCHED THEN DELETE",
                "SELECT * FROM dataset, users",
                "SELECT * FROM (SELECT * FROM dataset) AS d, users",
                "DELETE FROM dataset USING users WHERE dataset.id = users.id",
                "SELECT * FROM dataset JOIN public.\"users\" ON dataset.id = users.id"
        }) {
            assertThatThrownBy(() -> validator.validateAndClassify(dangerous))
                    .as("Expected block for: %s", dangerous)
                    .isInstanceOf(DavsException.class)
                    .extracting(e -> ((DavsException) e).getErrorCode())
                    .isEqualTo(ErrorCode.ERR_PRJ_08);
        }
    }
}
