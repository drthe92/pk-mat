# STATE — PK Mắt Cầu Vồng EMR

Cập nhật: 2026-12-06 06:35 UTC (rename-001)

## Đã xong

- Vite + TypeScript + React + Tailwind (bundle lúc build, không CDN), `base: './'`.
- App shell HashRouter: `/`, `/book`, `/clinic/*`, `/lookup?t=` — placeholder
  tiếng Việt, header "PHÒNG KHÁM MẮT CẦU VỒNG"; riêng `/book` đã nối dữ liệu
  ở book-001.
- `src/types`: schema Firestore theo §3 + sửa đổi Phần B (patients, appointments,
  encounters, refractions, prescriptions, medicines, share_tokens, slot_counters,
  schedule_overrides, clinic_config/schedule).
- `src/core/firebaseClient`: init từ `VITE_FIREBASE_*`, Emulator khi DEV,
  Firestore persistent cache; không hard-code config thật.
- `firestore.rules`: single-operator (`staff:true`), booking +1/≤3/≤7 ngày,
  share_tokens get có hạn/thu hồi, cấm anonymous list, cấm delete hồ sơ.
- `firestore.indexes.json`, `firebase.json` (Firestore :8080, Auth :9099).
- Test Rules âm tính + dương tính cơ bản; CI lint → typecheck → rules test → build.
- Khách tự hủy lịch trước giờ hẹn (chốt 2026-12-06): chỉ chủ lịch, chỉ đổi
  status/updatedAt/cancelledAt, counter giảm đúng 1 qua `cancelledApptId` +
  `getAfter` (chứng minh booked → cancelled trong cùng batch). Staff vẫn hủy
  mọi lúc; delete vẫn false.
- Test Rules: 25/25 pass trên Emulator (10 test mới cho tự hủy + counter).
- **Module Đặt lịch (book-001):** validators thuần TypeScript (SĐT 10 số,
  tên 1–120, ngày ISO, slot `HH:mm` bước 30 phút, cửa sổ hôm nay..+7, chặn
  slot đã qua/vượt đúng mốc 7*24h); repository transaction `slot_counters` +
  `appointments` (tạo +1/`count=1`, hủy giảm 1 qua `cancelledApptId`); trang
  `/book` online-only, consent Nghị định 13/2023, "Lịch của tôi" theo phiên.
  22 unit test + 31 Rules test pass trên Emulator (JRE Temurin 21 ở
  `/tmp/opencode`; port 18080 tạm vì 8080 bị `python http.server` chiếm).
- **rename-001 (2026-12-06):** thống nhất tên theo plan-neon-gap §7 —
  `share_tokens`, `staff_users`, `clinic_config`, `schedule_overrides`,
  `slot_counters`; bỏ bộ đếm slot theo ngày, collection tài khoản nội bộ cũ
  và nhật ký thao tác riêng; encounter chỉ 3 trạng thái; `lensType` 8 giá trị;
  appointment dùng `guestDob`/`notes`; ID counter
  `slot_counters/{YYYY-MM-DD_HHmm}` (không dấu hai chấm, đổi cả Rules + repo
  + test). Rules chỉ còn helper `isStaff()` + `hasRole()` (chừa Phase 2).
  Thêm 2 Rules test (ID có dấu hai chấm bị chặn, lensType đúng 8 giá trị)
  → 33/33.
- Bỏ hẳn bộ đếm slot theo ngày của Phần A (user chốt 2026-12-06 12:09): chỉ
  dùng `slot_counters/{YYYY-MM-DD_HHmm}`. Đã xóa type deprecated
  `SlotAvailabilityDay` trong `src/types/firestore.ts` và mọi tham chiếu trong
  `firestore.rules`, test Rules, README, STATE; không còn tham chiếu ngoài tài
  liệu thiết kế gốc.
- Project Firebase `pk-matcauvong-emr` đã tạo xong (Spark, không Analytics,
  chưa thêm web app / Firestore / billing); `.env.example` đã điền projectId.
- README hướng dẫn local/emulator/build/deploy; `.env.example`; `.gitignore`.

## Chưa xong

- Dell5468 không có Java hệ thống; Rules test chạy được bằng JRE Temurin 21
  portable ở `/tmp/opencode` (33/33 pass sau rename-001). Vẫn cần CI xác nhận
  lại và nên cài Java cố định trên máy.
- `printEngine` và repositories của tiếp nhận/khám/khúc xạ/tra cứu còn TODO.
- Chưa có auth guard staff, PWA, migration, config Firebase thật.
- Project `pk-matcauvong-emr` đã tạo nhưng chưa có web app / Firestore DB /
  billing, nên chưa chạy staging/production.

## Bước tiếp theo

1. Xác nhận CI xanh (link Actions trong README) và cài Java cố định trên
   dell5468.
2. Tạo web app + Firestore DB trên project `pk-matcauvong-emr`, điền
   `.env.local`, tạo 1 tài khoản staff, gán claim `staff: true`.
3. Viết repositories: tiếp nhận walk-in, hàng đợi, liên kết appointment →
   patient/encounter.
4. Viết validators (VA, giám hộ <72 tháng) và form khám/khúc xạ.
5. In A4 client-side + QR token 30 ngày; migration 1 lần từ Sheets.

## Ghi chú tài liệu

- `docs/design-neon-2026-12-06.md` **không sửa**: đây là bản lưu thiết kế Neon
  gốc, Phần A là lịch sử; mục "Quyết định chốt" ở cuối file + Phần B đã ghi
  quyết định thắng Phần A (dùng `slot_counters`). Việc còn tên collection cũ
  trong file này là chủ ý, không phải sót.

## Cần quyết

- Không có mục mới từ rename-001. Hai điểm cũ đã chốt: ID counter dùng
  `slot_counters/{YYYY-MM-DD_HHmm}` (không dấu hai chấm); "Lịch của tôi" giữ
  `localStorage` + `get` từng lịch (không mở `list` cho anonymous).
- Chờ bác sĩ (plan-neon-gap §8.2): cách đăng nhập staff, nội dung `clinicInfo`
  in A4, `guestDob` bắt buộc hay tùy chọn, ca `Examining` dở khi migrate.
