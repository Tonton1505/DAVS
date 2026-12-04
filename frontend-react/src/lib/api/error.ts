import axios from "axios";

export interface ApiFieldError {
  field: string;
  code?: string;
  message: string;
}

export interface ApiErrorResponse {
  code?: string;
  message?: string;
  fieldErrors?: ApiFieldError[];
}

export interface ApplyApiErrorOptions {
  setFieldError?: (field: string, message: string) => void;
  onToast?: (message: string) => void;
  fallbackMessage?: string;
}

const DEFAULT_ERROR_MESSAGE = "Đã xảy ra lỗi. Vui lòng thử lại.";

export const ERROR_CODE_MESSAGES: Record<string, string> = {
  "ERR-AUTH-01": "Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.",
  "ERR-AUTH-02": "Bạn cần đồng ý điều khoản sử dụng để kích hoạt tài khoản.",
  "ERR-AUTH-03": "Tài khoản tạm khóa 15 phút do đăng nhập sai nhiều lần.",
  "ERR-AUTH-04": "Tài khoản của bạn không có giấy phép hợp lệ. Vui lòng liên hệ quản trị viên.",
  "ERR-AUTH-05": "Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.",
  "ERR-AUTH-06": "Liên kết kích hoạt không hợp lệ, đã được sử dụng hoặc đã hết hạn.",
  "ERR-USR-01": "Tên tài khoản không hợp lệ.",
  "ERR-USR-02": "Tài khoản đã tồn tại.",
  "ERR-USR-03": "Tệp không đúng mẫu hoặc có dòng lỗi. Tải báo cáo lỗi để xem chi tiết.",
  "ERR-USR-04": "Số giấy phép vai trò đã hết. Không thể thêm hoặc nâng vai trò.",
  "ERR-USR-05": "Vui lòng chọn người nhận quyền sở hữu nội dung trước khi xóa.",
  "ERR-USR-06": "Vai trò của người dùng không đủ để sở hữu nội dung này.",
  "ERR-USR-LAST-ADMIN":
    "Hệ thống phải có ít nhất 01 Quản trị viên đang hoạt động. Không thể vô hiệu hóa, hạ vai trò hoặc xóa quản trị viên cuối cùng.",
  "ERR-GRP-01": "Tên nhóm là bắt buộc và không được trùng với nhóm khác.",
  "ERR-PRJ-01": "Tên đã tồn tại trong thư mục này. Vui lòng chọn tên khác.",
  "ERR-PRJ-02": "Tên gồm 1–128 ký tự và không chứa / \\ : * ? \" < > |.",
  "ERR-PRJ-03": "Bạn không có quyền thực hiện thao tác này.",
  "ERR-PRJ-04": "Chỉ hỗ trợ tệp .xlsx, .xls hoặc .csv.",
  "ERR-PRJ-06": "Workbook cùng tên đã tồn tại. Bạn muốn ghi đè hay đổi tên?",
  "ERR-PRJ-07": "Giá trị nhãn đã tồn tại trong danh mục này.",
  "ERR-DAT-01": "Không thể kết nối tới nguồn dữ liệu.",
  "ERR-DAT-02": "Chưa cài driver cho loại cơ sở dữ liệu này.",
  "ERR-DAT-05": "Làm mới dữ liệu thất bại. Dữ liệu trước đó được giữ nguyên.",
  "ERR-DAT-06": "Hai trường quan hệ khác kiểu dữ liệu.",
  "ERR-VIZ-05": "Tên đã được sử dụng. Vui lòng chọn tên khác.",
  "ERR-PUB-02": "Workbook đã tồn tại. Chọn ghi đè hoặc đổi tên.",
  "ERR-SHR-01": "Không tìm thấy người nhận hoặc đối tượng yêu cầu.",
  "ERR-SHR-02": "Chính sách không cho phép chia sẻ cho người ngoài tổ chức.",
  "ERR-CMT-01": "Bình luận phải từ 1 đến 1.000 ký tự.",
  "ERR-INT-01": "Kết nối với nền tảng bên ngoài không thành công. Vui lòng thử lại.",
  "ERR-INT-02": "Tên miền hoặc URL không hợp lệ.",
  "ERR-INT-03": "Tên ứng dụng kết nối đã tồn tại.",
  "ERR-SYS-01": "Hệ thống gặp sự cố. Vui lòng thử lại sau.",
  "ERR-HTTP-404": "Không tìm thấy tài nguyên hoặc đường dẫn yêu cầu.",
  "ERR-HTTP-400": "Dữ liệu hoặc tham số yêu cầu không hợp lệ.",
};

