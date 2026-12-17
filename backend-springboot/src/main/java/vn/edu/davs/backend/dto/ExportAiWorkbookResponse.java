package vn.edu.davs.backend.dto;

import java.util.UUID;

/**
 * Optional request & response DTOs for exporting an AI Studio job's predictions into a Workbook.
 */
public record ExportAiWorkbookResponse(
        UUID workbookId,
        String name,
        String message
) {
}
