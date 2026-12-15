import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Plus,
  Presentation,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import { Badge, Button, Card, PageHeader } from "../../components/ui";
import {
  storyService,
  type StoryDto,
  type StorySlideDto,
} from "../../services/story.service";
import { useAuthStore } from "../../stores/auth.store";

const SAMPLE_SKELETON_SLIDES: readonly StorySlideDto[] = [
  {
    id: "slide-1",
    title: "Tổng quan doanh thu toàn hệ thống",
    caption: "Điểm nhấn tăng trưởng quý hiện tại",
    notes: "Trình bày xu hướng doanh thu và tỷ trọng đóng góp theo từng khu vực.",
    dashboardName: "Tổng quan kinh doanh",
  },
  {
    id: "slide-2",
    title: "Phân tích chi tiết theo danh mục",
    caption: "Nhóm sản phẩm chủ lực & biên lợi nhuận",
    notes: "Đối chiếu hiệu quả từng nhóm mặt hàng sau khi làm sạch qua Data Pipeline.",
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

export default function StoriesPage() {
  const { id: routeStoryId } = useParams<{ id?: string }>();
  const nav = useNavigate();
  const role = useAuthStore((s) => s.role);
  const canAuthorStory = role === "admin" || role === "creator";

  const [stories, setStories] = useState<StoryDto[]>([]);
  const [activeStory, setActiveStory] = useState<StoryDto | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [loading, setLoading] = useState(false);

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

  const isPresentationView = Boolean(routeStoryId);
  const slides: readonly StorySlideDto[] =
    activeStory && activeStory.slides.length > 0
      ? activeStory.slides
      : SAMPLE_SKELETON_SLIDES;
  const currentSlide = slides[Math.min(activeSlideIndex, slides.length - 1)] ?? slides[0];

  if (isPresentationView) {
    return (
      <div className="space-y-4" data-testid="story-player-view">
        <PageHeader
          title={activeStory?.name ?? "Khung trình chiếu Tableau Story"}
          eyebrow="Data & AI › Tableau Story › Trình chiếu"
          actions={
            <div className="flex items-center gap-2">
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
                key={slide.id}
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
              <LayoutDashboard className="mb-2 size-9 text-primary/70" />
              <div className="text-sm font-semibold text-ink">
                {currentSlide?.dashboardName ?? "Khung hiển thị Dashboard trong Slide"}
              </div>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Nội dung Dashboard trực tiếp của từng slide báo cáo sẽ được nhúng và tương tác tại khung này.
              </p>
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
            <p className="text-xs leading-relaxed text-muted-foreground">
              {currentSlide?.notes || "Chưa có ghi chú cho slide này."}
            </p>
          </Card>
        </div>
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
              <Button variant="primary" onClick={() => nav("/stories/preview")}>
                <Plus className="size-4" />
                Khung tạo Story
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
            Khung quản lý Tableau Story đã sẵn sàng
          </div>
          <p className="mx-auto mt-1 max-w-lg text-xs text-muted-foreground">
            Kết hợp nhiều Dashboard và kết quả dự báo từ AI Studio thành chuỗi slide thuyết trình trực quan theo chuẩn Tableau Story.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="primary" onClick={() => nav("/stories/preview")}>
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
              </div>
              <Button
                variant="secondary"
                className="w-full justify-center text-xs"
                onClick={() => nav(`/stories/${encodeURIComponent(story.id)}`)}
              >
                <Presentation className="size-3.5" />
                Trình chiếu
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
