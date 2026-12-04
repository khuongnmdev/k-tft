# k-tft — Tài liệu Thiết kế Giao diện & Trải nghiệm Người dùng (UI/UX Design Document)

> **Phiên bản tài liệu**: 1.0  
> **Đối tượng áp dụng**: `public/index.html`, `public/compare.html`, `public/style.css`, `public/app.js`, `public/compare.js`, `public/shared.js`  
> **Phạm vi**: Mobile-first (`393×852` iPhone 16), Tablet (`768px`), Desktop (`1280px+`)  
> **Trạng thái**: Official Design Specification cho các đợt nâng cấp UI/UX tiếp theo của `k-tft`.

---

## 1. Tổng quan & Nguyên tắc thiết kế (Design Principles)

`k-tft` là công cụ phân tích chỉ số Đấu Trường Chân Lý (TFT) không phụ thuộc framework (Vanilla ES Modules + CSS thuần), tối ưu cho 3 nhu cầu chính của kỳ thủ:
1. **Tra cứu nhanh hồ sơ cá nhân**: Rank hiện tại, chuỗi thắng/thua, đội hình leo rank hiệu quả nhất, lịch sử rank qua các mùa và chi tiết lobby 8 người.
2. **Theo dõi Meta sống**: Meta Tier List (S–D) theo bản vá hiện tại, đối chiếu trực tiếp với thành tích cá nhân.
3. **So sánh đối đầu 2–3 kỳ thủ**: Đặt 2–3 người chơi cạnh nhau để nhận ra ngay ai đang dẫn trước ở từng chỉ số, ai đánh cùng đội hình tốt hơn, và biểu đồ leo rank chênh lệch ra sao.

### 1.1. Năm nguyên tắc thiết kế cốt lõi

| # | Nguyên tắc | Ứng dụng cụ thể trong `k-tft` |
|---|---|---|
| **1** | **Glanceable Information Density** *(Mật độ cao nhưng quét mắt tức thì)* | Mọi chỉ số quan trọng (Rank, Avg Place, Top 4%, LP ròng) đều dùng `font-variant-numeric: tabular-nums`, mã màu ngữ nghĩa rõ ràng (vàng Top 1, xanh Top 4, đỏ Bot 4, màu bậc Rank) để đọc trong < 2 giây. |
| **2** | **True Side-by-Side Comparison** *(So sánh ngang trực tiếp trên mọi màn hình)* | Trên Mobile `393px`, 3 kỳ thủ **phải luôn nằm cạnh nhau theo 3 cột** cho Overview, Chỉ số đối đầu và Đội hình cùng chơi — tuyệt đối không xếp dọc 3 thẻ khổng lồ hoặc ép bảng cuộn ngang. |
| **3** | **Viewport Budget Discipline** *(Kỷ luật không gian hiển thị)* | Thanh `topbar` dính (sticky) trên mobile tối đa **48–52px** (~6% chiều cao màn hình), thay vì ~160px như hiện tại. Bộ lọc phụ được gom vào thanh cuộn ngang gọn hoặc Bottom Sheet. |
| **4** | **Zero Horizontal Scroll Trap** *(Không bẫy cuộn ngang cho nội dung chính)* | Bảng dữ liệu nhiều cột (`#cmp-common`, `#comps-table`) chuyển sang dạng **Card-Matrix** trên mobile để người dùng luôn thấy tên đội hình đi kèm chỉ số của cả 3 người mà không bị trượt mất ngữ cảnh. |
| **5** | **Progressive Disclosure** *(Tiết lộ theo lớp)* | Hiển thị thông tin cốt lõi trước (Avatar, Tên, Rank, Điểm dẫn trước); thông tin thứ cấp (Danh hiệu, Lối chơi chi tiết, Lobby 8 người) mở rộng khi chạm/click. |

### 1.2. Hệ thống Breakpoints (Mobile-first)

Hiện tại `public/style.css` chỉ có duy nhất 1 media query `@media (max-width: 860px)`. Kiến trúc mới chuẩn hóa theo **3 mốc breakpoint**:

| Breakpoint | Phạm vi | Thiết bị tiêu biểu | Hành vi bố cục chính |
|---|---|---|---|
| **Mobile (Base)** | `≤ 639px` (chuẩn thiết kế `393×852`) | iPhone 16, Android phổ thông | Slim Topbar `48px`, padding `main` `12px`, 3-col Compact Strip, 2-Row Stat Matrix, Card-Matrix cho Comps, Segmented Tabs cho Top Comps & Mastery. |
| **Tablet** | `640px – 1023px` (chuẩn `768px`) | iPad Mini / Air, màn hình chia đôi | Topbar 1–2 dòng gọn, 3-col Player Cards dạng trung bình, Stat Matrix 4 cột thoải mái, Charts 1–2 cột linh hoạt. |
| **Desktop** | `≥ 1024px` (chuẩn `1280px+`, max-width `1280px`) | Laptop, màn hình 1080p/1440p | Full Topbar 1 dòng, 3-col Subgrid Player Cards (`#cmp-head.cmp-head-3`), bảng dữ liệu đầy đủ, Charts 2 cột + `.wide` full-width. |

---

## 2. Design System & Tokens

### 2.1. Bảng màu (Color Palette)

#### Surfaces, Borders & Text Hierarchy (Dark Mode chuẩn hiện tại)
```css
:root {
  color-scheme: dark;
  /* Surfaces */
  --bg: #121211;            /* Nền trang chính */
  --surface-1: #1a1a19;     /* Nền card, modal, dropdown */
  --surface-2: #232321;     /* Nền ô stat, input, tile, hover */
  --surface-3: #2b2b28;     /* Nền pill nổi / active tab (MỚI) */
  --border: #2e2e2b;        /* Viền mặc định */
  --border-strong: #3e3e3a; /* Viền hover / phân tách cột (MỚI) */

  /* Text Hierarchy */
  --text-primary: #f0efec;   /* Tiêu đề, tên kỳ thủ, số liệu chính */
  --text-secondary: #c3c2b7; /* Nhãn chỉ số, mô tả phụ */
  --text-muted: #8e8d86;     /* #Tag, timestamp, ghi chú */

  /* Semantic & Brand */
  --accent: #3987e5;
  --good: #0ca30c;
  --good-text: #4cc94c;
  --win-bg: rgba(56, 201, 150, 0.16);   /* Nền ô thắng chỉ số đối đầu */
  --win-text: #38c996;                  /* Chữ ô thắng chỉ số đối đầu */
  --critical: #d03b3b;
  --critical-text: #ef7070;
  --gold: #e9b949;
}
```

