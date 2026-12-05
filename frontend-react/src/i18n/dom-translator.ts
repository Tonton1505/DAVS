import type { Locale } from "./index";

/**
 * Comprehensive VI -> EN dictionary for full-app synchronized language switching.
 * Exact matches are applied first; pattern rules handle dynamic strings with numbers/names.
 */
const EXACT_VI_TO_EN: Record<string, string> = {
  // Navigation & Global
  "Trang chủ": "Home",
  "Dự án": "Projects",
  "Dự án & Nội dung": "Projects & Content",
  "Khám phá": "Explore",
  "Nguồn dữ liệu": "Data Sources",
  "Nhãn dữ liệu": "Data Labels",
  "Người dùng": "Users",
  "Nhóm": "Groups",
  "Cài đặt": "Settings",
  "Cài đặt hệ thống": "System Settings",
  "Tạo mới": "Create new",
  "Tạo dự án": "Create project",
  "Tạo nhóm": "Create group",
  "Tạo người dùng": "Create user",
  "Thêm người dùng": "Add user",
  "Mời người dùng": "Invite user",
  "Tải lên": "Upload",
  "Tải lên workbook": "Upload workbook",
  "Tải xuống": "Download",
  "Xuất bản": "Publish",
  "Lưu": "Save",
  "Lưu thay đổi": "Save changes",
  "Lưu bản sao": "Save copy",
  "Lưu bản riêng": "Save As",
  "Lưu bản mới": "Save as new",
  "Lưu dashboard": "Save dashboard",
  "Lưu sheet": "Save sheet",
  "Lưu view": "Save view",
  "Lưu hành động": "Save action",
  "Lưu cấu hình Tooltip": "Save Tooltip config",
  "Lưu trường tính toán": "Save calculated field",
  "Lưu tham số": "Save parameter",
  "Lưu chế độ xem tùy chỉnh": "Save custom view",
  "Lưu thành workbook mới": "Save as new workbook",
  "Hủy": "Cancel",
  "Đóng": "Close",
  "Xác nhận": "Confirm",
  "Áp dụng": "Apply",
  "Xóa": "Delete",
  "Chỉnh sửa": "Edit",
  "Nhân bản": "Duplicate",
  "Di chuyển": "Move",
  "Chia sẻ": "Share",
  "Bình luận": "Comments",
  "Yêu thích": "Favorite",
  "Đã yêu thích": "Favorited",
  "Hoàn tác": "Undo",
  "Làm lại": "Redo",
  "Đặt lại": "Reset",
  "Đặt lại bộ lọc": "Reset filters",
  "Thử lại": "Retry",
  "Quay lại": "Back",
  "Quay lại Dự án": "Back to Projects",
  "Xem tất cả": "View all",
  "Tìm kiếm": "Search",
  "Lọc": "Filter",
  "Bộ lọc": "Filters",
  "Tất cả": "All",
  "Mặc định": "Default",
  "Đang tải...": "Loading...",
  "Đang lưu…": "Saving…",
  "Hoạt động": "Active",
  "Ngừng hoạt động": "Inactive",
  "Bị khóa": "Locked",
  "Chờ kích hoạt": "Pending",
  "Chưa gửi thư mời": "Uninvited",
  "Bật": "Enabled",
  "Tắt": "Disabled",
  "Cho phép": "Allow",
  "Từ chối": "Deny",
  "Quyền": "Permissions",
  "Phân quyền": "Permissions",
  "Lịch sử phiên bản": "Version History",
  "Lịch sử phiên bản & Tải xuống": "Version History & Download",
  "Nhật ký kiểm toán": "Audit Logs",
  "Tích hợp": "Integrations",
  "Ứng dụng kết nối": "Connected Apps",
  "Bảo mật dòng (RLS)": "Row-Level Security (RLS)",

  // Projects & Workbooks
  "Tất cả dự án": "All Projects",
  "Tạo dự án mới": "Create New Project",
  "Tên dự án": "Project name",
  "Mô tả": "Description",
  "Mô tả (tùy chọn)": "Description (optional)",
  "Chế độ quyền": "Permission mode",
  "Chế độ quyền dự án": "Project permission mode",
  "Khóa theo dự án": "Locked to project",
  "Khóa theo dự án (Locked)": "Locked to project",
  "Tùy chỉnh theo mục": "Customizable per item",
  "Tùy chỉnh theo từng mục (Customizable)": "Customizable per item",
  "Dự án cha": "Parent project",
  "Dự án đích": "Target project",
  "Dự án đích (yêu cầu quyền PUBLISH)": "Target project (PUBLISH required)",
  "Dự án lưu (yêu cầu quyền PUBLISH)": "Target project (PUBLISH required)",
  "Chưa có dự án nào.": "No projects yet.",
  "Chưa có mục nào": "No items yet",
  "Chưa có nội dung nào trong dự án này.": "No content in this project yet.",
  "Thư mục": "Folders",
  "Tài liệu": "Workbooks",
  "Tìm theo tên dự án, workbook…": "Search projects, workbooks…",
  "Tìm dự án, workbook…": "Search projects, workbooks…",
  "Gán nhãn": "Assign label",
  "Gỡ nhãn": "Remove label",
  "Khôi phục": "Restore",
  "Ghi đè (Tạo phiên bản mới)": "Overwrite (Create new version)",

  // Data Sources, Prep & Modeling
  "Kết nối dữ liệu": "Connect data",
  "Kết nối nguồn dữ liệu": "Connect Data Source",
  "Kết nối nguồn dữ liệu mới": "Connect New Data Source",
  "Loại kết nối": "Connection type",
  "Chọn loại nguồn dữ liệu": "Select data source type",
  "Chế độ kết nối": "Connection mode",
  "Chế độ & xem trước": "Mode & Preview",
  "Trực tiếp (Live)": "Live",
  "Trích xuất (Extract)": "Extract",
  "Kiểm tra kết nối": "Test connection",
  "Làm mới ngay": "Refresh now",
  "Làm mới dữ liệu": "Refresh data",
  "Lịch làm mới": "Refresh schedule",
  "Lịch sử làm mới": "Refresh history",
  "Chuẩn bị dữ liệu": "Data Prep",
  "Mô hình hóa dữ liệu": "Data Modeling",
  "Chưa có nguồn dữ liệu nào.": "No data sources yet.",
  "Đã kết nối": "Connected",
  "Chưa kết nối": "Disconnected",
  "Cần kết nối lại": "Reconnect required",
  "Máy chủ": "Host",
  "Cổng": "Port",
  "Tên cơ sở dữ liệu": "Database name",
  "Tên đăng nhập": "Username",
  "Mật khẩu": "Password",

  // Labels
  "Danh mục nhãn": "Label Categories",
  "Tạo nhãn mới": "Create New Label",
  "Chỉnh sửa nhãn": "Edit Label",
  "Giá trị nhãn": "Label value",
  "Màu sắc": "Color",
  "Loại nhãn": "Label type",

  "Quản lý nhãn dữ liệu": "Data Label Management",
  "Tạo danh mục": "Create Category",
  "Tạo danh mục nhãn mới": "Create New Label Category",
  "Tạo nhãn": "Create Label",
  "Tất cả danh mục": "All Categories",
  "Cảnh báo chất lượng": "Quality Warning",
  "Cảnh báo": "Warning",
  "(Cảnh báo)": "(Warning)",
  "Chứng nhận": "Certification",
  "Đã chứng nhận": "Certified",
  "Độ nhạy cảm": "Sensitivity",
  "Danh mục": "Category",
  "Đối tượng gán": "Assigned Objects",
  "Đối tượng": "Objects",
  "đối tượng": "objects",
  "Gán": "Assign",
  "Gán đối tượng": "Assign object",
  "Gỡ": "Remove",
  "Gỡ nhãn khỏi đối tượng": "Remove label from object",
  "Xóa nhãn": "Delete label",
  "Tìm nhãn theo giá trị hoặc mô tả…": "Search labels by value or description...",
  "Tìm nhãn theo giá trị hoặc mô tả...": "Search labels by value or description...",
  "Mô tả danh mục": "Category description",
  "Mô tả nhãn": "Label description",
  "Tên danh mục": "Category name",
  "Là danh mục cảnh báo (hiển thị nổi bật cho người xem)": "Warning category (highlighted for viewers)",
  "Đánh dấu là nhãn cảnh báo (hiển thị màu đỏ nổi bật)": "Mark as warning label (highlighted in red)",
  "Loại tài nguyên đối tượng": "Target resource type",
  "ID đối tượng (UUID)": "Object ID (UUID)",
  "Datasource (Nguồn dữ liệu)": "Datasource",
  "Project (Dự án)": "Project",
  "Table (Bảng)": "Table",
  "Workbook (Sổ làm việc)": "Workbook",

  // Pagination & JSX split fragments
  "Hiển thị": "Showing",
  "trên": "of",
  "dòng": "rows",
  "mục con": "items",
  "thành viên": "members",
  "Đã chọn": "Selected",
  "Trang trước": "Previous",
  "Trang sau": "Next",

  // Admin: Users, Groups, Settings
  "Quản trị": "Admin",
  "Quản trị viên": "Administrator",
  "Quản lý người dùng": "User Management",
  "Quản lý nhóm": "Group Management",
  "Thêm nhóm": "Add Group",
  "Tạo ứng dụng kết nối": "Create Connected App",
  "Kích hoạt": "Activate",
  "Kích hoạt ngay": "Activate now",
  "Vô hiệu hóa": "Disable",
  "Mời lại": "Resend",
  "Hệ thống": "System",
  "Số thành viên": "Members",
  "Lần đăng nhập cuối": "Last Login",
  "Lần làm mới cuối": "Last Refresh",
  "Chưa đăng nhập": "Never signed in",
  "Tất cả vai trò": "All roles",
  "Tất cả trạng thái": "All statuses",
  "Đang hoạt động": "Active",
  "Lọc theo vai trò": "Filter by role",
  "Lọc theo trạng thái": "Filter by status",
  "Tìm tên hoặc email…": "Search name or email...",
  "Tìm tên hoặc email...": "Search name or email...",
  "Tìm người dùng…": "Search users...",
  "Tìm người dùng...": "Search users...",
  "Tìm người dùng để thêm vào nhóm…": "Search users to add to group...",
  "Tìm người dùng thêm vào nhóm": "Search users to add to group",
  "Không tìm thấy người dùng": "No users found",
  "Không có người dùng": "No users",
  "Thử thay đổi bộ lọc hoặc thêm người dùng mới.": "Try changing filters or adding a new user.",
  "Lưu cấu hình": "Save Settings",
  "Đang tải cấu hình hệ thống…": "Loading system settings...",
  "Chưa có cấu hình nào.": "No settings configured yet.",
  "Chưa có nhật ký kiểm toán nào.": "No audit logs yet.",
  "Chưa có ứng dụng kết nối nào. Hãy tạo ứng dụng đầu tiên.": "No connected apps yet. Create your first app.",
  "Chưa có ánh xạ bảo mật dòng nào.": "No row-level security mappings yet.",
  "Thêm ánh xạ lọc theo dòng": "Add Row Filter Mapping",
  "Xóa quy tắc RLS": "Delete RLS rule",
  "Xóa người dùng": "Delete user",
  "Xóa ứng dụng": "Delete app",
  "Xóa dự án": "Delete project",
  "Đổi tên dự án": "Rename project",
  "Đổi tên": "Rename",
  "Tên đầy đủ": "Full name",
  "Họ và tên": "Full name",
  "Vai trò": "Role",
  "Vai trò hệ thống": "Site Role",
  "Vai trò hàng loạt": "Bulk role",
  "Trạng thái": "Status",
  "Thao tác": "Actions",
  "Hành động": "Actions",
  "Nhập từ CSV": "Import CSV",
  "Gửi lại lời mời": "Resend invitation",
  "Chuyển quyền sở hữu": "Transfer ownership",
  "Thành viên": "Members",
  "Thêm thành viên": "Add member",
  "Thêm": "Add",
  "Tên nhóm": "Group name",
  "Mô tả nhóm": "Group description",
  "Chỉnh sửa nhóm": "Edit group",
  "Thông tin chung": "General",
  "Bảo mật": "Security",
  "Giấy phép": "Licenses",
  "Giấy phép Creator": "Creator Licenses",
  "Giấy phép Explorer": "Explorer Licenses",
  "Giấy phép Viewer": "Viewer Licenses",
  "Giấy phép Site Admin": "Site Admin Licenses",
  "Tài khoản": "Account",
  "Tài khoản Demo": "Demo Account",
  "Tài khoản hệ thống": "System Account",
  "Tên": "Name",
  "Loại": "Type",
  "Chế độ": "Mode",
  "Cập nhật": "Update",
  "Làm mới": "Refresh",
  "Lịch sử": "History",
  "Thời điểm": "Timestamp",
  "Thất bại": "Failed",
  "Hôm nay": "Today",
  "Không áp dụng": "N/A",
  "Chủ sở hữu": "Owner",
  "Người nhận": "Recipient",
  "Tần suất": "Frequency",
  "Múi giờ": "Timezone",
  "Giờ chạy": "Run time",
  "Hằng ngày": "Daily",
  "Hằng tuần": "Weekly",
  "Hằng tháng": "Monthly",
  "Đầy đủ (Full)": "Full",
  "Tăng dần (Incremental)": "Incremental",
  "Phạm vi": "Scope",
  "Định dạng": "Format",
  "Sắp xếp": "Sort",
  "Sắp xếp: Ngày sửa": "Sort: Modified",
  "Tên A-Z": "Name A-Z",
  "Ghi chú": "Notes",
  "Trường": "Field",
  "Giá trị": "Value",
  "Tải về": "Download",
  "Khám phá dữ liệu": "Data Exploration",
  "Mô hình dữ liệu": "Data Model",
  "Hồ sơ dữ liệu": "Data Profile",
  "Thiết lập quyền truy cập": "Access Permissions",
  "Quyền dự án": "Project Permissions",
  "Không có nội dung nào trong thư mục này.": "No content in this folder.",
  "Nội dung › Dự án": "Content › Projects",
  "Quản trị › Người dùng": "Admin › Users",
  "Dự án › Thiết lập quyền": "Projects › Permissions",
  "Dự án & Nội dung › Tải lên": "Projects & Content › Upload",
  "Nguồn dữ liệu › Kết nối mới": "Data Sources › New Connection",
  "Nguồn dữ liệu đã xuất bản": "Published Data Sources",
  "Đang tải danh sách nguồn dữ liệu…": "Loading data sources...",
  "Đang tải cấu hình quyền…": "Loading permissions...",
  "Đang tải dữ liệu": "Loading data",
  "Đăng nhập": "Sign in",
  "Quên mật khẩu": "Forgot password",
  "Ghi nhớ đăng nhập": "Remember me",
  "Hiện mật khẩu": "Show password",
  "Cửa sổ đăng nhập nền tảng ngoài (OAuth 2.0)": "External Platform OAuth 2.0 Login",
  "Chưa chỉ định": "Unspecified",
  "Tất cả sheet": "All sheets",
  "View hiện tại": "Current view",
  "Xuất báo cáo": "Export report",
  "Chia sẻ nội dung": "Share content",
  "Liên kết & Nhúng": "Link & Embed",
  "Liên kết trực tiếp": "Direct link",
  "Mã nhúng iframe": "Iframe embed code",
  "Gửi thông báo email": "Send email notification",
  "Gửi": "Send",
  "Gửi câu trả lời": "Reply",
  "Viết bình luận… Dùng @ để nhắc ai đó": "Write a comment... Use @ to mention someone",
  "Chưa có bình luận nào. Hãy là người đầu tiên bình luận!": "No comments yet. Be the first to comment!",

  // Sheet Builder (UC15 & UC16)
  "Tạo sheet": "Create sheet",
  "Dữ liệu": "Data",
  "Tìm trường…": "Search fields…",
  "Tạo trường tính toán": "Create Calculated Field",
  "Tạo trường tính toán & Tham số (UC16)": "Create Calculated Field & Parameter (UC16)",
  "Trường tính toán (Calculated Field)": "Calculated Field",
  "Tham số (Parameter)": "Parameter",
  "Công thức tính toán": "Formula",
  "Chèn hàm mẫu": "Insert sample function",
  "Công thức hợp lệ và sẵn sàng tính toán.": "Formula is valid and ready to calculate.",
  "Cột": "Columns",
  "Hàng": "Rows",
  "Thẻ Marks": "Marks Card",
  "Màu": "Color",
  "Kích cỡ": "Size",
  "Nhãn": "Label",
  "Chi tiết": "Detail",
  "Show Me (Loại biểu đồ)": "Show Me (Chart Type)",
  "Biểu đồ cột (Bar Chart)": "Bar Chart",
  "Biểu đồ đường (Line Chart)": "Line Chart",
  "Biểu đồ tròn (Pie Chart)": "Pie Chart",
  "Biểu đồ vùng (Area Chart)": "Area Chart",
  "Biểu đồ phân tán (Scatter Plot)": "Scatter Plot",
  "Bảng dữ liệu (Table)": "Data Table",
  "Tròn": "Pie",
  "Đường": "Line",
  "Phân tán": "Scatter",
  "Vùng": "Area",
  "Bảng": "Table",
  "Ngày đặt hàng": "Order Date",
  "Khách hàng": "Customer",
  "Sản phẩm": "Product",
  "Kênh": "Channel",
  "Doanh số": "Sales",
  "Lợi nhuận": "Profit",
  "Số lượng": "Quantity",
  "Giảm giá": "Discount",
  "Chi phí": "Cost",

  // Dashboard Designer & Actions (UC17 & UC18)
  "Thiết kế dashboard": "Design dashboard",
  "Sheets khả dụng": "Available Sheets",
  "Đối tượng hỗ trợ": "Dashboard Objects",
  "Văn bản": "Text",
  "Hình ảnh": "Image",
  "Bộ lọc": "Filter",
  "Tham số": "Parameter",
  "Thuộc tính Dashboard": "Dashboard Properties",
  "+ Tạo mới": "+ New",
  "Dashboard đã lưu": "Saved Dashboards",
  "-- Tạo dashboard mới --": "-- Create new dashboard --",
  "Tên dashboard (BUS-VIZ-05)": "Dashboard Name (BUS-VIZ-05)",
  "Nhập tên dashboard...": "Enter dashboard name...",
  "Kích thước canvas": "Canvas Size",
  "Tự động thích ứng (Automatic)": "Automatic",
  "Cố định (Fixed 1366 × 768)": "Fixed (1366 × 768)",
  "Phạm vi co giãn (Range)": "Range",
  "Tiêu đề / Chú thích nguồn": "Title / Source Footnote",
  "Nhập chú thích nguồn dữ liệu (tối đa 500 ký tự)...": "Enter data source footnote (max 500 chars)...",
  "Thiết bị xem trước (Device Preview)": "Device Preview",
  "Cấu hình tương tác (UC18)": "Configure Interactions (UC18)",
  "Chỉnh sửa Tooltip (UC18)": "Edit Tooltip (UC18)",
  "Chỉnh sửa Tooltip": "Edit Tooltip",
  "Tương tác & Hành động (UC18)": "Interactions & Actions (UC18)",
  "Cấu hình Filter, Highlight, URL và Tooltip cho Dashboard.":
    "Configure Filter, Highlight, URL actions and Tooltips for this Dashboard.",
  "Thêm hành động": "Add action",
  "Tạo hành động tương tác mới": "Create New Interactive Action",
  "Tên hành động": "Action name",
  "Loại hành động": "Action type",
  "Lọc dữ liệu (Filter)": "Filter",
  "Làm nổi bật (Highlight)": "Highlight",
  "Mở liên kết web (URL Action)": "Open Web Link (URL Action)",
  "Chuyển sang Sheet khác (Go to Sheet)": "Go to Sheet",
  "Thay đổi tham số (Change Parameter)": "Change Parameter",
  "Kích hoạt khi (Trigger Event)": "Trigger Event",
  "Nhấp chọn (Select)": "Select",
  "Di chuột qua (Hover)": "Hover",
  "Từ trình đơn ngữ cảnh (Menu)": "Menu",
  "Sheet nguồn": "Source Sheet",
  "Sheet đích": "Target Sheet",
  "Đường dẫn liên kết (HTTPS)": "Target URL (HTTPS)",
  "Cấu hình Tooltip hiển thị (UC18)": "Tooltip Display Configuration (UC18)",
  "Sheet áp dụng": "Target Sheet",
  "Hiển thị Tooltip khi di chuột qua điểm dữ liệu": "Show Tooltip on hover",
  "Mẫu nội dung Tooltip": "Tooltip template",
  "Các trường hiển thị trong Tooltip": "Fields shown in Tooltip",
  "Kéo thả các cạnh hoặc bấm nút +/- để căn chỉnh độ rộng cột":
    "Use +/- buttons to adjust column span",
  "Chưa có hành động nào được cấu hình cho dashboard này.":
    "No interactive actions configured for this dashboard yet.",

  // Dashboard View & Explore (UC19 & UC20)
  "Tổng quan kinh doanh": "Business Overview",
  "Tổng quan kinh doanh 2026": "Business Overview 2026",
  "Doanh số theo tháng": "Monthly Sales",
  "Doanh số theo vùng": "Sales by Region",
  "Cơ cấu kênh bán hàng": "Sales Channel Breakdown",
  "Cơ cấu kênh": "Channel Mix",
  "Top sản phẩm": "Top Products",
  "Phân bố tương đối theo khu vực": "Relative distribution by region",
  "Công ty ABC · Đơn vị: triệu đồng": "ABC Corp · Unit: million VND",
  "Tất cả vùng": "All regions",
  "Tất cả vùng được phép": "All allowed regions",
  "Miền Bắc": "North",
  "Miền Trung": "Central",
  "Miền Nam": "South",
  "Tây Nguyên": "Central Highlands",
  "Năm": "Year",
  "Top N (tham số)": "Top N (parameter)",
  "Lưu / Quản lý View": "Save / Manage Views",
  "Hành động tương tác (UC18):": "Interactive Actions (UC18):",
  "View tùy chỉnh (Custom Views)": "Custom Views",
  "Quản lý và chuyển đổi các góc nhìn dữ liệu cá nhân của bạn.":
    "Manage and switch between your personal saved views.",
  "Danh sách view": "Saved views",
  "Tạo view mới": "Create new view",
  "Tên view tùy chỉnh": "Custom view name",
  "Đặt làm view mặc định khi tôi mở dashboard này": "Set as my default view for this dashboard",
  "Chia sẻ view này cho những người khác có quyền xem": "Share this view with other viewers",
  "Lưu bản sao workbook (Save-As)": "Save Workbook Copy (Save As)",
  "Lưu cấu hình view và dashboard này thành một workbook độc lập trong dự án của bạn.":
    "Save this view and dashboard configuration as an independent workbook in your project.",
  "Tên workbook mới": "New workbook name",
  "Ghi chú bản sao…": "Copy notes…",
  "Nhập tên workbook…": "Enter workbook name…",
  "Khám phá trên nguồn đã xuất bản (không sửa đổi nguồn gốc · BUS-VIZ-17)":
    "Explore on published source (original source unchanged · BUS-VIZ-17)",
  "Đặt làm mặc định": "Set as default",
  "Chia sẻ view này (BUS-VIZ-18)": "Share this view (BUS-VIZ-18)",
  "Báo cáo bán hàng Q4": "Q4 Sales Report",
  "Bộ lọc nhanh: Vùng kinh doanh": "Quick Filter: Business Region",
  "Nhập ghi chú hoặc phân tích tại đây...": "Enter notes or analysis here...",
  "Đang tải dữ liệu và biểu đồ của tài liệu...": "Loading document data and charts...",
};

