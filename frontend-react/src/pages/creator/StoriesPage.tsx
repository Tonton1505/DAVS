import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Edit2,
  ExternalLink,
  LayoutDashboard,
  Plus,
  Presentation,
  Save,
  Trash2,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import type { DashboardItem } from "../../common/constants/types";
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  Label,
  PageHeader,
  Select,
  Textarea,
} from "../../components/ui";
import { applyApiError } from "../../lib/api/error";
import {
  storyService,
  type StoryDto,
  type StorySlideDto,
} from "../../services/story.service";
import { workbookService } from "../../services/workbook.service";
import { useAuthStore } from "../../stores/auth.store";
import { useUIStore } from "../../stores/ui.store";

const DEFAULT_Q4_DASHBOARD_ID = "00000000-0000-0000-0000-000000000501";

const SAMPLE_SKELETON_SLIDES: readonly StorySlideDto[] = [
  {
    id: "slide-1",
    title: "Tổng quan doanh thu toàn hệ thống",
    caption: "Điểm nhấn tăng trưởng quý hiện tại",
    notes: "Trình bày xu hướng doanh thu và tỷ trọng đóng góp theo từng khu vực.",
    dashboardId: DEFAULT_Q4_DASHBOARD_ID,
    dashboardName: "Tổng quan kinh doanh (Báo cáo bán hàng Q4)",
  },
  {
    id: "slide-2",
    title: "Phân tích chi tiết theo danh mục",
    caption: "Nhóm sản phẩm chủ lực & biên lợi nhuận",
    notes: "Đối chiếu hiệu quả từng nhóm mặt hàng sau khi làm sạch qua Data Pipeline.",
    dashboardId: DEFAULT_Q4_DASHBOARD_ID,
    dashboardName: "Báo cáo bán hàng Q4",
  },
  {
    id: "slide-3",
    title: "Dự báo xu hướng từ AI Studio",
    caption: "Kết quả hồi quy & khuyến nghị hành động",
    notes: "Tổng hợp dự báo từ mô hình Low-code AI Studio cho kỳ kế tiếp.",
    dashboardName: "Dự báo AI Studio",
  },
] as const;

function createBlankSlide(index: number): StorySlideDto {
  return {
    id: `slide-${Date.now()}-${index}`,
    title: `Slide ${index + 1}`,
    caption: "",
    notes: "",
    dashboardId: DEFAULT_Q4_DASHBOARD_ID,
    dashboardName: "Tổng quan kinh doanh",
    order: index,
  };
}

