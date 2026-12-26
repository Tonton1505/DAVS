import { lazy } from "react";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
} from "react-router";
import { Button } from "./components/ui";
import MainLayout from "./components/layout/MainLayout";
import GlobalTruncationTooltip from "./components/ui/GlobalTruncationTooltip";
import { useAuthStore } from "./stores/auth.store";
import { roleCan, routeAccess } from "./common/permission-config/role-permissions";
import { MESSAGES } from "./common/constants/messages";
import LoginPage from "./pages/auth/LoginPage";
import ActivateAccountPage from "./pages/auth/ActivateAccountPage";

const HomePage = lazy(() => import("./pages/viewer/HomePage"));
const DashboardViewPage = lazy(() => import("./pages/viewer/DashboardViewPage"));
const FavoritesPage = lazy(() => import("./pages/portal/FavoritesPage"));
const RecentsPage = lazy(() => import("./pages/portal/RecentsPage"));
const SharedWithMePage = lazy(() => import("./pages/portal/SharedWithMePage"));
const CollectionsPage = lazy(() => import("./pages/portal/CollectionsPage"));
const RecycleBinPage = lazy(() => import("./pages/portal/RecycleBinPage"));
const ExplorePage = lazy(() => import("./pages/explorer/ExplorePage"));
const AdHocAnalysisPage = lazy(() => import("./pages/explorer/AdHocAnalysisPage"));
const ProjectsPage = lazy(() => import("./pages/creator/ProjectsPage"));
const CreateProjectPage = lazy(() => import("./pages/creator/projects/CreateProjectPage"));
const ProjectPermissionsPage = lazy(() => import("./pages/creator/ProjectPermissionsPage"));
const WorkbookUploadPage = lazy(() => import("./pages/creator/WorkbookUploadPage"));
const LabelsPage = lazy(() => import("./pages/creator/LabelsPage"));
const VersionHistoryPage = lazy(() => import("./pages/creator/VersionHistoryPage"));
const DataSourcesPage = lazy(() => import("./pages/creator/DataSourcesPage"));
const ConnectDataPage = lazy(() => import("./pages/creator/ConnectDataPage"));
const DataPrepPage = lazy(() => import("./pages/creator/DataPrepPage"));
const DataModelPage = lazy(() => import("./pages/creator/DataModelPage"));
const SheetBuilderPage = lazy(() => import("./pages/creator/SheetBuilderPage"));
const DashboardDesignerPage = lazy(() => import("./pages/creator/DashboardDesignerPage"));
const PublishWorkbookPage = lazy(() => import("./pages/creator/PublishWorkbookPage"));
const DataPipelinePage = lazy(() => import("./pages/creator/DataPipelinePage"));
const SqlWorkspacePage = lazy(() => import("./pages/creator/SqlWorkspacePage"));
const AiStudioPage = lazy(() => import("./pages/creator/AiStudioPage"));
const StoriesPage = lazy(() => import("./pages/creator/StoriesPage"));
const UsersPage = lazy(() => import("./pages/admin/UsersPage"));
const AddUsersPage = lazy(() => import("./pages/admin/AddUsersPage"));
const GroupsPage = lazy(() => import("./pages/admin/GroupsPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));
const CanvasDemoPage = lazy(() => import("./pages/dev/CanvasDemoPage"));
const ComponentsDemoPage = lazy(() => import("./pages/dev/ComponentsDemoPage"));

function Guard() {
  const role = useAuthStore((s) => s.role),
    loc = useLocation();
  if (!role) return <Navigate to="/login" replace />;
  const rule = routeAccess.find(([re]) => re.test(loc.pathname));
  if (rule && !roleCan(role, rule[1])) return <Navigate to="/403" replace />;
  return <Outlet />;
}
function ErrorPage({ code }: { code: "403" | "404" }) {
  const nav = useNavigate();
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center text-center">
      <div className="text-7xl font-bold text-border">{code}</div>
      <div className="mt-4 text-xl font-semibold">
        {code === "403" ? "Không có quyền truy cập" : "Không tìm thấy trang"}
      </div>
      <div className="mt-2 text-sm text-muted-foreground">
        {code === "403"
          ? MESSAGES.forbidden
          : "Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển."}
      </div>
      <Button variant="primary" className="mt-6" onClick={() => nav("/")}>
        Về trang chủ
      </Button>
    </div>
  );
}

const router = createBrowserRouter([
  { path: "/login", Component: LoginPage },
  { path: "/activate", Component: ActivateAccountPage },
  ...(import.meta.env.DEV
    ? [
        { path: "/dev/components", Component: ComponentsDemoPage },
        { path: "/dev/canvas", Component: CanvasDemoPage },
      ]
    : []),
  {
    Component: Guard,
    children: [
      {
        Component: MainLayout,
        children: [
          { index: true, Component: HomePage },
          { path: "favorites", Component: FavoritesPage },
          { path: "recents", Component: RecentsPage },
          { path: "shared-with-me", Component: SharedWithMePage },
          { path: "collections", Component: CollectionsPage },
          { path: "recycle-bin", Component: RecycleBinPage },
          { path: "projects", Component: ProjectsPage },
          { path: "projects/new", Component: CreateProjectPage },
          { path: "projects/:id", Component: ProjectsPage },
          { path: "projects/:id/permissions", Component: ProjectPermissionsPage },
          { path: "dashboards/:id", Component: DashboardViewPage },
          { path: "dashboards/:id/design", Component: DashboardDesignerPage },
          { path: "explore", Component: ExplorePage },
          { path: "explore/:sourceId", Component: AdHocAnalysisPage },
          { path: "workbooks/upload", Component: WorkbookUploadPage },
          { path: "projects/:id/upload", Component: WorkbookUploadPage },
          { path: "workbooks/:id/versions", Component: VersionHistoryPage },
          { path: "workbooks/:id/publish", Component: PublishWorkbookPage },
          { path: "labels", Component: LabelsPage },
          { path: "data-sources", Component: DataSourcesPage },
          { path: "data-sources/new", Component: ConnectDataPage },
          { path: "datasources", Component: DataSourcesPage },
          { path: "datasources/new", Component: ConnectDataPage },
          { path: "datasources/:id/prep", Component: DataPrepPage },
          { path: "datasources/:id/model", Component: DataModelPage },
          { path: "prep/:flowId", Component: DataPrepPage },
          { path: "model/:sourceId", Component: DataModelPage },
          { path: "sheets/:id/edit", Component: SheetBuilderPage },
          { path: "pipeline", Component: DataPipelinePage },
          { path: "sql-workspace", Component: SqlWorkspacePage },
          { path: "ai-studio", Component: AiStudioPage },
          { path: "stories", Component: StoriesPage },
          { path: "stories/:id", Component: StoriesPage },
          { path: "admin/users", Component: UsersPage },
          { path: "admin/users/add", Component: AddUsersPage },
          { path: "admin/users/new", Component: AddUsersPage },
          { path: "admin/groups", Component: GroupsPage },
          { path: "admin/settings", Component: SettingsPage },
          { path: "admin/settings/integrations", Component: SettingsPage },
          { path: "403", element: <ErrorPage code="403" /> },
          { path: "404", element: <ErrorPage code="404" /> },
          { path: "*", element: <ErrorPage code="404" /> },
        ],
      },
    ],
  },
]);
export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <GlobalTruncationTooltip />
    </>
  );
}