const PATTERN_VI_TO_EN: Array<[RegExp, string]> = [
  [/^Xin chào,\s*(.+)$/, "Welcome, $1"],
  [/^Xin chào$/, "Welcome"],
  [/^Trang chủ › (.+)$/, "Home › $1"],
  [/^Dự án › (.+)$/, "Projects › $1"],
  [/^Thiết kế · (.+)$/, "Design · $1"],
  [/^Phân tích Web Edit \(SCR-20\) · (.+)$/, "Web Edit Analysis (SCR-20) · $1"],
  [/^Hành động tương tác \((\d+)\)$/, "Interactive Actions ($1)"],
  [/^Hành động \((\d+)\)$/, "Actions ($1)"],
  [/^Danh sách hành động \((\d+\/\d+)\)$/, "Actions list ($1)"],
  [/^(\d+) đối tượng$/, "$1 objects"],
  [/^Hiển thị (\d+)[–-](\d+) trên (\d+)$/, "Showing $1–$2 of $3"],
  [/^Đã chọn (\d+)$/, "Selected $1"],
  [/^(\d+) thành viên$/, "$1 members"],
  [/^(\d+) mục con$/, "$1 items"],
  [/^Tác giả:\s*(.+)$/, "Author: $1"],
  [/^Top (\d+) sản phẩm$/, "Top $1 Products"],
  [/^Tổng: (\d+) triệu \((\d+) bản ghi\) · Nhấp vào cột để lọc$/, "Total: $1M ($2 records) · Click a bar to filter"],
  [/^Lưới 12 cột · (\d+) đối tượng · Chế độ (.+)$/, "12-column grid · $1 objects · $2 mode"],
  [/^(\d+)\/12 cột$/, "$1/12 cols"],
  [/^Đang lọc:\s*(.+?)\s*\(Xóa lọc\)$/, "Filtering: $1 (Clear)"],
  [/^Bản sao của (.+)$/, "Copy of $1"],
  [/^(.+) \(Bản sao\)$/, "$1 (Copy)"],
  [/^Phiên bản v(\d+)$/, "Version v$1"],
  [/^(\d+) dòng · (\d+) cột$/, "$1 rows · $2 columns"],
  [/^(.+?) · (\d+) dòng · (\d+) cột$/, "$1 · $2 rows · $3 columns"],
  [/^(.+?) · Dữ liệu riêng của tài liệu$/, "$1 · Document-specific data"],
  [/^Bộ lọc Vùng$/, "Region Filter"],
];