#### Màu đại diện 3 kỳ thủ (3-Player Side Colors — Nâng cấp độ tương phản trên nền `#1a1a19`)
Hiện tại `compare.js` dùng `SIDE = ['#3987e5', '#d95926', '#199e70']`. Khi hiển thị chữ nhỏ hoặc viền mỏng trên mobile dark-mode, `#d95926` và `#199e70` hơi trầm. Bộ token đề xuất tăng độ sáng nhẹ giúp đạt chuẩn tương phản WCAG AA (`≥ 4.5:1` trên `#1a1a19`):

| Slot | Token mới | Hex mới (cũ) | Translucent BG (`12%`) | Vai trò |
|---|---|---|---|---|
| **Player 1 (P1)** | `--side-1` | **`#4e9af1`** *(cũ `#3987e5`)* | `rgba(78, 154, 241, 0.12)` | Xanh dương — Cột 1 / Đường 1 |
| **Player 2 (P2)** | `--side-2` | **`#f1704e`** *(cũ `#d95926`)* | `rgba(241, 112, 78, 0.12)` | Cam san hô — Cột 2 / Đường 2 |
| **Player 3 (P3)** | `--side-3` | **`#38c996`** *(cũ `#199e70`)* | `rgba(56, 201, 150, 0.12)` | Xanh ngọc — Cột 3 / Đường 3 |

#### Màu bậc Rank TFT & Giá Tướng (Giữ nguyên hệ thống hiện có)
- **Rank Tiers**:
  - Challenger `#f5b041` · Grandmaster `#e74c3c` · Master `#c084fc` · Diamond `#38bdf8` · Emerald `#10b981` · Platinum `#2dd4bf` · Gold `#facc15` · Silver `#94a3b8` · Bronze `#d97706` · Iron `#78716c` · Unranked `#8e8d86`.
- **Unit Cost Borders**:
  - 1-cost `--cost-1: #8a8a85` · 2-cost `--cost-2: #1baf7a` · 3-cost `--cost-3: #3987e5` · 4-cost `--cost-4: #b85fd6` · 5/6-cost `--cost-5: #e9b949`.
- **Meta Tier Ramp**:
  - `S: #ff6b6b` · `A: #ff9f43` · `B: #f7d154` · `C: #7bd389` · `D: #6fa8dc`.

> [!WARNING]
> **Lỗi CSS Token cần vá trong `public/style.css` hiện tại**:
> 1. `.lobby-player` (dòng 984) dùng `background: var(--surface)` — biến `--surface` chưa được định nghĩa (cần đổi thành `var(--surface-1)`).
> 2. `.lobby-error` (dòng 1206) và `.fav-chip-del:hover` (dòng 1350) dùng `color: var(--accent-neg)` — biến `--accent-neg` chưa được định nghĩa (cần đổi thành `var(--critical-text)`).
> 3. `.mastery-champ-icon` (dòng 1668) gán cứng `border: 2px solid #5c5b57` dù `shared.js` đã render class `c1`..`c5` — cần bổ sung `.mastery-champ-icon.c2`..`.c5` theo `var(--cost-*)`.

### 2.2. Typography Scale

Font stack giữ nguyên system UI (không tốn băng thông tải font ngoài, render sắc nét trên iOS/Windows):
`system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`  
Monospace (version badge, mã số): `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.

| Token / Role | Desktop | Mobile (`393px`) | Weight | Line-Height | Ghi chú |
|---|---|---|---|---|---|
| `Display / Player Name` | `22px` | `18px` | `700` | `1.2` | `.player-id h1` |
| `Section Heading (h2)` | `16px` | `15px` | `700` | `1.3` | `.card-head h2` |
| `KPI Tile Value` | `19px` | `17px` | `800` | `1.15` | `tabular-nums` bắt buộc |
| `Compare Stat Value` | `15px` | `13.5px` | `700` | `1.25` | `tabular-nums`, không wrap xấu |
| `Body / Table Cell` | `14px` | `13px` | `400–600` | `1.45` | `tabular-nums` cho mọi cột số |
| `Label / Caption` | `12px` | `11.5px` | `500–600` | `1.3` | Màu `--text-secondary` / `--text-muted` |
| `Micro Badge / Pill` | `11px` | `10.5px` | `700` | `1.2` | Rank pill, streak, `3⭐×2`, `+12 LP` |

### 2.3. Spacing, Border-Radius & Elevation

- **Spacing Scale (4px base)**: `4px` (`--sp-1`), `8px` (`--sp-2`), `12px` (`--sp-3`), `16px` (`--sp-4`), `20px` (`--sp-5`), `24px` (`--sp-6`).
- **Border Radius**:
  - `--radius-sm: 6px` (unit icon, badge, small pill, button nhỏ)
  - `--radius-md: 8px` (stat cell, input, select, tile, sub-card)
  - `--radius-lg: 10px` (card chính `.card`, dropdown)
  - `--radius-xl: 12px` (modal, bottom sheet)
  - `--radius-pill: 999px` (tab pill, tag, avatar tròn)
- **Elevation & Backdrop**:
  - Sticky bar / sticky mini-header: `background: rgba(18, 18, 17, 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--border);`
  - Dropdown / Popover: `box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);`
  - Modal / Bottom Sheet: `backdrop: rgba(0, 0, 0, 0.72); backdrop-filter: blur(4px);`

---

## 3. Đánh giá các vấn đề UI hiện tại (UX Audit — đặc biệt trên Mobile `393px`)

Dựa trên kiểm tra trực tiếp mã nguồn `public/index.html`, `public/compare.html`, `public/style.css`, `public/app.js`, `public/compare.js` tại độ phân giải **iPhone 16 (`393×852`)**:

### 3.1. Bảng tổng hợp các điểm nghẽn nghiêm trọng

| # | Khu vực | Class / Selector hiện tại | Vấn đề thực tế trên Mobile `393px` | Mức độ |
|---|---|---|---|---|
| **1** | **Sticky Topbar (`compare.html` & `index.html`)** | `.topbar`, `.cmp-toolbar`, `.search` | `.topbar` có `position: sticky; flex-wrap: wrap`. Trên `compare.html`, brand + 2 select (`Mùa`, `Chế độ`) + 3 nút (`+ Thêm`, `Đổi thứ tự`, `Sao chép link`) rớt thành **3 dòng (~160px)**, chiếm gần **20% chiều cao màn hình `852px`** ngay cả khi cuộn đọc nội dung! | **Critical** |
| **2** | **Compare Head (`#cmp-head.cmp-head-3`)** | `.cmp-head.cmp-head-3`, `.cmp-player` | Ở `@media (max-width: 860px)`, lưới chuyển sang `1fr` xếp chồng **3 thẻ đầy đủ theo chiều dọc** (~330px × 3 ≈ **1000px**). Toàn bộ bảng "Chỉ số đối đầu" bị đẩy hoàn toàn xuống dưới màn hình đầu tiên (below the fold). | **Critical** |
| **3** | **Compare Stats (`.cmp-row.cmp-row-3`)** | `.cmp-row.cmp-row-3` | Dùng 4 cột `[minmax(90px, 120px) | 1fr | 1fr | 1fr]`. Trong khung `393px` − `32px` (`main`) − `32px` (`.card`) = `329px` khả dụng, trừ `90px` label và `18px` gap chỉ còn **~73px mỗi ô kỳ thủ**. Các giá trị như `Kim Cương IV 28 LP` hay `#12.345 · Top 1.2%` bị bẻ 3–4 dòng chật chội, mất thẳng hàng. | **Critical** |
| **4** | **Đội hình cùng chơi (`#cmp-common`)** | `.cmp-table` trong `.table-wrap` | Bảng HTML có tới **13 cột** (`Đội hình` + 4 cột × 3 người). Trên `393px`, bảng bị cắt ngang, buộc kéo ngang khó chịu và khi kéo tới người thứ 3 thì mất hẳn cột tên đội hình bên trái. | **High** |
| **5** | **Đội hình chơi nhiều & Tướng tủ (`#cmp-top`, `#cmp-mastery`)** | `.cmp-columns.cmp-columns-3` | Xếp dọc 3 cột thành danh sách dài **18 thẻ đội hình + 30 thẻ tướng/trang bị** (~3500px chiều dọc). Muốn so P1 với P3 phải cuộn lên xuống liên tục. | **High** |
| **6** | **Hồ sơ kỳ thủ (`index.html`) — Topbar & Controls** | `.topbar`, `#controls`, `#comps-table` | Topbar tìm kiếm rớt dòng cao (~140px); thanh `#controls` gồm 5 `<select>` + 2 nút chiếm thêm ~150px; bảng `#comps-table` 8 cột bị cuộn ngang; `.version-watermark` góc dưới phải dễ che nút trên màn hình nhỏ. | **Medium** |
| **7** | **Mastery & Match History & Meta Tier List** | `.mastery-champ-icon`, `.lobby-player`, `.meta-tier` | Icon tướng mastery mất viền màu theo giá tiền (cost border); `.lobby-player` thiếu biến `--surface`; trên mobile, Meta Tier List có cột chữ cái `36px` chiếm chỗ ngang khiến hàng tướng bị rớt nhiều dòng. | **Medium** |
| **8** | **Thiếu đồng bộ giữa `index.html` và `compare.html`** | `compare.html` | Trang `compare.html` thiếu nút đổi ngôn ngữ (`.lang-dropdown`), thiếu autocomplete cho `#add-player-input` trong modal thêm người thứ 3, và thiếu footer/version đồng nhất. | **Low** |

