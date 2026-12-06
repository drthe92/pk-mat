# PK Mắt Cầu Vồng — EMR (Phase 1 scaffold)

Hồ sơ điện tử phòng khám mắt, static SPA: **Vite + TypeScript + React**,
**Firebase Auth/Firestore (Spark, 0 Cloud Function)**, Tailwind đóng gói lúc build.
Một bản build chạy được cả GitHub Pages và dell5468 nhờ `base: './'` + HashRouter.

> Đây **chưa phải** hệ thống khám bệnh hoàn chỉnh. Repo có app shell,
> types, Firestore Rules, test Rules và **module Đặt lịch**. Các module
> tiếp nhận/khám/khúc xạ/in ấn còn là placeholder. Xem mục "Chưa có".

## Yêu cầu

- Node 22+ (khuyến nghị), npm 10+
- Java 11+ nếu chạy Firestore Emulator (CI dùng Temurin 21)
- Không cần project Firebase thật để chạy dev: dùng Emulator Suite

## Chạy local

```bash
npm install
cp .env.example .env.local   # điền sau; với Emulator có thể để trống
npm run emu                  # Firestore :8080, Auth :9099 (terminal 1)
npm run dev                  # Vite (terminal 2)
```

`VITE_USE_EMULATORS=true` (mặc định trong `.env.example`) khiến app dùng
project demo `demo-pk-mat` và kết nối emulator khi chạy `npm run dev`.
Không có config thật nào được hard-code hay commit.

Nếu chưa cài Java, `npm run emu` sẽ báo lỗi; app shell vẫn chạy được nhưng
không có backend. Ghi rõ trong kết quả kiểm chứng nếu môi trường thiếu Java.

Module Đặt lịch dùng **Anonymous Auth** của Emulator (`:9099`) và Firestore
(`:8080`). Không cần tạo `clinic_config/schedule`: repository tự dùng khung giờ
mặc định (T2–T6 18:00–21:00; T7–CN 08:00–11:00 và 14:00–17:00) khi doc chưa
có. Ngày nghỉ đọc từ `schedule_overrides/{YYYY-MM-DD}` (`isClosed`,
`closedSlots`).

## Kiểm tra

```bash
npm run lint         # oxlint
npm run typecheck    # tsc -b
npm run test:unit    # vitest validators (không cần Java/Emulator)
npm run test:rules   # firebase emulators:exec + vitest (cần Java)
npm run build        # typecheck + vite build
npm run preview      # xem bản build
```

Chạy riêng test Rules khi emulator đã bật: `npm run test:rules:run`.
Unit test ở `test/unit/*.test.ts`; Rules test ở `test/rules/*.test.ts` dùng
`@firebase/rules-unit-testing`.
Hiện có **22 unit test** (validators + sinh slot) và **33 Rules test** (31 của
book-001 + 2 test rename-001: counter ID có dấu hai chấm bị chặn, `lensType`
đúng 8 giá trị).
CI chạy các bước trên mỗi push `main`: https://github.com/drthe92/pk-mat/actions

## Module Đặt lịch (`/book`)

- Chọn ngày trong **hôm nay..+7 ngày** (date picker + nút nhanh Hôm nay/Ngày
  mai), lưới slot 30 phút hiển thị còn chỗ `x/3`, đã đầy, nghỉ, đã qua giờ.
- Form họ tên, SĐT (10 số bắt đầu 0), ngày sinh tùy chọn, ghi chú; bắt buộc
  tick đồng ý xử lý dữ liệu cá nhân theo **Nghị định 13/2023/NĐ-CP**.
- Đặt lịch chạy **1 Firestore transaction**: đọc `schedule_overrides/{date}`
  + `slot_counters`, từ chối ngày nghỉ/slot nghỉ/quá 3/quá giờ/quá 7 ngày,
  tạo `appointments/{autoId}` và counter `+1` (hoặc tạo mới `count = 1`).
  Khi slot vừa đầy báo *"Khung giờ vừa đầy, vui lòng chọn giờ khác"*.