export function translateTextToEn(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = EXACT_VI_TO_EN[trimmed];
  if (exact) {
    return raw.replace(trimmed, exact);
  }

  for (const [regex, replacement] of PATTERN_VI_TO_EN) {
    if (regex.test(trimmed)) {
      return raw.replace(trimmed, trimmed.replace(regex, replacement));
    }
  }

  return raw;
}

const EXACT_EN_TO_VI: Record<string, string> = (() => {
  const rev: Record<string, string> = {};
  for (const [vi, en] of Object.entries(EXACT_VI_TO_EN)) {
    if (!(en in rev)) {
      rev[en] = vi;
    }
  }
  return rev;
})();

const PATTERN_EN_TO_VI: Array<[RegExp, string]> = [
  [/^Welcome,\s*(.+)$/, "Xin chào, $1"],
  [/^Welcome$/, "Xin chào"],
  [/^Home › (.+)$/, "Trang chủ › $1"],
  [/^Projects › (.+)$/, "Dự án › $1"],
  [/^Design · (.+)$/, "Thiết kế · $1"],
  [/^Web Edit Analysis \(SCR-20\) · (.+)$/, "Phân tích Web Edit (SCR-20) · $1"],
  [/^Interactive Actions \((\d+)\)$/, "Hành động tương tác ($1)"],
  [/^Actions \((\d+)\)$/, "Hành động ($1)"],
  [/^Actions list \((\d+\/\d+)\)$/, "Danh sách hành động ($1)"],
  [/^(\d+) items$/, "$1 mục con"],
  [/^(\d+) objects$/, "$1 đối tượng"],
  [/^(\d+) members$/, "$1 thành viên"],
  [/^Showing (\d+)[–-](\d+) of (\d+)$/, "Hiển thị $1–$2 trên $3"],
  [/^Selected (\d+)$/, "Đã chọn $1"],
  [/^Author:\s*(.+)$/, "Tác giả: $1"],
  [/^Top (\d+) Products$/, "Top $1 sản phẩm"],
  [/^Total: (\d+)M \((\d+) records\) · Click a bar to filter$/, "Tổng: $1 triệu ($2 bản ghi) · Nhấp vào cột để lọc"],
  [/^12-column grid · (\d+) objects · (.+) mode$/, "Lưới 12 cột · $1 đối tượng · Chế độ $2"],
  [/^(\d+)\/12 cols$/, "$1/12 cột"],
  [/^Filtering:\s*(.+?)\s*\(Clear\)$/, "Đang lọc: $1 (Xóa lọc)"],
  [/^Copy of (.+)$/, "Bản sao của $1"],
  [/^(.+) \(Copy\)$/, "$1 (Bản sao)"],
  [/^Version v(\d+)$/, "Phiên bản v$1"],
  [/^(\d+) rows · (\d+) columns$/, "$1 dòng · $2 cột"],
  [/^(.+?) · (\d+) rows · (\d+) columns$/, "$1 · $2 dòng · $3 cột"],
  [/^(.+?) · Document-specific data$/, "$1 · Dữ liệu riêng của tài liệu"],
  [/^Region Filter$/, "Bộ lọc Vùng"],
];