---

## 4. Giải pháp thiết kế chi tiết cho So sánh 3 người trên Mobile (`393px`)

Mục tiêu: Ngay khi mở `compare.html` trên iPhone 16 (`393×852`), người dùng nhìn thấy **cả 3 kỳ thủ song song** VÀ **những dòng đầu tiên của "Chỉ số đối đầu"** ngay trong màn hình đầu tiên (above the fold), không có bất kỳ thanh cuộn ngang nào.

### 4.1. Slim Sticky Topbar + Collapsible Filter Bar (~48px)

- **Sticky Header (1 dòng cố định, `height: 48px`)**:
  - Trái: Nút quay lại `←` + logo gọn `k-tft` (ẩn subtitle `so sánh kỳ thủ` trên mobile, ẩn version badge khỏi topbar vì đã có ở footer).
  - Phải: 3 nút icon gọn `36×36px` (đủ vùng chạm tối thiểu):
    - `⚙` / `Bộ lọc` (mở/đóng thanh lọc `Mùa`, `Chế độ` hoặc Bottom Sheet — hiển thị badge mùa ngắn như `S19` ngay trên pill).
    - `⇄` (Đổi thứ tự xoay vòng P1→P2→P3).
    - `🔗` (Sao chép link — đổi thành `✓` trong 1.5s khi copy xong).
    - `+` (Thêm người thứ 3 — chỉ hiện khi đang so 2 người).
- **Non-sticky Compact Filter Strip** *(hoặc Collapsible Drawer)*: Nằm ngay dưới Topbar (cuộn theo trang, không bám sticky), hiển thị 2 pill chọn nhanh `Mùa: Mùa 19 ▾` · `Xếp hạng ▾` trên 1 dòng `36px`.

```text
+---------------------------------------------+  <- 393px viewport
| <- k-tft      [S19 v] [⇄] [🔗] [VI]         |  <- Sticky Topbar (48px, 6% vh)
+---------------------------------------------+
| [ Mùa 19 (mùa này) v ]  [ Xếp hạng v ]      |  <- Non-sticky Filter Row (40px)
+---------------------------------------------+
```

### 4.2. 3-Column Compact Player Overview Strip + Sticky Mini Player Header

Thay vì 3 thẻ lớn xếp dọc (~1000px), phần `#cmp-head.cmp-head-3` trên mobile (`≤ 639px`) dùng lưới **3 cột bằng nhau** (`grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;`), tổng chiều cao chỉ **~155px**:

- Mỗi ô kỳ thủ (~117px rộng) có viền trên `3px solid var(--side-N)` và chứa:
  1. **Avatar `36×36px`** (viền màu `--side-N`) + nút `✕` nhỏ ở góc phải trên để gỡ người chơi.
  2. **Tên ngắn** (`12.5px`, `font-weight: 700`, `text-overflow: ellipsis`, 1 dòng) + `#tag` ẩn hoặc hiển thị siêu nhỏ `10px` màu `--text-muted`.
  3. **Rank Badge gọn** (ví dụ `KC IV · 28LP` / `CT 140LP` với chấm màu bậc rank).
  4. **Điểm dẫn trước (Lead Score)** nổi bật: `6/12` (màu `--side-N`, nền `--side-N-bg`).
  5. **Nút chạm mở rộng chi tiết (`Chi tiết ▾`)**: Chạm vào thẻ (hoặc thanh toggle chung `"Xem lối chơi & danh hiệu ▾"`) để xổ ra drawer hiển thị Playstyle pill, Streak, Form 10 trận và Danh hiệu (Titles) của kỳ thủ đó mà không làm phình màn hình mặc định.

