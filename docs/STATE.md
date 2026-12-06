# STATE — PK Mắt Cầu Vồng EMR

Cập nhật: 2026-12-06 07:42 UTC (clinic-001)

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
- **Module Tiếp nhận + Khám lâm sàng (clinic-001, 2026-12-06):**
  - `AuthGuard` cho `/clinic/*`: Email/Password thuần (không Google), claim
    `staff:true` (khớp `isStaff()`), `browserSessionPersistence`, tự khóa sau
    30 phút không thao tác; mật khẩu staff ≥16 ký tự. Có script
    `npm run seed:emulator` tạo tài khoản + claim `{staff:true, role:"owner"}`
    trên Auth Emulator (batchCreate với `Bearer owner`).
  - Validators `src/core/validators/clinical.ts`: SĐT VN 10 số, VA string theo
    regex (10/10, 5/10, 20/20, ĐNT 2m, BBT, ST(+/-), Không hợp tác, ≤20 ký tự),
    IOP 0–80, giám hộ <72 tháng theo Asia/Ho_Chi_Minh, tên không dấu.
  - Repository `src/core/repositories/clinic.ts`: tìm gia đình chung SĐT;
    walk-in tạo patient + encounter `in_progress` bằng `setDoc` ID ngẫu nhiên,
    `queueOrder = Date.now()`, KHÔNG transaction (lưu được offline); link lịch
    hẹn `booked → checked_in`; `getTodayQueue` realtime; `saveEncounter` kiểm
    tra `version` mềm (lệch báo "Hồ sơ vừa được sửa, tải bản mới"); đơn thuốc
    atomic 1 doc, chỉ role `owner|doctor`; danh mục thuốc active.
  - UI: Dashboard `/clinic` (hàng đợi realtime + Online/Reconnecting/Offline +
    no-show cho lịch quá 30 phút); `/clinic/:encounterId` một màn hình liền
    mạch (tiếp nhận theo SĐT → khám → đơn thuốc → hoàn tất/hủy), badge vàng
    "Đang offline — chờ đồng bộ"; cập nhật từng phần bằng `updateDoc`.
  - Rules: `prescriptions` chỉ ghi khi `staff:true` + role `owner|doctor`.
  - Test: 37 unit (22 book + 15 clinical) và 39 Rules (33 cũ + 6 clinic-001)
    pass trên Emulator bằng JRE Temurin 21 ở `/tmp/opencode` (cổng 18080 tạm).
- README hướng dẫn local/emulator/build/deploy; `.env.example`; `.gitignore`.

## Chưa xong

- Dell5468 không có Java hệ thống; Rules test chạy được bằng JRE Temurin 21
  portable ở `/tmp/opencode` (39/39 pass sau clinic-001). Vẫn cần CI xác nhận
  lại và nên cài Java cố định trên máy.
- `printEngine`, repositories khúc xạ / tra cứu, và UI in A4 còn TODO.
- Chưa có PWA, migration, config Firebase thật; luồng khúc xạ hoãn sang task sau.
- Project `pk-matcauvong-emr` đã tạo nhưng chưa có web app / Firestore DB /
  billing, nên chưa chạy staging/production.

## Bước tiếp theo

1. Xác nhận CI xanh (link Actions trong README) và cài Java cố định trên
   dell5468.
2. Tạo web app + Firestore DB trên project `pk-matcauvong-emr`, điền
   `.env.local`, tạo 1 tài khoản staff, gán claim `staff: true`.
3. Module khúc xạ (`refractions`) + in A4 client-side + QR token 30 ngày.
4. Cổng tra cứu tối thiểu đọc `share_tokens` (đang placeholder).
5. Migration 1 lần từ Sheets (giữ cả bản ghi test, ca Examining → in_progress).

## Ghi chú tài liệu

- `docs/design-neon-2026-12-06.md` **không sửa**: đây là bản lưu thiết kế Neon
  gốc, Phần A là lịch sử; mục "Quyết định chốt" ở cuối file + Phần B đã ghi
  quyết định thắng Phần A (dùng `slot_counters`). Việc còn tên collection cũ
  trong file này là chủ ý, không phải sót.

## Cần quyết

- Không có mục mới từ clinic-001. Bốn điểm plan-neon-gap §8.2 đã chốt
  6/12: Email/Password thuần (không Google), `clinicInfo` theo văn bản bác sĩ,
  `guestDob` tùy chọn, ca `Examining` giữ `in_progress`.
- Hai điểm cũ vẫn giữ: ID counter `slot_counters/{YYYY-MM-DD_HHmm}` (không dấu
  hai chấm); "Lịch của tôi" dùng `localStorage` + `get` từng lịch (không mở
  `list` cho anonymous).
- Ghi chú triển khai: Rules `prescriptions` chỉ cho role `owner|doctor`; nếu
  sau này thêm nhân viên tiếp đón thuần `staff` thì cần chốt role riêng trước
  khi mở quyền ghi đơn.