export function translateTextToVi(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = EXACT_EN_TO_VI[trimmed];
  if (exact) {
    return raw.replace(trimmed, exact);
  }

  for (const [regex, replacement] of PATTERN_EN_TO_VI) {
    if (regex.test(trimmed)) {
      return raw.replace(trimmed, trimmed.replace(regex, replacement));
    }
  }

  return raw;
}

const originalTextNodes = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Record<string, string>>();
const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE"]);

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.getAttribute("data-no-translate") === "true") return true;
    curr = curr.parentElement;
  }
  return false;
}

function applyToTextNode(node: Text, locale: Locale) {
  if (shouldSkipElement(node.parentElement)) return;

  const current = node.nodeValue ?? "";
  if (!current.trim()) return;

  if (locale === "vi") {
    const orig = originalTextNodes.get(node);
    if (orig !== undefined) {
      // Only restore if the DOM node still holds the English translation we wrote
      if (current === translateTextToEn(orig) && current !== orig) {
        node.nodeValue = orig;
      }
      originalTextNodes.delete(node);
      return;
    }
    const toVi = translateTextToVi(current);
    if (toVi !== current) {
      node.nodeValue = toVi;
    }
    return;
  }

  const translated = translateTextToEn(current);
  if (translated !== current) {
    if (!originalTextNodes.has(node)) {
      originalTextNodes.set(node, current);
    }
    node.nodeValue = translated;
  }
}