#### Sticky Mini Player Header (khi cuộn qua `#cmp-head`)
Khi `IntersectionObserver` phát hiện `#cmp-head` vừa cuộn khỏi màn hình, một **thanh cột 3 người siêu gọn (`36px`)** tự động bám ngay dưới Topbar (`top: 48px; z-index: 9`), giúp người dùng cuộn sâu xuống 15 dòng chỉ số hay 10 đội hình vẫn **luôn biết cột nào là P1, P2, P3**:

```text
=== TRẠNG THÁI MẶC ĐỊNH (ĐẦU TRANG — 393px) ===
+---------------------------------------------+
| <- k-tft          [⇄] [🔗] [VI]             |  48px sticky
+---------------------------------------------+
| [Mùa 19 v]  [Xếp hạng v]                    |  40px scroll
+---------------------------------------------+
|  ===========   ===========   ===========    |  <- border-top 3px (Blue/Orange/Green)
| |  (o)   x  | |  (o)   x  | |  (o)   x  |   |
| | Akite Bá..| |  Tejaz    | | Subin2020 |   |  ~155px total height!
| | • KC IV   | | • LB II   | | • BK I    |   |
| |  28 LP    | |  65 LP    | |  42 LP    |   |
| | [ 6/12 ]  | | [ 4/12 ]  | | [ 2/12 ]  |   |
|  -----------   -----------   -----------    |
|  [  ▾ Xem lối chơi, chuỗi & danh hiệu  ]    |  30px expandable trigger
+---------------------------------------------+

=== KHI CUỘN XUỐNG PHẦN CHỈ SỐ (STICKY MINI HEADER) ===
+---------------------------------------------+
| <- k-tft          [⇄] [🔗] [VI]             |  48px sticky
+---------------------------------------------+
| ● Akite Bá.. | ● Tejaz      | ● Subin2020   |  34px sticky mini-header
+---------------------------------------------+
```

### 4.3. 2-Row Stat Matrix ("Chỉ số đối đầu") — ZERO Cramping

Thay vì ép 4 cột `[Label | P1 | P2 | P3]` vào 1 hàng `329px`, trên mobile (`≤ 639px`) mỗi chỉ số trong `#cmp-stats` dùng **bố cục 2 tầng (2-Row Matrix)**:
- **Tầng 1 (Header dòng)**: Tên chỉ số chiếm toàn chiều ngang (`11.5px`, `font-weight: 600`, `--text-secondary`, căn trái) + ký hiệu hướng tốt hơn tùy chọn (ví dụ `↑ cao tốt hơn` / `↓ thấp tốt hơn` dạng mờ rất nhẹ hoặc ẩn khi rõ nghĩa).
- **Tầng 2 (3 ô giá trị ngang bằng nhau)**: `grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;`. Mỗi ô rộng **~110px** (tăng **+50% chiều rộng** so với `73px` hiện tại!).
  - Ô thắng cuộc (`.better`): nền `--win-bg` (`rgba(56, 201, 150, 0.16)`), viền `1px solid rgba(56, 201, 150, 0.4)`, chữ `--win-text` (`#38c996`) đậm, thêm dấu chấm/icon `★` nhỏ hoặc viền dưới màu `--side-N` để vừa biết ai thắng vừa giữ liên kết màu người chơi.
  - Ô thua (`.worse`): nền `--surface-2`, chữ `--text-secondary` (không quá mờ như `--text-muted` hiện tại để vẫn dễ đọc số).
  - Ô hòa: nền `--surface-2`, chữ `--text-primary`.
  - Hỗ trợ hiển thị 2 dòng gọn cho chỉ số dài (ví dụ Rank Server: `#12.345` dòng trên + `Top 1.2%` dòng dưới `10.5px`).

```text
+---------------------------------------------+
| Chỉ số đối đầu                              |
| Ô xanh là bên tốt hơn ở chỉ số đó.          |
|                                             |
| Bậc xếp hạng                                |  <- Row 1: Full-width label
| +-----------+ +-----------+ +-----------+   |  <- Row 2: 3 equal cols (~110px each)
| |* KC IV    | |  LB II    | |  BK I     |   |
| |  28 LP    | |  65 LP    | |  42 LP    |   |
| +-----------+ +-----------+ +-----------+   |
|   (GREEN WIN)                               |
|                                             |
| Hạng trung bình                             |
| +-----------+ +-----------+ +-----------+   |
| |   4.12    | | * 3.88    | |   4.45    |   |
| +-----------+ +-----------+ +-----------+   |
|                 (GREEN WIN)                 |
|                                             |
| Tỉ lệ Top 4                                 |
| +-----------+ +-----------+ +-----------+   |
| |   54.2%   | | * 61.5%   | |   48.0%   |   |
| +-----------+ +-----------+ +-----------+   |
|                                             |
| Hạng máy chủ                                |
| +-----------+ +-----------+ +-----------+   |
| |* #12.345  | |  #45.210  | |  #89.102  |   |
| |  Top 1.2% | |  Top 4.5% | |  Top 8.9% |   |
| +-----------+ +-----------+ +-----------+   |
+---------------------------------------------+
```

> **Hiệu quả trên `393×852`**: Topbar (`48px`) + Filter (`40px`) + 3-Col Strip (`155px`) + Expand trigger (`30px`) + Padding (`32px`) = **`~305px`**. Toàn bộ `~547px` còn lại của màn hình đầu tiên hiển thị ngay **5–6 dòng đầu của "Chỉ số đối đầu"** mà chưa cần cuộn!

### 4.4. Card-Matrix cho "Đội hình cùng chơi" (`#cmp-common`) — ZERO Horizontal Scroll

Trên Desktop (`≥ 1024px`), giữ bảng `.cmp-table` truyền thống. Trên Mobile (`≤ 639px`), render (hoặc chuyển đổi CSS/markup) mỗi đội hình chung thành một **Comp Comparison Card**:
- **Phần đầu thẻ**: Tên đội hình (`13.5px bold`) + badge số người cùng chơi (`3/3` hoặc `2/3`) + hàng icon tướng chủ lực (`26×26px`).
- **Phần thân thẻ**: Lưới 3 cột `[P1 | P2 | P3]` (`grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;`), mỗi cột có thanh màu `--side-N` phía trên và 4 thông số xếp gọn:
  - Dòng 1: `12 trận` (mờ)
  - Dòng 2: **Avg `3.67`** (tô xanh `--win-text` nếu tốt nhất)
  - Dòng 3: `Top4 67%` (tô xanh nếu tốt nhất)
  - Dòng 4: `+145 LP` (xanh/đỏ theo dấu)
  - Nếu 1 trong 3 người chưa chơi đội này: hiển thị trạng thái rỗng tinh gọn `Chưa chơi` (`--text-muted`, opacity `0.5`).