export default function StoriesPage() {
  const { id: routeStoryId } = useParams<{ id?: string }>();
  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const toast = useUIStore((s) => s.toast);
  const canAuthorStory = role === "admin" || role === "creator";

  const [stories, setStories] = useState<StoryDto[]>([]);
  const [availableDashboards, setAvailableDashboards] = useState<DashboardItem[]>([]);
  const [activeStory, setActiveStory] = useState<StoryDto | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [loading, setLoading] = useState(false);

  // Story Authoring Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingStoryId, setEditingStoryId] = useState<string | null>(null);
  const [storyName, setStoryName] = useState("");
  const [storyDesc, setStoryDesc] = useState("");
  const [draftSlides, setDraftSlides] = useState<StorySlideDto[]>([]);
  const [savingStory, setSavingStory] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadStories() {
      setLoading(true);
      try {
        if (routeStoryId && routeStoryId !== "preview") {
          const detail = await storyService.getById(routeStoryId);
          if (!cancelled) {
            setActiveStory(detail);
            setActiveSlideIndex(0);
          }
        } else {
          const list = await storyService.list();
          if (!cancelled) {
            setStories(list);
            setActiveStory(null);
          }
        }
      } catch {
        if (!cancelled) {
          setStories([]);
          setActiveStory(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadStories();
    return () => {
      cancelled = true;
    };
  }, [routeStoryId]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(workbookService.list?.())
      .then((items) => {
        if (!cancelled && Array.isArray(items)) {
          setAvailableDashboards(items);
        }
      })
      .catch(() => {
        if (!cancelled) setAvailableDashboards([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openCreateModal = () => {
    setEditingStoryId(null);
    setStoryName("Báo cáo điều hành tổng hợp");
    setStoryDesc("Chuỗi phân tích từ Data Pipeline, SQL Workspace đến dự báo AI Studio.");
    setDraftSlides([
      {
        id: `slide-${Date.now()}-1`,
        title: "Tổng quan doanh thu & RLS khu vực",
        caption: "Điểm nhấn kinh doanh theo vùng",
        notes: "Trình bày tổng doanh thu và cơ cấu vùng miền nổi bật.",
        dashboardId: DEFAULT_Q4_DASHBOARD_ID,
        dashboardName: "Tổng quan kinh doanh",
        order: 0,
      },
      {
        id: `slide-${Date.now()}-2`,
        title: "Phân tích dữ liệu & Dự báo AI",
        caption: "Khuyến nghị hành động kỳ tới",
        notes: "Tổng hợp phát hiện từ dữ liệu sạch và mô hình AI Studio.",
        dashboardId: availableDashboards[0]?.id ?? DEFAULT_Q4_DASHBOARD_ID,
        dashboardName: availableDashboards[0]?.name ?? "Báo cáo bán hàng Q4",
        order: 1,
      },
    ]);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditModal = (story: StoryDto) => {
    setEditingStoryId(story.id);
    setStoryName(story.name);
    setStoryDesc(story.description ?? "");
    setDraftSlides(
      story.slides.length > 0
        ? story.slides.map((s, idx) => ({ ...s, order: idx }))
        : [createBlankSlide(0)],
    );
    setFormError(null);
    setEditorOpen(true);
  };

  const updateSlideField = <K extends keyof StorySlideDto>(
    index: number,
    key: K,
    value: StorySlideDto[K],
  ) => {
    setDraftSlides((prev) =>
      prev.map((slide, i) => (i === index ? { ...slide, [key]: value } : slide)),
    );
  };

  const handleSelectSlideDashboard = (index: number, dashboardId: string) => {
    const matched = availableDashboards.find((d) => d.id === dashboardId);
    const resolvedName =
      dashboardId === DEFAULT_Q4_DASHBOARD_ID
        ? "Tổng quan kinh doanh (Báo cáo bán hàng Q4)"
        : matched?.name || "Dashboard DAVS";
    setDraftSlides((prev) =>
      prev.map((slide, i) =>
        i === index ? { ...slide, dashboardId, dashboardName: resolvedName } : slide,
      ),
    );
  };

  const handleMoveSlide = (index: number, delta: -1 | 1) => {
    setDraftSlides((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((s, i) => ({ ...s, order: i }));
    });
  };

  const handleRemoveSlide = (index: number) => {
    setDraftSlides((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i }));
    });
  };

  const handleSaveStory = async () => {
    const trimmedName = storyName.trim();
    if (!trimmedName) {
      setFormError("Vui lòng nhập tên Story.");
      return;
    }
    const cleanSlides = draftSlides.map((s, idx) => ({
      ...s,
      id: s.id || `slide-${idx + 1}`,
      title: s.title.trim() || `Slide ${idx + 1}`,
      caption: s.caption?.trim() || "",
      notes: s.notes?.trim() || "",
      order: idx,
    }));

    setSavingStory(true);
    setFormError(null);
    try {
      const saved = editingStoryId
        ? await storyService.update(editingStoryId, {
            name: trimmedName,
            description: storyDesc.trim() || null,
            slides: cleanSlides,
          })
        : await storyService.create({
            name: trimmedName,
            description: storyDesc.trim() || null,
            slides: cleanSlides,
          });

      setEditorOpen(false);
      toast(editingStoryId ? `Đã cập nhật Story "${saved.name}".` : `Đã tạo Story "${saved.name}".`);
      if (routeStoryId && routeStoryId === saved.id) {
        setActiveStory(saved);
        setActiveSlideIndex(0);
      } else {
        setStories((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      }
    } catch (err) {
      setFormError(applyApiError(err, { fallbackMessage: "Không thể lưu Story." }));
    } finally {
      setSavingStory(false);
    }
  };

  const handleDeleteStory = async (story: StoryDto) => {
    try {
      await storyService.remove(story.id);
      setStories((prev) => prev.filter((item) => item.id !== story.id));
      toast(`Đã xóa Story "${story.name}".`);
      if (routeStoryId === story.id) {
        nav("/stories");
      }
    } catch (err) {
      toast(applyApiError(err, { fallbackMessage: "Không thể xóa Story." }), "error");
    }
  };

  const isPresentationView = Boolean(routeStoryId);
  const slides: readonly StorySlideDto[] =
    activeStory && activeStory.slides.length > 0
      ? activeStory.slides
      : SAMPLE_SKELETON_SLIDES;
  const currentSlide = slides[Math.min(activeSlideIndex, slides.length - 1)] ?? slides[0];

  const renderStoryEditorDialog = () => (
    <Dialog
      open={editorOpen}
      onOpenChange={setEditorOpen}
      title={editingStoryId ? "Chỉnh sửa Tableau Story" : "Tạo Tableau Story mới"}
      description="Kết hợp nhiều Dashboard và ghi chú thuyết trình thành chuỗi slide tương tác."
      className="max-w-2xl"
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-primary/30 bg-primary-tint/50 p-3 text-xs text-primary"
          >
            {formError}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="story-name-input" required>
              Tên Story
            </Label>
            <Input
              id="story-name-input"
              data-testid="story-name-input"
              value={storyName}
              onChange={(e) => setStoryName(e.target.value)}
              placeholder="VD: Báo cáo điều hành Quý 4"
            />
          </div>
          <div>
            <Label htmlFor="story-desc-input">Mô tả ngắn</Label>
            <Input
              id="story-desc-input"
              data-testid="story-desc-input"
              value={storyDesc}
              onChange={(e) => setStoryDesc(e.target.value)}
              placeholder="Tóm tắt mục tiêu thuyết trình..."
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Danh sách Slide ({draftSlides.length})
            </span>
            <Button
              type="button"
              variant="secondary"
              className="h-8 px-2.5 text-xs"
              data-testid="btn-add-story-slide"
              onClick={() => setDraftSlides((prev) => [...prev, createBlankSlide(prev.length)])}
            >
              <Plus className="size-3.5" />
              Thêm slide
            </Button>
          </div>

          {draftSlides.map((slide, idx) => (
            <div
              key={slide.id}
              data-testid={`story-slide-editor-${idx}`}
              className="space-y-2.5 rounded-xl border bg-muted/20 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge variant="info">Slide {idx + 1}</Badge>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Đẩy Slide ${idx + 1} lên`}
                    disabled={idx === 0}
                    onClick={() => handleMoveSlide(idx, -1)}
                    className="rounded border bg-white p-1 text-muted-foreground hover:text-ink disabled:opacity-40"
                  >
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Đẩy Slide ${idx + 1} xuống`}
                    disabled={idx === draftSlides.length - 1}
                    onClick={() => handleMoveSlide(idx, 1)}
                    className="rounded border bg-white p-1 text-muted-foreground hover:text-ink disabled:opacity-40"
                  >
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa Slide ${idx + 1}`}
                    disabled={draftSlides.length <= 1}
                    onClick={() => handleRemoveSlide(idx)}
                    className="rounded border bg-white p-1 text-primary hover:bg-primary-tint disabled:opacity-40"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <Label>Tiêu đề slide</Label>
                  <Input
                    value={slide.title}
                    onChange={(e) => updateSlideField(idx, "title", e.target.value)}
                    placeholder="Tiêu đề điểm nhấn..."
                  />
                </div>
                <div>
                  <Label>Dashboard / Workbook gắn kèm</Label>
                  <Select
                    className="h-10 w-full text-xs"
                    value={slide.dashboardId ?? DEFAULT_Q4_DASHBOARD_ID}
                    onChange={(e) => handleSelectSlideDashboard(idx, e.target.value)}
                  >
                    <option value={DEFAULT_Q4_DASHBOARD_ID}>
                      Tổng quan kinh doanh (Báo cáo bán hàng Q4)
                    </option>
                    {availableDashboards
                      .filter((d) => d.id !== DEFAULT_Q4_DASHBOARD_ID)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </Select>
                </div>
              </div>

              <div>
                <Label>Chú thích ngắn (Caption)</Label>
                <Input
                  value={slide.caption ?? ""}
                  onChange={(e) => updateSlideField(idx, "caption", e.target.value)}
                  placeholder="Nhận định tóm tắt hiển thị trên tiêu đề slide..."
                />
              </div>

              <div>
                <Label>Ghi chú thuyết trình (Speaker Notes)</Label>
                <Textarea
                  rows={2}
                  value={slide.notes ?? ""}
                  onChange={(e) => updateSlideField(idx, "notes", e.target.value)}
                  placeholder="Nội dung chi tiết dành cho người trình bày..."
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="secondary" onClick={() => setEditorOpen(false)}>
            Hủy
          </Button>
          <Button
            variant="primary"
            loading={savingStory}
            data-testid="btn-save-story"
            onClick={() => void handleSaveStory()}
          >
            <Save className="size-4" />
            Lưu Story
          </Button>
        </div>
      </div>
    </Dialog>
  );

  if (isPresentationView) {
    const linkedDashboardId = currentSlide?.dashboardId || DEFAULT_Q4_DASHBOARD_ID;
    return (
      <div className="space-y-4" data-testid="story-player-view">
        <PageHeader
          title={activeStory?.name ?? "Khung trình chiếu Tableau Story"}
          eyebrow="Data & AI › Tableau Story › Trình chiếu"
          actions={
            <div className="flex items-center gap-2">
              {canAuthorStory && activeStory && (
                <Button variant="secondary" onClick={() => openEditModal(activeStory)}>
                  <Edit2 className="size-4" />
                  Chỉnh sửa Story
                </Button>
              )}
              <Button variant="secondary" onClick={() => nav("/stories")}>
                <ArrowLeft className="size-4" />
                Danh sách Story
              </Button>
            </div>
          }
        />

        {/* Top Story Points Navigator Strip (Tableau Story Navigator) */}
        <div
          className="flex items-center gap-2 overflow-x-auto rounded-xl border bg-white p-2.5"
          role="tablist"
          aria-label="Các điểm trình chiếu Story"
        >
          {slides.map((slide, idx) => {
            const selected = idx === activeSlideIndex;
            return (
              <button
                key={slide.id || idx}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveSlideIndex(idx)}
                className={`min-w-[180px] max-w-[240px] shrink-0 rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                  selected
                    ? "border-primary bg-primary-tint font-semibold text-primary"
                    : "border-border bg-muted/40 text-ink hover:bg-muted"
                }`}
              >
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Slide {idx + 1}
                </div>
                <div className="mt-0.5 truncate">{slide.title}</div>
              </button>
            );
          })}
        </div>

        {/* Slide Stage + Speaker Notes optimized for 1280x800 */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="flex min-h-[430px] flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h2 className="text-base font-semibold text-ink">{currentSlide?.title}</h2>
                {currentSlide?.caption && (
                  <p className="text-xs text-muted-foreground">{currentSlide.caption}</p>
                )}
              </div>
              <Badge variant="info">
                Slide {activeSlideIndex + 1} / {slides.length}
              </Badge>
            </div>

            <div className="my-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-6 text-center">
              <LayoutDashboard className="mb-3 size-10 text-primary/80" />
              <div className="text-base font-semibold text-ink">
                {currentSlide?.dashboardName ?? "Dashboard gắn kèm trong Slide"}
              </div>
              <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
                {currentSlide?.caption ||
                  "Nhấn mở trực tiếp để tương tác đầy đủ bộ lọc chéo, biểu đồ RLS và tải xuất báo cáo của slide này."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  variant="primary"
                  onClick={() => nav(`/dashboards/${encodeURIComponent(linkedDashboardId)}`)}
                >
                  <ExternalLink className="size-4" />
                  Mở Dashboard tương tác →
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between border-t pt-3">
              <Button
                variant="secondary"
                disabled={activeSlideIndex === 0}
                onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="size-4" />
                Slide trước
              </Button>
              <Button
                variant="primary"
                disabled={activeSlideIndex >= slides.length - 1}
                onClick={() =>
                  setActiveSlideIndex((i) => Math.min(slides.length - 1, i + 1))
                }
              >
                Slide tiếp
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </Card>

          <Card className="h-fit space-y-3">
            <div className="flex items-center gap-2 border-b pb-2.5">
              <BookOpen className="size-4 text-primary" />
              <span className="text-sm font-semibold text-ink">Ghi chú thuyết trình</span>
            </div>
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {currentSlide?.notes || "Chưa có ghi chú cho slide này."}
            </p>
          </Card>
        </div>

        {renderStoryEditorDialog()}
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="stories-list-page">
      <PageHeader
        title="Tableau Stories · Trình chiếu báo cáo"
        eyebrow="Data & AI › Tableau Story"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => nav("/stories/preview")}>
              <Presentation className="size-4" />
              Xem khung trình chiếu mẫu
            </Button>
            {canAuthorStory && (
              <Button
                variant="primary"
                data-testid="btn-create-story"
                onClick={openCreateModal}
              >
                <Plus className="size-4" />
                Tạo Story mới
              </Button>
            )}
          </div>
        }
      />

      {loading ? (
        <Card className="py-10 text-center text-sm text-muted-foreground">
          Đang tải danh sách Story…
        </Card>
      ) : stories.length === 0 ? (
        <Card className="py-12 text-center">
          <Presentation className="mx-auto mb-3 size-10 text-primary/70" />
          <div className="text-base font-semibold text-ink">
            Chưa có Story nào được tạo
          </div>
          <p className="mx-auto mt-1 max-w-lg text-xs text-muted-foreground">
            Kết hợp nhiều Dashboard và kết quả dự báo từ AI Studio thành chuỗi slide thuyết trình trực quan theo chuẩn Tableau Story.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {canAuthorStory && (
              <Button variant="primary" onClick={openCreateModal}>
                <Plus className="size-4" />
                Tạo Story mới ngay
              </Button>
            )}
            <Button variant="secondary" onClick={() => nav("/stories/preview")}>
              <Presentation className="size-4" />
              Mở khung trình chiếu 3 Slide mẫu
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map((story) => (
            <Card
              key={story.id}
              data-testid={`story-card-${story.id}`}
              className="flex flex-col justify-between gap-3 transition-all hover:border-primary/50"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-ink">{story.name}</span>
                  <Badge variant="info">{story.slides.length} slides</Badge>
                </div>
                {story.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {story.description}
                  </p>
                )}
                {story.ownerName && (
                  <div className="mt-2 text-[11px] text-muted-foreground">
                    Tác giả: {story.ownerName}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="primary"
                  className="flex-1 justify-center text-xs"
                  onClick={() => nav(`/stories/${encodeURIComponent(story.id)}`)}
                >
                  <Presentation className="size-3.5" />
                  Trình chiếu
                </Button>
                {canAuthorStory && (
                  <>
                    <Button
                      variant="secondary"
                      aria-label={`Chỉnh sửa ${story.name}`}
                      className="px-2.5 text-xs"
                      onClick={() => openEditModal(story)}
                    >
                      <Edit2 className="size-3.5" />
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label={`Xóa ${story.name}`}
                      className="px-2.5 text-xs text-primary"
                      onClick={() => void handleDeleteStory(story)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {renderStoryEditorDialog()}
    </div>
  );
}