- ID counter bám đúng Rules: `slot_counters/{YYYY-MM-DD_HHmm}` (không dấu hai
  chấm), ví dụ `2026-12-08_1800`.
- Khách tự hủy trước giờ hẹn: 1 transaction đổi `status` sang `cancelled` và
  giảm counter đúng 1 kèm `cancelledApptId` (khớp `ownerCancel` +
  `cancelCounterLinked`).
- Trang đặt lịch **online-only**: mất mạng hiện "Đặt lịch cần kết nối mạng"
  và khóa nút đặt; transaction không chạy offline.
- "Lịch của tôi" chỉ liệt kê lịch của phiên hiện tại. Rules **cấm anonymous
  `list` appointments**, nên repository lưu ID lịch đã đặt theo UID trong
  `localStorage` rồi `get` từng document (chủ lịch được `get`), không query
  toàn bộ collection.

## Deploy

### GitHub Pages

1. `npm run build` → thư mục `dist/`.
2. Publish `dist/` lên nhánh `gh-pages` (hoặc dùng Pages deployment tùy chọn).
3. Vì dùng HashRouter + `base: './'`, F5 và link QR `#/lookup?t=...` không 404.
4. Custom domain `pk.matcauvong.com`: thêm file `CNAME` chứa domain vào `dist/`
   và cấu hình DNS; khai báo domain trong Firebase Auth → Authorized domains.

Repo **không** có job deploy; CI chỉ lint/typecheck/test/build.

### dell5468

```bash
npm run build
rsync -a --delete dist/ <user>@<dell5468>:/srv/pk-mat/
```

Serve thư mục tĩnh bằng nginx/Caddy static, bật HTTPS nội bộ (Caddy hoặc
Tailscale HTTPS). Cùng một `dist/` dùng cho cả hai nơi.

## Cấu trúc

```text
src/
  components/          AppHeader, EmptyState
  pages/               Dashboard, Book, Clinic, Lookup, NotFound
  core/
    firebaseClient/    init từ VITE_FIREBASE_*, Emulator khi DEV, Anonymous Auth
    repositories/      booking: availability + transaction đặt/hủy + lịch phiên
    validators/        booking: SĐT, tên, ngày ISO, slot 30 phút, cửa sổ 7 ngày
    printEngine/       TODO in A4 client-side + QR local
  types/               schema Firestore (patients, appointments, ...)
test/unit/             unit test validators/sinh slot (không cần Emulator)
test/rules/            test Firestore Rules trên Emulator
firestore.rules        Rules single-operator (Custom Claim staff:true)
firestore.indexes.json composite indexes
firebase.json          Firestore + emulators (8080/9099)
```

## Quyết định đã chốt (không đổi trong scaffold)

Spark thuần 100% · 0 Cloud Function · single-operator (`staff:true`) ·
offline-tolerant không local-first · subdomain `pk.matcauvong.com` ·
tên collection snake_case theo plan-neon-gap §7 (`share_tokens`, `staff_users`,
`clinic_config`, `schedule_overrides`, `slot_counters`) ·
mọi giấy in A4 · QR 30 ngày (xem lượt đó + lịch sử tóm tắt) ·
giữ cổng tra cứu tối thiểu · kho/bán hàng để Phase 2 ·
khách tự hủy lịch trước giờ hẹn (chỉ chủ lịch; counter giảm đúng 1) ·
bộ đếm slot chỉ dùng `slot_counters` (bỏ hẳn kiểu đếm theo ngày của Phần A) ·
migrate giữ cả bản ghi test (không làm trong đợt này).

## Chưa có (cần làm ở bước sau)

- Module nghiệp vụ: tiếp nhận, khám, khúc xạ, kê đơn, tra cứu, in PDF/QR.
- Validators còn lại (VA, Rx, giám hộ <72 tháng, ShareToken); printEngine;
  auth guard; PWA.
- Migration dữ liệu từ Sheets (giữ cả bản ghi test).
- Project Firebase `pk-matcauvong-emr` đã tạo (Spark, chưa có web app /
  Firestore DB / billing) và config thật.
- App Check, backup cron trên dell5468, deploy production.