```text
+---------------------------------------------+
| Đội hình cùng chơi (Nhóm theo: Đội MetaTFT) |
|                                             |
| +-----------------------------------------+ |
| | Pháp Sư Ahri                      [3/3] | |
| | [u1][u2][u3][u4][u5][u6]                | |
| | --------------------------------------- | |
| |  ==P1 (Blue)== ==P2 (Org)== ==P3 (Grn)==| |
| | | 14 trận    || 9 trận    || 5 trận    || |
| | | TB  3.71*  || TB  4.11  || TB  4.60  || |
| | | T4  64.3%* || T4  55.6% || T4  40.0% || |
| | | +112 LP    || +28 LP    || -35 LP    || |
| |  ------------  -----------  ----------- | |
| +-----------------------------------------+ |
|                                             |
| +-----------------------------------------+ |
| | Đấu Sĩ Bắn Tỉa                    [2/3] | |
| | [u1][u2][u3][u4][u5]                    | |
| | --------------------------------------- | |
| |  ==P1 (Blue)== ==P2 (Org)== ==P3 (Grn)==| |
| | | 8 trận     || —         || 11 trận   || |
| | | TB  4.25   || Chưa chơi || TB  3.82* || |
| | | T4  50.0%  ||           || T4  63.6%*|| |
| | | +14 LP     ||           || +96 LP    || |
| |  ------------  -----------  ----------- | |
| +-----------------------------------------+ |
+---------------------------------------------+
```

### 4.5. Segmented Player Tabs cho "Đội hình chơi nhiều nhất" & "Tướng gánh & Trang bị"

Trên Desktop, `#cmp-top` và `#cmp-mastery` hiển thị 3 cột song song (`.cmp-columns-3`). Trên Mobile (`≤ 639px`), thay vì xếp dọc 3 danh sách dài dằng dặc, thêm một **Segmented Tab Switcher** ngay dưới tiêu đề section:

- Các tab: `[ ● Akite ]  [ ● Tejaz ]  [ ● Subin ]` (hoặc có thêm pill `[Tất cả]` nếu người dùng muốn mở rộng).
- Tab đang chọn có nền `--side-N-bg`, viền `1px solid var(--side-N)` và chữ trắng đậm.
- Khi chuyển tab, nội dung danh sách cập nhật tức thì (không reload), giữ độ dài trang ngắn hơn **~65%** so với hiện tại.
- Riêng phần **Tướng gánh & Trang bị**, trong mỗi tab kỳ thủ có thêm 2 sub-pill `[Tướng tủ (5)] | [Trang bị (5)]` để người dùng không phải cuộn quá dài trên mobile.

```text
+---------------------------------------------+
| Đội hình chơi nhiều nhất                    |
| +------------+ +------------+ +-----------+ |
| |● Akite (1) | |● Tejaz     | |● Subin    | |  <- Segmented Tabs (Active: P1)
| +------------+ +------------+ +-----------+ |
|                                             |
| +-----------------------------------------+ |
| | Pháp Sư Ahri               14 trận      | |
| | [u1][u2][u3][u4][u5][u6]                | |
| | TB 3.71 · Top4 64.3% · +112 LP          | |
| +-----------------------------------------+ |
| +-----------------------------------------+ |
| | Hộ Vệ Xạ Thủ               10 trận      | |
| | [u1][u2][u3][u4][u5]                    | |
| | TB 4.20 · Top4 50.0% · +24 LP           | |
| +-----------------------------------------+ |
+---------------------------------------------+
```

### 4.6. Tối ưu Biểu đồ (Charts) trên Mobile (`393px`)

Ba biểu đồ trên `compare.html` (`#season-rank-chart`, `#lp-chart`, `#place-chart`):
1. **Legend Pills gọn**: Ẩn `#tag` trên mobile, chỉ hiện `[● Akite] [● Tejaz] [● Subin]` dạng pill bấm được để **ẩn/hiện (toggle)** từng đường trên chart khi 3 đường chồng lên nhau.
2. **Chiều cao Canvas hợp lý**:
   - `.chart-box.tall`: giảm từ `360px` xuống **`240px`** trên mobile (`≤ 639px`).
   - `.chart-box`: giảm từ `280px` xuống **`210px`** trên mobile.
3. **Trục X & Y thông minh**:
   - Trên `#season-rank-chart`: bật `ticks: { autoSkip: true, maxTicksLimit: 6, maxRotation: 0 }` trên mobile (thay vì `autoSkip: false, maxRotation: 45` gây chen chúc khi có > 10 mùa).
   - Nhãn trục Y rút gọn: `KC IV`, `LB II`, `CT` thay vì chữ dài để tăng diện tích vùng vẽ biểu đồ.
4. **Touch-friendly Tooltip**: Tăng `hitRadius: 14`, `interaction: { mode: 'index', intersect: false }` để chạm vào bất kỳ điểm nào trên màn hình cảm ứng đều hiện bảng so sánh giá trị của cả 3 người cùng lúc.

---

## 5. Cải tiến giao diện toàn app (`index.html` + `compare.html`)

### 5.1. Kiến trúc Thông tin & Sơ đồ Điều hướng (IA & Navigation Map)

```mermaid
flowchart TD
    Topbar["Topbar (Search / Region / Refresh / Lang)"]
    FavBar["Favorites Bar (Pinned Players)"]
    Tabs["View Tabs"]

    Topbar --> FavBar
    FavBar --> Tabs

    Tabs --> ProfileTab["Tab: Hồ sơ kỳ thủ (index.html)"]
    Tabs --> MetaTab["Tab: Meta Tier List (?tab=meta)"]

    ProfileTab --> PlayerCard["Player Card (Rank, Streak, Titles, KPI Tiles)"]
    PlayerCard --> CompareModal["Modal: So sánh 2–3 kỳ thủ"]
    PlayerCard --> ShareModal["Modal: Thẻ chia sẻ PNG 1200×630"]

    ProfileTab --> PlacementCard["Phân bố thứ hạng & Lối chơi"]
    ProfileTab --> Controls["Bộ lọc (Mùa, Nhóm, Chế độ, Patch, Min trận)"]
    Controls --> CompsTable["Đội hình đã chơi (Click để lọc chéo)"]
    CompsTable --> ChartsGrid["Biểu đồ (LP, Cộng dồn, LP ròng, Thứ hạng, Tóm tắt)"]
    ProfileTab --> SeasonHistory["Lịch sử rank qua các mùa (Click để chuyển mùa)"]
    ProfileTab --> Mastery["Tướng gánh & Trang bị trấn phái"]
    ProfileTab --> Matches["Lịch sử trận (Expand Lobby 8 người)"]

    CompareModal --> ComparePage["Trang So sánh 2–3 kỳ thủ (compare.html)"]
    ComparePage --> Add3rdModal["Modal: Thêm kỳ thủ thứ 3 (+ Autocomplete)"]
    ComparePage --> CmpHead["Header 2–3 kỳ thủ + Sticky Mini Header"]
    ComparePage --> CmpStats["Chỉ số đối đầu (2-Row Matrix trên Mobile)"]
    ComparePage --> CmpCharts["3 Biểu đồ đối đầu (Season, LP, Placement)"]
    ComparePage --> CmpCommon["Đội hình cùng chơi (Card-Matrix trên Mobile)"]
    ComparePage --> CmpTopMastery["Đội hình chơi nhiều & Tướng tủ (Tabs trên Mobile)"]
```

