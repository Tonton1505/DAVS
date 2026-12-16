import client from "../../lib/axios/client";
import { commentService } from "../comment.service";

vi.mock("../../lib/axios/client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("commentService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes backend editable/deletable fields into canEdit/canDelete recursively", async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: [
        {
          id: "c-1",
          resourceType: "DASHBOARD",
          resourceId: "d-1",
          parentId: null,
          authorId: "u-1",
          authorName: "Admin",
          authorEmail: "admin@davs.local",
          text: "Bình luận cha",
          mentions: [],
          snapshotUrl: null,
          editable: true,
          deletable: true,
          createdAt: "2026-12-16T00:00:00Z",
          updatedAt: "2026-12-16T00:00:00Z",
          replies: [
            {
              id: "c-2",
              resourceType: "DASHBOARD",
              resourceId: "d-1",
              parentId: "c-1",
              authorId: "u-2",
              authorName: "Viewer",
              authorEmail: "viewer@davs.local",
              text: "Trả lời",
              mentions: [],
              snapshotUrl: null,
              editable: false,
              deletable: true,
              createdAt: "2026-12-16T00:01:00Z",
              updatedAt: "2026-12-16T00:01:00Z",
            },
          ],
        },
      ],
    });

    const result = await commentService.listByResource("DASHBOARD", "d-1");

    expect(result).toHaveLength(1);
    expect(result[0].canEdit).toBe(true);
    expect(result[0].canDelete).toBe(true);
    expect(result[0].replies).toHaveLength(1);
    expect(result[0].replies[0].canEdit).toBe(false);
    expect(result[0].replies[0].canDelete).toBe(true);
    expect(result[0].replies[0].replies).toEqual([]);
  });

  it("normalizes editable/deletable returned from create and reply", async () => {
    const rawCreated = {
      id: "c-new",
      resourceType: "DASHBOARD",
      resourceId: "d-1",
      parentId: null,
      authorId: "u-1",
      authorName: "Admin",
      authorEmail: "admin@davs.local",
      text: "Mới tạo",
      mentions: [],
      snapshotUrl: null,
      editable: true,
      deletable: true,
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
      replies: [],
    };
    vi.mocked(client.post)
      .mockResolvedValueOnce({ data: rawCreated })
      .mockResolvedValueOnce({ data: { ...rawCreated, id: "c-reply", parentId: "c-new" } });

    const created = await commentService.create("DASHBOARD", "d-1", { text: "Mới tạo" });
    const replied = await commentService.reply("c-new", { text: "Trả lời" });

    expect(created.canEdit).toBe(true);
    expect(created.canDelete).toBe(true);
    expect(replied.canEdit).toBe(true);
    expect(replied.canDelete).toBe(true);
  });

  it("maps backend editable field to mine in list()", async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: [
        {
          id: "c-1",
          resourceType: "DASHBOARD",
          resourceId: "00000000-0000-0000-0000-000000000501",
          parentId: null,
          authorId: "u-1",
          authorName: "Admin",
          authorEmail: "admin@davs.local",
          text: "Test",
          mentions: [],
          snapshotUrl: null,
          editable: true,
          deletable: false,
          createdAt: "2026-12-16T00:00:00Z",
          updatedAt: "2026-12-16T00:00:00Z",
          replies: [],
        },
      ],
    });

    const items = await commentService.list();

    expect(items).toHaveLength(1);
    expect(items[0].mine).toBe(true);
  });

  it("uses PATCH /v1/comments/{id} instead of PUT when updating a comment", async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: { message: "OK" } });

    await commentService.update("c-1", { text: "Nội dung đã sửa" });

    expect(client.patch).toHaveBeenCalledWith("/v1/comments/c-1", { text: "Nội dung đã sửa" });
    expect(client.put).not.toHaveBeenCalled();
  });
});
