package vn.edu.davs.backend.common.exception;

import vn.edu.davs.backend.enu.ErrorCode;

import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/**
 * Domain/business exception carrying a standardized {@link ErrorCode}, replacement arguments,
 * and optional field-level validation errors.
 */
public class DavsException extends RuntimeException {

    private final ErrorCode errorCode;
    private final transient Object[] args;
    private final List<FieldErrorItem> fieldErrors;

    public DavsException(ErrorCode errorCode, Object... args) {
        this(errorCode, List.of(), args);
    }

    public DavsException(ErrorCode errorCode, List<FieldErrorItem> fieldErrors, Object... args) {
        super(Objects.requireNonNull(errorCode, "errorCode must not be null").formatMessage(args));
        this.errorCode = errorCode;
        this.args = args == null ? new Object[0] : Arrays.copyOf(args, args.length);
        this.fieldErrors = fieldErrors == null ? List.of() : List.copyOf(fieldErrors);
    }

    private DavsException(ErrorCode errorCode, String customMessage, List<FieldErrorItem> fieldErrors) {
        super(customMessage != null && !customMessage.isBlank()
                ? customMessage
                : Objects.requireNonNull(errorCode, "errorCode must not be null").formatMessage());
        this.errorCode = Objects.requireNonNull(errorCode, "errorCode must not be null");
        this.args = new Object[0];
        this.fieldErrors = fieldErrors == null ? List.of() : List.copyOf(fieldErrors);
    }

    public static DavsException withMessage(
            ErrorCode errorCode,
            String customMessage,
            List<FieldErrorItem> fieldErrors
    ) {
        return new DavsException(errorCode, customMessage, fieldErrors);
    }

    public DavsException(ErrorCode errorCode, Throwable cause, Object... args) {
        super(Objects.requireNonNull(errorCode, "errorCode must not be null").formatMessage(args), cause);
        this.errorCode = errorCode;
        this.args = args == null ? new Object[0] : Arrays.copyOf(args, args.length);
        this.fieldErrors = List.of();
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public Object[] getArgs() {
        return Arrays.copyOf(args, args.length);
    }

    public List<FieldErrorItem> getFieldErrors() {
        return fieldErrors;
    }
}