### 5.2. Trang Hồ sơ kỳ thủ (`index.html`) — Desktop & Mobile Wireframes

#### Các cải tiến trọng tâm cho `index.html`:
1. **Topbar Mobile gọn (`≤ 639px`)**: Dòng 1 gồm `k-tft` + `Lang` + nút `↻` (Cập nhật); Dòng 2 là thanh tìm kiếm hợp nhất `[VN v | Tên#Tag... | 🔍]` (tổng chiều cao ~92px, giảm từ ~150px, và chỉ giữ dòng 1 sticky hoặc ẩn dòng 2 khi cuộn xuống).
2. **Favorites Bar**: Cuộn ngang 1 dòng (`flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none`) trên mobile thay vì `flex-wrap: wrap` làm nở chiều cao đầu trang khi ghim nhiều bạn bè.
3. **Controls Bar (`#controls`)**: Trên mobile, hiển thị 2 lọc chính (`Mùa`, `Chế độ`) + nút `Bộ lọc khác (3) ▾` để mở rộng `Nhóm theo`, `Patch`, `Ẩn đội dưới` — tránh 5 ô select rớt thành 3 hàng.
4. **Đội hình đã chơi (`#comps-table`)**: Trên mobile, chuyển từng hàng thành **Comp Card** gọn (Tên + Crown badge + Units + 4 chỉ số dạng grid `Trận | Top 4 | Hạng TB | LP ròng` + hàng ô thứ hạng gần đây), vẫn giữ tương tác bấm để lọc chéo biểu đồ.
5. **Mastery Icons**: Áp dụng viền màu theo giá tướng (`.mastery-champ-icon.c1..c5`) và hiển thị 2 cột gọn cho trang bị trên mobile.
6. **Lịch sử trận (`#matches`) & Lobby 8 người**: Sửa lỗi nền `--surface` → `--surface-1`; thêm nút cuộn nhanh lên đầu hoặc thu gọn lobby; trên mobile ẩn các thông số phụ ít dùng (`vàng còn lại`) nếu quá chật, ưu tiên `Hạng + Tên + Level/Round + Bàn cờ`.
7. **Version Watermark**: Trên mobile (`≤ 639px`), ẩn `.version-watermark` nổi góc dưới phải (tránh đè nút bấm), giữ thông tin phiên bản ở `.foot-meta`.

```text
=== DESKTOP (1280px) — index.html ===
+----------------------------------------------------------------------------------+
| k-tft v1.x  [VN v][ Tên#Tag hoặc link MetaTFT          ][Xem][Cập nhật]  [VI v]  |
+----------------------------------------------------------------------------------+
| ĐÃ GHIM: [Akite · KC IV x] [Tejaz · LB II x] [Subin · BK I x]                    |
| [ Hồ sơ kỳ thủ ]  [ Meta Tier List ]                                             |
+----------------------------------------------------------------------------------+
| +------------------------------------------------------------------------------+ |
| | ★ Akite Bánh Mì #akite                       [⚔ So sánh] [📤 Chia sẻ thẻ]    | |
| | ● Kim Cương IV 28 LP  [🔥 Top4 ×3] [📈 3.8]   +------+ +------+ +------+     | |
| | Mùa 19 · 68 trận · (#12.345 · Top 1.2%)       |  68  | | 4.12 | | 54.4%|     | |
| | [👑 Ông trùm Ahri] [⚡ Cày cuốc]               | Trận | | TB   | | Top4 |     | |
| |                                               +------+ +------+ +------+     | |
| |                                               +------+ +------+ +------+     | |
| |                                               | 14.7%| | +186 | |  12  |     | |
| |                                               | Top1 | | LP   | | Đội  |     | |
| |                                               +------+ +------+ +------+     | |
| +------------------------------------------------------------------------------+ |
| [Mùa 19 v] [Nhóm: MetaTFT v] [Xếp hạng v] [Patch: Tất cả v] [≥1 trận v] [🔗]    |
| +------------------------------------------------------------------------------+ |
| | Đội hình đã chơi (Table 8 cột đầy đủ — click để highlight chart)             | |
| +------------------------------------------------------------------------------+ |
| +------------------------------------------------------------------------------+ |
| | Biểu đồ Leo rank theo thời gian (Full-width .wide)                           | |
| +------------------------------------------------------------------------------+ |
| +-------------------------------------+  +-------------------------------------+ |
| | LP cộng dồn theo đội hình           |  | LP ròng theo đội hình               | |
| +-------------------------------------+  +-------------------------------------+ |
| +-------------------------------------+  +-------------------------------------+ |
| | Phân bố thứ hạng                    |  | Tóm tắt (KPI Tiles)                 | |
| +-------------------------------------+  +-------------------------------------+ |
| +------------------------------------------------------------------------------+ |
| | Lịch sử rank qua các mùa (Summary pills + Line Chart clickable)              | |
| +------------------------------------------------------------------------------+ |
| +-------------------------------------+  +-------------------------------------+ |
| | Tướng chơi nhiều nhất (cost border) |  | Trang bị yêu thích                  | |
| +-------------------------------------+  +-------------------------------------+ |
| +------------------------------------------------------------------------------+ |
| | Lịch sử trận (Click mở rộng Lobby 8 người: Top 4 --- Bot 4)                  | |
| +------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------+

=== MOBILE (393px) — index.html ===
+---------------------------------------------+
| k-tft                            [↻] [VI v] |  <- Slim Row 1 (44px, sticky)
| [VN v][ Akite Bánh Mì#akite           ][🔍] |  <- Row 2 (44px, scrolls away)
+---------------------------------------------+
| [Akite KC4] [Tejaz LB2] [Subin BK1] ->      |  <- 1-line horizontal scroll chips
| [ Hồ sơ kỳ thủ ]  [ Meta Tier List ]        |
+---------------------------------------------+
| ★ Akite Bánh Mì #akite                      |
| ● Kim Cương IV 28 LP   [🔥 T4 ×3] [📈 3.8]  |
| Mùa 19 · 68 trận · #12.345 (Top 1.2%)       |
| [⚔ So sánh]  [📤 Chia sẻ thẻ]               |
| +-----------+ +-----------+ +-----------+   |  <- 3×2 KPI Tile Grid (zero orphan)
| |    68     | |   4.12    | |   54.4%   |   |
| |   Trận    | |  Hạng TB  | |   Top 4   |   |
| +-----------+ +-----------+ +-----------+   |
| +-----------+ +-----------+ +-----------+   |
| |   14.7%   | |   +186    | |    12     |   |
| |   Top 1   | |  LP ròng  | |  Số đội   |   |
| +-----------+ +-----------+ +-----------+   |
+---------------------------------------------+
| [Mùa 19 v] [Xếp hạng v] [⚙ Lọc thêm (3) v]  |  <- Collapsible extra filters
+---------------------------------------------+
| Đội hình đã chơi (Card list trên mobile)    |
| +-----------------------------------------+ |
| | ● Pháp Sư Ahri 👑 Tủ                    | |
| | [u1][u2][u3][u4][u5][u6]                | |
| | 14 trận | TB 3.71 | T4 64% | +112 LP    | |
| | [1][2][4][1][3][6][2][4]                | |
| +-----------------------------------------+ |
+---------------------------------------------+
```

