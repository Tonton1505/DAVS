import client from "../lib/axios/client";
import type { Comment } from "../common/constants/types";

export interface CommentDto {
  id: string;
  resourceType: string;
  resourceId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorEmail: string;
  text: string;
  mentions: string[];
  snapshotUrl: string | null;
  editable?: boolean;
  deletable?: boolean;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
  replies: CommentDto[];
}

type RawCommentDto = Omit<CommentDto, "canEdit" | "canDelete" | "replies"> & {
  editable?: boolean;
  deletable?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  replies?: RawCommentDto[];
};

function normalizeComment(raw: RawCommentDto): CommentDto {
  const canEdit = Boolean(raw.canEdit ?? raw.editable);
  const canDelete = Boolean(raw.canDelete ?? raw.deletable);
  return {
    ...raw,
    editable: canEdit,
    deletable: canDelete,
    canEdit,
    canDelete,
    replies: Array.isArray(raw.replies) ? raw.replies.map(normalizeComment) : [],
  };
}

export interface CreateCommentRequest {
  text: string;
  mentions?: string[];
  snapshot?: boolean;
  snapshotUrl?: string | null;
  parentId?: string | null;
}

export interface UpdateCommentRequest {
  text: string;
}

export interface CreateReplyRequest {
  text: string;
  mentions?: string[];
}

export const commentService = {
  list: async (): Promise<Comment[]> => {
    try {
      const res = await client.get<RawCommentDto[]>(
        "/v1/resources/DASHBOARD/00000000-0000-0000-0000-000000000501/comments"
      );
      return res.data.map(normalizeComment).map((c) => ({
        id: c.id,
        author: c.authorName || c.authorEmail,
        body: c.text,
        time: new Date(c.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        mine: c.canEdit,
        snapshot: !!c.snapshotUrl,
      }));
    } catch {
      return [];
    }
  },

  listByResource: async (resourceType: string, resourceId: string) => {
    const res = await client.get<RawCommentDto[]>(`/v1/resources/${resourceType}/${resourceId}/comments`);
    return res.data.map(normalizeComment);
  },

  create: async (resourceType: string, resourceId: string, data: CreateCommentRequest) => {
    const res = await client.post<RawCommentDto>(`/v1/resources/${resourceType}/${resourceId}/comments`, data);
    return normalizeComment(res.data);
  },

  update: async (commentId: string, data: UpdateCommentRequest) => {
    await client.patch(`/v1/comments/${commentId}`, data);
  },

  delete: async (commentId: string) => {
    await client.delete(`/v1/comments/${commentId}`);
  },

  reply: async (commentId: string, data: CreateReplyRequest) => {
    const res = await client.post<RawCommentDto>(`/v1/comments/${commentId}/replies`, data);
    return normalizeComment(res.data);
  },
};
