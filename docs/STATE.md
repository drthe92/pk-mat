# STATE — PK Mắt Cầu Vồng EMR

Cập nhật: 2026-12-06 05:22 UTC (scaffold-003)

## Đã xong (scaffold Phase 1)

- Vite + TypeScript + React + Tailwind (bundle lúc build, không CDN), `base: './'`.
- App shell HashRouter: `/`, `/book`, `/clinic/*`, `/lookup?t=` — placeholder
  tiếng Việt, header "PHÒNG KHÁM MẮT CẦU VỒNG", không gọi Firestore.
- `src/types`: schema Firestore theo §3 + sửa đổi Phần B (patients, appointments,
  encounters, refractions, prescriptions, medicines, shareTokens, slot_counters,
  schedule_overrides, clinic_config/schedule).
- `src/core/firebaseClient`: init từ `VITE_FIREBASE_*`, Emulator khi DEV,
  Firestore persistent cache; không hard-code config thật.
- `firestore.rules`: single-operator (`staff:true`), booking +1/≤3/≤7 ngày,
  shareTokens get có hạn/thu hồi, cấm anonymous list, cấm delete hồ sơ.
- `firestore.indexes.json`, `firebase.json` (Firestore :8080, Auth :9099).
- Test Rules âm tính + dương tính cơ bản; CI lint → typecheck → rules test → build.
- Khách tự hủy lịch trước giờ hẹn (chốt 2026-12-06): chỉ chủ lịch, chỉ đổi
  status/updatedAt/cancelledAt, counter giảm đúng 1 qua `cancelledApptId` +
  `getAfter` (chứng minh booked → cancelled trong cùng batch). Staff vẫn hủy
  mọi lúc; delete vẫn false.
- Test Rules: 25/25 pass trên Emulator (10 test mới cho tự hủy + counter).
- Bỏ hẳn bộ đếm slot theo ngày của Phần A (user chốt 2026-12-06 12:09): chỉ
  dùng `slot_counters/{YYYY-MM-DD_HHmm}`. Đã xóa type deprecated
  `SlotAvailabilityDay` trong `src/types/firestore.ts` và mọi tham chiếu trong
  `firestore.rules`, test Rules, README, STATE; không còn tham chiếu ngoài tài
  liệu thiết kế gốc.
- Project Firebase `pk-matcauvong-emr` đã tạo xong (Spark, không Analytics,
  chưa thêm web app / Firestore / billing); `.env.example` đã điền projectId.
- README hướng dẫn local/emulator/build/deploy; `.env.example`; `.gitignore`.

## Chưa xong

- Dell5468 vẫn chưa có Java (JRE portable cũ đã mất); trên máy khác đã chạy
  Rules test bằng JRE Temurin 21 tải tạm. Chờ CI xác nhận lại.
- Repositories/validators/printEngine mới là skeleton TODO.
- Chưa có module nghiệp vụ, auth guard, PWA, migration, config Firebase thật.
- Project `pk-matcauvong-emr` đã tạo nhưng chưa có web app / Firestore DB /
  billing, nên chưa chạy staging/production.

## Bước tiếp theo

1. Xác nhận CI xanh (link Actions trong README) và cài Java trên dell5468.
2. Tạo web app + Firestore DB trên project `pk-matcauvong-emr`, điền
   `.env.local`, tạo 1 tài khoản staff, gán claim `staff: true`.
3. Viết repositories: booking transaction, tiếp nhận walk-in, hàng đợi.
4. Viết validators (VA string, SĐT, giám hộ <72 tháng) và form khám/khúc xạ.
5. In A4 client-side + QR token 30 ngày; migration 1 lần từ Sheets.

## Ghi chú tài liệu

- `docs/design-neon-2026-12-06.md` **không sửa**: đây là bản lưu thiết kế Neon
  gốc, Phần A là lịch sử; mục "Quyết định chốt" ở cuối file + Phần B đã ghi
  quyết định thắng Phần A (dùng `slot_counters`). Việc còn tên collection cũ
  trong file này là chủ ý, không phải sót.

## Cần quyết

- Lịch nghỉ: dùng `schedule_overrides` theo Phần B (đã chọn).
