import client from "../lib/axios/client";

export interface StorySlideDto {
  id: string;
  title: string;
  caption?: string;
  notes?: string;
  dashboardId?: string | null;
  dashboardName?: string;
  workbookId?: string | null;
  order?: number;
}

export interface StoryDto {
  id: string;
  name: string;
  description: string | null;
  slides: StorySlideDto[];
  ownerId?: string | null;
  ownerName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveStoryRequest {
  name: string;
  description?: string | null;
  slides: StorySlideDto[];
}

type RawStoryPayload = Partial<StoryDto> & {
  slidesJson?: string | StorySlideDto[];
};

function parseSlides(rawSlides: unknown): StorySlideDto[] {
  if (Array.isArray(rawSlides)) {
    return rawSlides as StorySlideDto[];
  }
  if (typeof rawSlides === "string" && rawSlides.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(rawSlides) as unknown;
      return Array.isArray(parsed) ? (parsed as StorySlideDto[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeStory(raw: RawStoryPayload): StoryDto {
  const slides =
    Array.isArray(raw.slides) && raw.slides.length > 0
      ? raw.slides
      : parseSlides(raw.slidesJson ?? raw.slides);
  const nowIso = new Date().toISOString();
  return {
    id: String(raw.id ?? ""),
    name: raw.name ?? "Story chưa đặt tên",
    description: raw.description ?? null,
    slides,
    ownerId: raw.ownerId ?? null,
    ownerName: raw.ownerName,
    createdAt: raw.createdAt ?? nowIso,
    updatedAt: raw.updatedAt ?? nowIso,
  };
}

export const storyService = {
  async list(): Promise<StoryDto[]> {
    const response = await client.get<RawStoryPayload[]>("/v1/stories");
    return (Array.isArray(response.data) ? response.data : []).map(normalizeStory);
  },

  async getById(id: string): Promise<StoryDto> {
    const response = await client.get<RawStoryPayload>(
      `/v1/stories/${encodeURIComponent(id)}`,
    );
    return normalizeStory(response.data ?? {});
  },

  async create(payload: SaveStoryRequest): Promise<StoryDto> {
    const response = await client.post<RawStoryPayload>("/v1/stories", payload);
    return normalizeStory(response.data ?? {});
  },

  async update(id: string, payload: SaveStoryRequest): Promise<StoryDto> {
    const response = await client.put<RawStoryPayload>(
      `/v1/stories/${encodeURIComponent(id)}`,
      payload,
    );
    return normalizeStory(response.data ?? {});
  },

  async remove(id: string): Promise<void> {
    await client.delete(`/v1/stories/${encodeURIComponent(id)}`);
  },
};
