package vn.edu.davs.backend.util;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.List;
import org.apache.commons.io.FilenameUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.web.multipart.MultipartFile;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.exception.DavsException;

/**
 * File validation and extension inspection utility.
 * Adapted directly from the university course template (DocumentServiceImpl).
 */
public final class FileValidationUtil {

    private static final Logger logger = LogManager.getLogger(FileValidationUtil.class);

    public static final String PDF = "pdf";
    public static final String XLSX = "xlsx";
    public static final String XLS = "xls";
    public static final String DOC = "doc";
    public static final String DOCX = "docx";
    public static final String JPG = "jpg";
    public static final String JPEG = "jpeg";
    public static final String PNG = "png";
    public static final String CSV = "csv";
    public static final String TWB = "twb";
    public static final String TWBX = "twbx";

    private FileValidationUtil() {
    }

    /**
     * Validates that the uploaded file matches one of the specified allowed extensions
     * and returns its input stream.
     *
     * @param file              the uploaded multipart file
     * @param allowedExtensions whitelist of accepted extensions
     * @return readable input stream of the validated file
     */
    public static InputStream validateFileExtension(final MultipartFile file, final String... allowedExtensions) {
        if (file == null || file.isEmpty()) {
            throw new DavsException(ErrorCode.ERR_PRJ_04, "File cannot be null or empty");
        }
        final String originalFilename = file.getOriginalFilename();
        if (originalFilename == null || originalFilename.isBlank()) {
            throw new DavsException(ErrorCode.ERR_PRJ_04, "File name cannot be empty");
        }
        final String extension = FilenameUtils.getExtension(originalFilename);
        logger.info("Extension from multipart: {}", extension);
        final List<String> allowedList = Arrays.stream(allowedExtensions)
                .map(String::toLowerCase)
                .toList();
        if (extension != null && allowedList.contains(extension.toLowerCase())) {
            try {
                return file.getInputStream();
            } catch (IOException e) {
                logger.error("Failed to read file input stream: {}", e.getMessage());
                throw new DavsException(ErrorCode.ERR_SYS_01, "Cannot read file content");
            }
        }
        throw new DavsException(ErrorCode.ERR_PRJ_04, "File extension not supported: " + extension);
    }
}
