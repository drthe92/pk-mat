# PK Mắt Cầu Vồng — EMR (Phase 1 scaffold)

Hồ sơ điện tử phòng khám mắt, static SPA: **Vite + TypeScript + React**,
**Firebase Auth/Firestore (Spark, 0 Cloud Function)**, Tailwind đóng gói lúc build.
Một bản build chạy được cả GitHub Pages và dell5468 nhờ `base: './'` + HashRouter.

> Đây **chưa phải** hệ thống khám bệnh hoàn chỉnh. Repo mới có app shell,
> types, Firestore Rules, test Rules và CI. Xem mục "Chưa có" ở cuối.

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

## Kiểm tra

```bash
npm run lint         # oxlint
npm run typecheck    # tsc -b
npm run test:rules   # firebase emulators:exec + vitest (cần Java)
npm run build        # typecheck + vite build
npm run preview      # xem bản build
```

Chạy riêng test Rules khi emulator đã bật: `npm run test:rules:run`.
Test nằm ở `test/rules/*.test.ts`, dùng `@firebase/rules-unit-testing`.
Hiện có 25 test (gồm 10 test khách tự hủy lịch + giảm `slot_counters`).
CI chạy các bước trên mỗi push `main`: https://github.com/drthe92/pk-mat/actions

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
    firebaseClient/    init từ VITE_FIREBASE_*, Emulator khi DEV
    repositories/      TODO toàn bộ query/transaction Firestore
    validators/        TODO Zod: VA, SĐT, Rx, giám hộ <72 tháng
    printEngine/       TODO in A4 client-side + QR local
  types/               schema Firestore (patients, appointments, ...)
test/rules/            test Firestore Rules trên Emulator
firestore.rules        Rules single-operator (Custom Claim staff:true)
firestore.indexes.json composite indexes
firebase.json          Firestore + emulators (8080/9099)
```

## Quyết định đã chốt (không đổi trong scaffold)

Spark thuần 100% · 0 Cloud Function · single-operator (`staff:true`) ·
offline-tolerant không local-first · subdomain `pk.matcauvong.com` ·
mọi giấy in A4 · QR 30 ngày (xem lượt đó + lịch sử tóm tắt) ·
giữ cổng tra cứu tối thiểu · kho/bán hàng để Phase 2 ·
khách tự hủy lịch trước giờ hẹn (chỉ chủ lịch; counter giảm đúng 1) ·
bộ đếm slot chỉ dùng `slot_counters` (bỏ hẳn kiểu đếm theo ngày của Phần A) ·
migrate giữ cả bản ghi test (không làm trong đợt này).

## Chưa có (cần làm ở bước sau)

- Module nghiệp vụ: đặt lịch (transaction), tiếp nhận, khám, khúc xạ,
  kê đơn, tra cứu, in PDF/QR.
- Repositories/validators/printEngine thật; UI form; auth guard; PWA.
- Migration dữ liệu từ Sheets (giữ cả bản ghi test).
- Project Firebase `pk-matcauvong-emr` đã tạo (Spark, chưa có web app /
  Firestore DB / billing) và config thật.
- App Check, backup cron trên dell5468, deploy production.