const HTTP_STATUS_MESSAGES: Record<number, string> = {
  400: "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.",
  401: "Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.",
  403: "Bạn không có quyền thực hiện thao tác này.",
  404: "Không tìm thấy tài nguyên yêu cầu.",
  409: "Dữ liệu bị trùng lặp hoặc xung đột với bản ghi hiện có.",
  413: "Tệp vượt quá dung lượng cho phép.",
  422: "Yêu cầu không thể xử lý. Vui lòng kiểm tra lại thông tin.",
  429: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  500: "Hệ thống gặp sự cố. Vui lòng thử lại sau.",
  502: "Máy chủ tạm thời không phản hồi. Vui lòng thử lại.",
  503: "Dịch vụ đang tạm bảo trì hoặc chưa sẵn sàng.",
  504: "Hết thời gian kết nối tới máy chủ. Vui lòng thử lại.",
};

const TECHNICAL_MESSAGE_PATTERNS = [
  /^Request failed with status code \d+/i,
  /^Network Error$/i,
  /^timeout of \d+ms exceeded/i,
  /^canceled$/i,
  /^ERR_[A-Z0-9_]+$/i,
  /^Failed to fetch$/i,
  /^Load failed$/i,
  /^Unexpected end of JSON input/i,
];

export function isTechnicalErrorMessage(message?: string | null): boolean {
  if (!message || typeof message !== "string") {
    return true;
  }
  const trimmed = message.trim();
  if (!trimmed) {
    return true;
  }
  return TECHNICAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function parseResponseData(data: unknown): ApiErrorResponse | null {
  if (!data) {
    return null;
  }
  if (typeof data === "string") {
    const trimmed = data.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === "object") {
          return parsed as ApiErrorResponse;
        }
      } catch {
        return null;
      }
    }
    return null;
  }
  if (typeof data === "object") {
    return data as ApiErrorResponse;
  }
  return null;
}

function resolveContextualStatusMessage(status: number | undefined, url?: string): string | undefined {
  if (!status) {
    return undefined;
  }
  if (status === 409 && url && url.includes("/groups")) {
    return ERROR_CODE_MESSAGES["ERR-GRP-01"];
  }
  return HTTP_STATUS_MESSAGES[status];
}

function normalizeParsedError(
  raw: ApiErrorResponse | null,
  status?: number,
  url?: string,
): ApiErrorResponse | null {
  const code = raw?.code;
  const rawMessage = raw?.message;
  const mappedCodeMsg = code ? ERROR_CODE_MESSAGES[code] : undefined;
  const usableRawMsg = rawMessage && !isTechnicalErrorMessage(rawMessage) ? rawMessage : undefined;
  const statusMsg = resolveContextualStatusMessage(status, url);
  const message = usableRawMsg || mappedCodeMsg || statusMsg;

  if (!code && !message && (!raw?.fieldErrors || raw.fieldErrors.length === 0)) {
    return null;
  }
  return {
    code,
    message,
    fieldErrors: raw?.fieldErrors,
  };
}

export function extractApiError(error: unknown): ApiErrorResponse | null {
  if (axios.isAxiosError(error)) {
    const data = parseResponseData(error.response?.data);
    return normalizeParsedError(
      data,
      error.response?.status,
      String(error.config?.url || ""),
    );
  }
  if (error && typeof error === "object" && "response" in error) {
    const response = (error as { response?: { status?: number; data?: unknown }; config?: { url?: string } })
      .response;
    const url = (error as { config?: { url?: string } }).config?.url;
    const data = parseResponseData(response?.data);
    return normalizeParsedError(data, response?.status, url);
  }
  if (error && typeof error === "object" && ("code" in error || "message" in error || "fieldErrors" in error)) {
    const domainErr = error as ApiErrorResponse;
    return normalizeParsedError(domainErr);
  }
  return null;
}

export function getApiErrorMessage(error: unknown, fallbackMessage = DEFAULT_ERROR_MESSAGE): string {
  const parsed = extractApiError(error);
  if (parsed?.message && !isTechnicalErrorMessage(parsed.message)) {
    return parsed.message;
  }
  if (error && typeof error === "object" && "isAxiosError" in error) {
    return fallbackMessage;
  }
  if (error instanceof Error && !isTechnicalErrorMessage(error.message)) {
    return error.message;
  }
  return fallbackMessage;
}

export function applyApiError(error: unknown, options: ApplyApiErrorOptions = {}): string {
  const { setFieldError, onToast, fallbackMessage = DEFAULT_ERROR_MESSAGE } = options;
  const parsed = extractApiError(error);

  if (parsed?.fieldErrors && Array.isArray(parsed.fieldErrors) && setFieldError) {
    for (const item of parsed.fieldErrors) {
      if (item.field && item.message) {
        setFieldError(item.field, item.message);
      }
    }
  }

  const message = getApiErrorMessage(error, fallbackMessage);

  if (onToast) {
    onToast(message);
  }
  return message;
}
