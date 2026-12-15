import axios from "axios";
import { extractApiError } from "../../lib/axios/client";

const DUPLICATE_GROUP_MESSAGE = "Tên nhóm là bắt buộc và không được trùng với nhóm khác.";

/**
 * Extracts a localized user-facing error message from group management API failures.
 */
export function resolveGroupErrorMessage(err: unknown, fallback: string): string {
  const parsed = extractApiError(err);
  if (
    parsed?.message &&
    !/^Request failed with status code \d+/i.test(parsed.message) &&
    parsed.message !== "Network Error"
  ) {
    return parsed.message;
  }
  if (axios.isAxiosError(err) && err.response?.status === 409) {
    return DUPLICATE_GROUP_MESSAGE;
  }
  return fallback;
}
