# STATE — PK Mắt Cầu Vồng EMR

Cập nhật: 2026-12-06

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
- README hướng dẫn local/emulator/build/deploy; `.env.example`; `.gitignore`.

## Chưa xong

- Rules test chưa chạy được trên máy hiện tại vì **thiếu Java** (cần JRE 11+).
- Repositories/validators/printEngine mới là skeleton TODO.
- Chưa có module nghiệp vụ, auth guard, PWA, migration, config Firebase thật.
- Project `pk-matcauvong-emr` đang tạo, chưa có để chạy staging/production.

## Bước tiếp theo

1. Cài Java trên máy dev (hoặc xác nhận CI xanh) để chạy `npm run test:rules`.
2. Hoàn tất project Firebase + `.env.local` + tạo 1 tài khoản staff, gán claim
   `staff: true`.
3. Viết repositories: booking transaction, tiếp nhận walk-in, hàng đợi.
4. Viết validators (VA string, SĐT, giám hộ <72 tháng) và form khám/khúc xạ.
5. In A4 client-side + QR token 30 ngày; migration 1 lần từ Sheets.

## Cần quyết

- Tên collection bộ đếm: đã dùng `slot_counters` theo Phần B; xác nhận bỏ hẳn
  `slotAvailability` của Phần A (hiện chỉ giữ type deprecated để đối chiếu).
- Có cần chặn khách tự hủy lịch ở Phase 1 không (Rules hiện chỉ staff hủy).
- Lịch nghỉ: dùng `schedule_overrides` theo Phần B (đã chọn).