### 5.3. Tab Meta Tier List (`?tab=meta`) — Mobile & Desktop

#### Cải tiến đề xuất:
- Trên Mobile (`≤ 639px`), thay vì cột chữ cái `S/A/B/C/D` dọc chiếm `36px` toàn bộ chiều cao bên trái, chuyển thành **Tier Banner Header nằm ngang** (`height: 32px`, nền `--tier-color`, chữ đen đậm `TIER S · 4 đội hình`) ở phía trên nhóm đội hình. Toàn bộ chiều ngang `369px` được giải phóng cho danh sách tướng + trang bị chuẩn (BIS items).
- Khối chỉ số 4 ô (`Hạng TB | Top 4 | Top 1 | Tỉ lệ chọn`) dùng nền `--surface-2` bo góc `6px` tách biệt rõ với hàng tướng.
- Dòng so sánh cá nhân (`.meta-you`) biến thành pill nổi bật có mũi tên `↗ Xem trận của bạn` để người dùng nhận ra ngay có thể bấm vào đội hình đó để lọc lịch sử cá nhân.

```text
=== MOBILE (393px) — Meta Tier List ===
+---------------------------------------------+
| Meta Tier List · Mùa 19                     |
| Patch 19.2 · 184.200 trận · 04/12 16:30     |
| [Rank: Bạch Kim+ v]  [Dữ liệu: 3 ngày v]    |
+---------------------------------------------+
| [ S ]  TIER S · 4 đội hình                  |  <- Horizontal Tier Header (32px)
+---------------------------------------------+
| Pháp Sư Ahri                 [Fast 8]       |
|  ★★★                                        |
| [u1] [u2] [u3] [u4] [u5] [u6] [u7]          |  <- Full-width unit row!
| [i][i][i] [i][i]                            |
| +--------+ +--------+ +--------+ +--------+ |
| | TB 3.89| | T4 61% | | T1 17% | | Pick 8%| |
| +--------+ +--------+ +--------+ +--------+ |
| Bạn: 14 trận · TB 3.71 (+0.18 tốt hơn) ↗   |
+---------------------------------------------+
```

### 5.4. Trang So sánh 2–3 kỳ thủ (`compare.html`) — Desktop Overview

Trên Desktop (`≥ 1024px`), bố cục 3 cột hiện tại đã khá rõ ràng, bổ sung các nâng cấp đồng nhất:
1. Thêm `.lang-dropdown` vào `.topbar` của `compare.html` (đồng nhất với `index.html`).
2. Áp dụng bảng màu `--side-1/2/3` mới (`#4e9af1`, `#f1704e`, `#38c996`) cho viền thẻ, chấm legend, thanh điểm dẫn trước và đường biểu đồ.
3. Thanh **Sticky Mini Player Header** cũng kích hoạt trên Desktop khi cuộn qua `#cmp-head` xuống bảng 15 chỉ số hoặc 12 đội hình cùng chơi.
4. Trong `.cmp-row.cmp-row-3`, thêm thanh nền mảnh hoặc chấm màu góc ô để tăng khả năng đối chiếu dọc theo từng kỳ thủ.

```text
=== DESKTOP (1280px) — compare.html (3 Players) ===
+----------------------------------------------------------------------------------+
| <- k-tft  [Mùa 19 v] [Xếp hạng v]     [⇄ Đổi thứ tự] [🔗 Sao chép link]  [VI v]  |
+----------------------------------------------------------------------------------+
| +-----------------------+  +-----------------------+  +-----------------------+  |
| |==== Blue (#4e9af1) ===|  |=== Orange (#f1704e) ==|  |=== Green (#38c996) ===|  |
| |(o) Akite Bánh Mì    x |  |(o) Tejaz            x |  |(o) Subin2020        x |  |
| | ● Kim Cương IV 28 LP  |  | ● Lục Bảo II 65 LP    |  | ● Bạch Kim I 42 LP    |  |
| | [🛡 Ổn định] Dẫn 6/12 |  | [🎲 Cờ bạc]  Dẫn 4/12 |  | [⚖ Cân bằng] Dẫn 2/12 |  |
| | [👑 Ahri] [⚡ Cày]    |  | [🔥 Chuỗi Top4]       |  | [🎯 Linh hoạt]        |  |
| +-----------------------+  +-----------------------+  +-----------------------+  |
| +------------------------------------------------------------------------------+ |
| | Chỉ số đối đầu (4 cols: Label | ● Akite | ● Tejaz | ● Subin2020)             | |
| +------------------------------------------------------------------------------+ |
| +------------------------------------------------------------------------------+ |
| | 3 Biểu đồ đối đầu: Lịch sử mùa · Leo rank LP · Phân bố thứ hạng              | |
| +------------------------------------------------------------------------------+ |
| +------------------------------------------------------------------------------+ |
| | Đội hình cùng chơi (Table 13 cột rõ ràng trên 1280px)                        | |
| +------------------------------------------------------------------------------+ |
| +-----------------------+  +-----------------------+  +-----------------------+  |
| | Top Comps P1          |  | Top Comps P2          |  | Top Comps P3          |  |
| +-----------------------+  +-----------------------+  +-----------------------+  |
| +-----------------------+  +-----------------------+  +-----------------------+  |
| | Mastery P1            |  | Mastery P2            |  | Mastery P3            |  |
| +-----------------------+  +-----------------------+  +-----------------------+  |
+----------------------------------------------------------------------------------+
```