function applyToElementAttrs(el: Element, locale: Locale) {
  if (shouldSkipElement(el)) return;

  if (locale === "vi") {
    const saved = originalAttrs.get(el);
    if (saved) {
      for (const [attr, origVal] of Object.entries(saved)) {
        const currVal = el.getAttribute(attr);
        if (currVal === translateTextToEn(origVal) && currVal !== origVal) {
          el.setAttribute(attr, origVal);
        }
      }
      originalAttrs.delete(el);
    }
    for (const attr of TRANSLATABLE_ATTRS) {
      const val = el.getAttribute(attr);
      if (!val || !val.trim()) continue;
      const toVi = translateTextToVi(val);
      if (toVi !== val) {
        el.setAttribute(attr, toVi);
      }
    }
    return;
  }

  for (const attr of TRANSLATABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (!val || !val.trim()) continue;
    const translated = translateTextToEn(val);
    if (translated !== val) {
      let saved = originalAttrs.get(el);
      if (!saved) {
        saved = {};
        originalAttrs.set(el, saved);
      }
      if (!(attr in saved)) {
        saved[attr] = val;
      }
      el.setAttribute(attr, translated);
    }
  }
}

export function applyDomLocale(root: Node, locale: Locale) {
  if (root.nodeType === Node.TEXT_NODE) {
    applyToTextNode(root as Text, locale);
    return;
  }

  if (root.nodeType === Node.ELEMENT_NODE) {
    applyToElementAttrs(root as Element, locale);
  }

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );

  let current = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      applyToTextNode(current as Text, locale);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      applyToElementAttrs(current as Element, locale);
    }
    current = walker.nextNode();
  }
}