### 5.5. Modals (Compare Modal, Add 3rd Player Modal, Share Card Modal)

1. **Compare Modal (`#compare-modal` trên `index.html`)**:
   - Hiển thị sẵn thẻ preview nhỏ của **Kỳ thủ 1 (đang xem)** ở đầu modal để người dùng thấy rõ `P1 vs P2 [vs P3]`.
   - Gợi ý nhanh 1-chạm từ danh sách **Đã ghim (Favorites)** ngay dưới ô nhập (dạng chip bấm để điền nhanh).
   - Trên mobile (`≤ 639px`), modal mở dạng **Bottom Sheet** (`margin-top: auto; width: 100%; border-radius: 16px 16px 0 0; max-height: 88dvh`) để dễ thao tác bằng ngón cái.
2. **Add 3rd Player Modal (`#add-player-modal` trên `compare.html`)**:
   - **Bổ sung Autocomplete Dropdown** (`#add-player-dropdown`) dùng chung logic tìm kiếm `/api/search` + Recent Searches + Favorites giống `#compare-modal` (hiện tại `compare.html` phải gõ tay hoàn toàn).
3. **Share Card Modal (`#share-modal`)**:
   - Giữ canvas `1200×630` sắc nét; trên mobile xếp 2 nút chính (`Tải ảnh PNG`, `Sao chép ảnh`) thành lưới 2 cột full-width dễ bấm.

```text
=== MOBILE BOTTOM SHEET — Add 3rd Player Modal ===
+---------------------------------------------+
|             ──── (drag handle)              |
| Thêm kỳ thủ thứ 3                       [x] |
|                                             |
| Đang so sánh: [● Akite] vs [● Tejaz]        |
|                                             |
| Chọn nhanh từ Đã ghim:                      |
| [+ Subin2020#4974]  [+ Faker#KR1]           |
|                                             |
| [VN v] [ Nhập Tên#Tag hoặc link MetaTFT... ]|
| +-----------------------------------------+ |
| | (o) Subin2020 #4974 · BK I         VN   | |  <- Autocomplete dropdown
| | (o) SubinTFT  #2020 · KC III       VN   | |
| +-----------------------------------------+ |
|                                             |
| [            Thêm vào so sánh             ] |
+---------------------------------------------+
```

---

## 6. Lộ trình triển khai đề xuất (Implementation Roadmap)

Chia làm 4 giai đoạn độc lập, mỗi giai đoạn đều kiểm thử trên cả `npm start` và static hosting (`python -m http.server 3001 --directory public`) và tuân thủ quy tắc bump version 7 file trước khi deploy.

### Phase 1 — Mobile 3-Player Compare Overhaul *(Ưu tiên cao nhất)*
- **Phạm vi**: `public/compare.html`, `public/compare.js`, `public/style.css`, `public/i18n.js`.
- **Hạng mục**:
  1. Cập nhật token màu 3 kỳ thủ (`#4e9af1`, `#f1704e`, `#38c996`) + `--win-bg`/`--win-text`.
  2. Slim Sticky Topbar (`48px`) + Non-sticky Filter Row trên mobile cho `compare.html`.
  3. 3-Column Compact Player Overview Strip + Expandable Playstyle/Titles drawer + Sticky Mini Player Header (`IntersectionObserver`).
  4. 2-Row Stat Matrix cho `.cmp-row.cmp-row-3` trên mobile (`≤ 639px`).
  5. Card-Matrix cho `#cmp-common` (không cuộn ngang trên mobile).
  6. Segmented Player Tabs cho `#cmp-top` & `#cmp-mastery` trên mobile.
  7. Tinh chỉnh chiều cao, legend pill toggle và trục X/Y cho 3 biểu đồ trên mobile.
- **Tiêu chí nghiệm thu (Acceptance Criteria)**: Mở fixture 3 người (`Akite Bánh Mì#akite`, `Tejaz#9101`, `Subin2020#4974`) ở viewport `393×852`: thấy cả 3 người + ít nhất 4 dòng chỉ số ngay màn hình đầu tiên, `scrollWidth <= clientWidth` (0px tràn ngang), 0 lỗi console.

### Phase 2 — Topbar, Navigation & Modal Parity
- **Phạm vi**: `public/index.html`, `public/compare.html`, `public/app.js`, `public/compare.js`, `public/style.css`.
- **Hạng mục**:
  1. Thu gọn Topbar mobile trên `index.html`, chuyển Favorites Bar sang 1 dòng cuộn ngang mượt.
  2. Gom bộ lọc phụ của `#controls` trên mobile vào drawer thu gọn.
  3. Bổ sung `.lang-dropdown` và Autocomplete (`#add-player-dropdown`) + Favorites quick-pick cho `compare.html`.
  4. Chuyển Modals sang dạng Bottom Sheet trên mobile (`≤ 639px`).
  5. Vá 3 lỗi CSS token (`--surface`, `--accent-neg`, `.mastery-champ-icon.c1..c5`).

### Phase 3 — Profile & Meta Tier List Visual Polish
- **Phạm vi**: `public/app.js`, `public/style.css`, `public/shared.js`.
- **Hạng mục**:
  1. Chuyển `#comps-table` sang dạng Comp Card trên mobile (`≤ 639px`), giữ tương tác lọc chéo.
  2. Chuyển `.meta-tier` sang Horizontal Tier Header trên mobile để tối ưu không gian hàng tướng & trang bị BIS.
  3. Hoàn thiện KPI Tiles 3×2 đều nhau trên mobile, ẩn `.version-watermark` nổi trên màn hình nhỏ.
  4. Tinh chỉnh Match History & Lobby 8 người trên mobile cho dễ quét mắt.

### Phase 4 — Compare Share Card & Theme Enhancements
- **Phạm vi**: `public/compare.js`, `public/compare.html`, `public/style.css`.
- **Hạng mục**:
  1. Tính năng **Xuất ảnh thẻ so sánh 2–3 kỳ thủ (PNG 1200×630)** ngay từ `compare.html` (tái sử dụng pattern `#share-canvas` từ `index.html`).
  2. Tuỳ chọn chế độ hiển thị mật độ cao / gọn và tối ưu hiệu ứng chuyển động tôn trọng `prefers-reduced-motion`.
