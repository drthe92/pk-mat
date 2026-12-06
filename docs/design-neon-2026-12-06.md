# Thiết kế hệ thống mới PK Mắt Cầu Vồng — Neon (Antigravity, Gemini 4 Neon High)
Ngày: 2026-12-06 | Nguồn: `workspace/pk-mat/audit-2026-12-06.md` + `ARCHITECTURE_BRIEF.md`
Cách làm: 2 lượt agy read-only trên dell5468 (`gemini-4-neon-high`, `--mode plan`, `--output-format text`, không viết code, không tạo artifact).
Lượt 1: thiết kế kiến trúc hoàn chỉnh (Phần A). Lượt 2: bản sửa delta theo dữ liệu thật đọc từ Sheet + 3 quyết định mới của user (Phần B).
Log gốc: `pk-mat-design-neon.log`, `pk-mat-design-neon-supplement.log`. Prompt: `pk-mat-design-neon.prompt.md`, `pk-mat-design-neon-supplement.prompt.md`.

## Quyết định đã chốt (user, 6/12/2026) — thắng mọi điểm trái ngược trong Phần A
1. **Project Firebase mới riêng cho PK, KHÔNG dùng chung project app.matcauvong.com** — tách billing, tách quyền, tách dữ liệu bệnh nhân khỏi app vision-therapy. Không tái dùng config Firebase của app.matcauvong.com.
2. **Single-operator: 1 người làm 3 vai** (tiếp đón + bác sĩ + chuyên viên khúc xạ), bác sĩ chạy một mình. Không phân quyền phức tạp nhiều nhân viên: 1 tài khoản staff duy nhất, luồng 1 người liền mạch, vẫn tách rõ staff vs bệnh nhân tra cứu, chừa chỗ thêm roles sau này.
3. **Offline: offline-tolerant, KHÔNG local-first.** ~~Khám / kê đơn / khúc xạ offline được (Firestore persistence + PWA, in PDF client-side); đặt lịch và tra cứu bệnh nhân chỉ chốt khi online; ghi offline cần UI "chờ đồng bộ" + retry vì có thể bị server reject khi sync; không đăng nhập mới khi offline.~~ **ĐÃ THAY 6/12/2026: ONLINE-ONLY — mất mạng là dừng khám; gỡ Firestore offline persistence và mọi hàng đợi ghi offline, chỉ giữ banner cảnh báo + khóa thao tác ghi.**
4. **Module kho/bán hàng (Inventory_Optical + Transactions): để Phase 2**, không làm ở Phase 1 (Neon quyết, Phần B §4).

## Lưu ý khi đọc
- Phần A viết trước 3 quyết định trên — các điểm trái ngược đã được Phần B sửa: ma trận phân quyền 3 vai (§4 Phần A) → single-operator (§8 Phần B); mục offline §7 Phần A → §9 Phần B (khớp quyết định offline-tolerant).
- Dữ liệu thật (đọc trực tiếp Sheet, chỉ header + đếm dòng, không PII): 8 BN, 10 encounter, 8 appointment, 7 refraction, 61 thuốc, 2 đơn thuốc; Inventory_Optical và Transactions 0 dòng. Địa chỉ/CCCD/giám hộ/tiền sử **không khôi phục được** (chưa từng được ghi do thiếu cột). Chi tiết ở phụ lục cuối audit.
- Câu hỏi còn mở (gộp từ §11 Phần A + §6 Phần B — chờ user chốt trước khi OpenCode viết code): (1) Spark thuần hay Blaze; (2) có vá P0 hệ cũ trong lúc build không; (3) migrate toàn bộ lịch sử hay chỉ gần đây; (4) QR mặc định 30 ngày và phạm vi xem (chỉ lượt đó hay kèm lịch sử); (5) tên miền/subdomain; (6) khổ giấy in A5 hay A4; (7) cổng tra cứu giữ hay bỏ ở Phase 1; (8) 8 BN/10 encounter: bản ghi nào là test, ca Examining dở xử lý sao.

---

# PHẦN A — Thiết kế kiến trúc hoàn chỉnh (lượt 1)

Dựa trên tài liệu [ARCHITECTURE_BRIEF.md](file:///home/thebom/pk-mat/ARCHITECTURE_BRIEF.md) và báo cáo kiểm toán [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md), dưới đây là phản biện và thiết kế kiến trúc hoàn chỉnh cho hệ thống mới của Phòng khám Mắt Cầu Vồng.

---

## 1. Phản biện brief

### Những điểm brief đã đúng
- **Chuyển sang Firestore + Auth + Static SPA 1 codebase:** Giải quyết đúng nguyên nhân gốc của hệ cũ (full-scan O(n) trên Sheets, không có auth/phân quyền, trùng lặp code ở 5 trang Blogger, Sheets tự đổi `10/10` thành ngày).
- **Không viết lại kiểu big-bang gây gián đoạn khám:** Giữ hệ cũ chạy cho tới khi hệ mới qua nghiệm thu rồi mới cắt là quyết định vận hành an toàn.
- **Giữ `Patient_ID` cũ làm khóa ngoài đối chiếu:** Hợp lý để truy vết lịch sử và hỗ trợ chuyển đổi.
- **Ưu tiên in PDF client-side trước khi nghĩ tới Cloud Functions:** Tránh độ trễ, giảm phụ thuộc hạ tầng và giữ chi phí bằng $0.

### Những điểm thiếu / mâu thuẫn / quá lạc quan

1. **[P0] Mâu thuẫn giữa "Miễn phí, không backend" và "Cloud Functions / Custom Token / Link ký hạn"**
   - Cloud Functions (Gen 1/Gen 2) **bắt buộc bật gói Firebase Blaze** (phải gắn thẻ thanh toán, dù free tier thực tế thường là $0).
   - **Custom Token** (`createCustomToken`) và **Signed URL** của Cloud Storage bắt buộc cần Admin SDK chạy phía server — **không thể tạo ở static SPA thuần**.
   - **Hướng sửa:** Chốt chạy **100% gói Spark (0 Cloud Functions)**. Tra cứu bệnh nhân dùng mô hình **Capability Token** (`shareTokens/{random256bitId}` + Firestore Rules chặn `list`, kiểm tra `expiresAt > request.time` và `revoked == false`), hoàn toàn không cần server sinh custom token.

2. **[P0] Thiếu thiết kế chống spam và cách ly PII cho Module 1 (Đặt lịch công khai)**
   - Brief mới xử lý race condition (transaction), nhưng chưa xử lý bài toán: khách đặt lịch không có tài khoản nhân viên, gọi thẳng Firestore từ trình duyệt. Nếu không tách bảng công khai và không kiểm soát ghi, kẻ xấu có thể lấy Firebase API key (luôn công khai trong frontend) để spam đặt kín toàn bộ slot 7 ngày, hoặc đọc lén SĐT/tên khách khác.
   - **Hướng sửa:** Tách hoàn toàn `slotAvailability/{date}` (chỉ chứa số đếm, không PII) khỏi `appointments`, bắt buộc Anonymous Auth + App Check (reCAPTCHA v3 miễn phí) + giới hạn tốc độ/quyền trong Rules.

3. **[P0] Kỳ vọng chưa rõ về `auditLog` khi không có server trung gian**
   - Trong kiến trúc client-direct-to-Firestore, `auditLog` do client ghi kèm thao tác. Firestore Rules chỉ đảm bảo được **append-only** (không sửa/xóa được log đã ghi, đúng `uid` và `request.time`), chứ **không thể ép tuyệt đối** nếu một nhân viên có tài khoản hợp lệ tự sửa code trên DevTools để bỏ qua bước ghi log.
   - **Hướng sửa:** Ghi nhận rõ đây là audit truy vết sai sót nghiệp vụ (đủ cho quy mô PK nhỏ), không phải audit chống gian lận nội bộ tuyệt đối (nếu cần tuyệt đối mới phải dùng Cloud Function trigger trên gói Blaze).

4. **[P0] Lỗ hổng "chảy máu dữ liệu" trên hệ cũ trong thời gian chờ hệ mới**
   - Audit đã chỉ ra 6 lỗi P0 nghiêm trọng trên hệ cũ (API GAS mở hoàn toàn không auth, PDF `ANYONE_WITH_LINK` vĩnh viễn, tra cứu SĐT+năm sinh vét được, link `mcauvong` hỏng, modal trùng SĐT hỏng). Brief lại bỏ qua Phase 0 để đi thẳng sang thiết kế hệ mới.
   - **Hướng sửa:** Nếu thời gian build + test hệ mới kéo dài > 2 tuần, phải có quyết định rõ: hoặc vá khẩn cấp 0.5–1 ngày cho các P0 nghiêm trọng nhất trên hệ cũ, hoặc bác sĩ chấp nhận rủi ro có ý thức trong thời gian chuyển tiếp.

5. **[P1] Dùng "distributed counter" cho đặt lịch là thiết kế sai bài toán (over-engineering)**
   - Distributed counter chỉ dùng cho trường hợp > 1 write/giây vào cùng 1 document và **không phù hợp để đọc tổng chính xác trong transaction nhằm chặn ngưỡng cứng ≤ 3 BN/slot**.
   - **Hướng sửa:** Dùng 1 document đếm theo ngày (`slotAvailability/{YYYY-MM-DD}`) kết hợp Firestore Transaction.

6. **[P1] Hiểu nhầm "Firebase config qua env, không commit secret"**
   - Firebase Web Config (`apiKey`, `projectId`, `authDomain`...) **không phải secret** — khi Vite build static SPA lên GitHub Pages, các giá trị này đều nằm công khai trong bundle JS. Bảo mật nằm ở **Firestore Rules + Auth + App Check + giới hạn HTTP Referrer cho API key**. Dùng `.env` chỉ nhằm tách môi trường `staging/prod`.

7. **[P1] Deploy 2 nơi (GitHub Pages + dell5468) thiếu xử lý HTTPS, Authorized Domains và Routing**
   - Firebase Auth đòi hỏi khai báo **Authorized Domains**; truy cập `dell5468` bằng IP LAN HTTP thô dễ lỗi Auth/PWA/Web Crypto.
   - GitHub Pages dạng subpath (`/pk-mat-firebase/`) dễ trả 404 khi F5 hoặc mở link QR nếu dùng History routing.
   - **Hướng sửa:** Dùng **Hash routing** (`/#/lookup?t=...`) + `base: './'` để đúng nghĩa "build 1 lần deploy mọi nơi", và cấu hình HTTPS nội bộ cho `dell5468` (Caddy/nginx + Tailscale HTTPS hoặc subdomain nội bộ).

8. **[P1] Ảo tưởng về chạy offline khi serve từ dell5468**
   - Serve file tĩnh từ `dell5468` chỉ giúp tải giao diện nhanh trong LAN, **không giúp chạy offline hoàn toàn**, vì DB vẫn là Cloud Firestore. Mất internet thì máy tiếp đón và máy bác sĩ không đồng bộ được cho nhau.

9. **[P1] Thiếu màn hình quản trị tối thiểu & vòng đời trạng thái**
   - Brief nhắc `medicines`, `clinicConfig/schedule`, `users` nhưng 7 module chưa nhắc chỗ quản lý danh mục thuốc, cấu hình lịch nghỉ đột xuất, khóa tài khoản nhân viên nghỉ việc, và thu hồi link QR.
   - Chưa định nghĩa trạng thái sau `Waiting / Examining` (cần thêm `refracting`, `completed`, `cancelled`, `no_show`) và cơ chế liên kết `Appointment → Encounter`.

10. **[P2] Thiếu cơ chế Backup Firestore**
    - Gói Spark không có Managed Scheduled Export. Cần bổ sung 1 cron backup JSON hàng đêm chạy ngay trên `dell5468` (đẩy vào `restic` đã có) để không phụ thuộc hoàn toàn vào Google.

---

## 2. Kiến trúc tổng thể

### Sơ đồ hệ thống & luồng dữ liệu

```text
[Bệnh nhân - Internet]           [Bác sĩ / Nhân viên - PK / LAN]
        |                                       |
   (HTTPS SPA)                      (HTTPS SPA: GitHub Pages
        |                            hoặc dell5468 Nginx/Caddy)
        v                                       v
+---------------------------------------------------------------+
|               STATIC SPA (1 Codebase Duy Nhất)                |
|  - Router (HashRouter) & Auth Guard                           |
|  - 7 Module nghiệp vụ + 1 Module Quản trị nhẹ (Config/Meds)   |
|  - Core Layer:                                                |
|      * repositories/  (toàn bộ query/transaction Firestore)   |
|      * validators/    (Zod schema: VA, Rx, IOP, SĐT, <72th)   |
|      * printEngine/   (HTML/CSS @page + QR offline SVG)       |
|      * firebaseClient (Auth + Firestore Cache + App Check)    |
+-------------------------------+-------------------------------+
                                |
              (HTTPS / WebSocket trực tiếp qua SDK)
                                v
+---------------------------------------------------------------+
|             FIREBASE (Gói Spark - 0 Cloud Functions)          |
|  - Firebase Auth: Email/Password thuần (Staff/Doctor)          |
|                   Anonymous Auth ẩn (Khách đặt lịch)          |
|  - App Check: reCAPTCHA v3 (chặn bot gọi API ngoài app)       |
|  - Cloud Firestore (region: asia-southeast1 Singapore)        |
|      * Security Rules = Tầng phân quyền + Validate server     |
+-------------------------------+-------------------------------+
                                ^
                                | (Admin SDK - Service Account cục bộ)
+-------------------------------+-------------------------------+
|          VẬN HÀNH & CI/CD (GitHub Actions + dell5468)         |
|  - GitHub Actions: Lint -> Typecheck -> Rules Emulator Test   |
|    -> Vite Build -> Deploy GitHub Pages + Release Artifact    |
|  - dell5468:                                                  |
|      * Cron pull artifact mới nhất -> serve tĩnh (không mở    |
|        port SSH từ ngoài vào mạng nhà)                        |
|      * Cron backup Firestore hàng đêm -> JSON -> restic       |
|      * Script Admin CLI: seed user, migration 1 lần, export   |
+---------------------------------------------------------------+
```

### Luồng dữ liệu chính
1. **Đặt lịch (Public):** Khách mở `/#/book` → App tự đăng nhập Anonymous Auth + lấy App Check token → đọc `clinicConfig/schedule` và 7 doc `slotAvailability/{date}` → chọn giờ → chạy **Firestore Transaction** tăng `slotAvailability` và tạo `appointments/{id}`.
2. **Tiếp nhận & Hàng đợi (Staff):** Nhân viên đăng nhập → `onSnapshot` theo dõi hàng đợi hôm nay → tìm BN theo SĐT/tên (hỗ trợ nhiều BN chung 1 SĐT) hoặc tạo mới `patients` (bắt buộc giám hộ nếu <72 tháng) → tạo `encounters` (`status: waiting`) và liên kết `appointment` nếu đặt trước.
3. **Khám lâm sàng & Khúc xạ (Doctor / Staff):** Mở từ hàng đợi → Khám ghi vào `encounters/{id}`, đơn thuốc ghi atomic vào `prescriptions/{id}`, khúc xạ ghi vào `refractions/{id}` (tách miền để 2 người làm song song không đè nhau) + ghi `auditLogs`.
4. **In PDF & Cấp mã tra cứu:** Bấm in → app tạo/cập nhật `shareTokens/{tokenId}` (hạn 30 ngày, chứa snapshot đọc-only) → sinh mã QR nội bộ tại trình duyệt → mở khung in chuẩn `@media print` (in thẳng ra máy in giấy hoặc Save as PDF).
5. **Tra cứu (Patient):** Quét QR mở `/#/lookup?t=<tokenId>` → gọi thẳng `getDoc('shareTokens', tokenId)` → hiển thị hồ sơ + lịch sử tóm tắt + nút in/lưu PDF ngay trên điện thoại.

### Ranh giới trách nhiệm từng lớp
- **UI Components:** Chỉ hiển thị, điều hướng, nhận input; tuyệt đối không gọi trực tiếp Firestore SDK.
- **Validators (Zod):** Một nguồn chân lý cho định dạng dữ liệu (VA dạng chuỗi, giới hạn SPH/CYL/AXIS, IOP, SĐT 10 số, ràng buộc giám hộ <72 tháng).
- **Repositories:** Gom toàn bộ logic đọc/ghi/transaction/realtime listener và chuyển đổi dữ liệu; giúp dễ test và dễ thay DB nếu rời Firebase sau này.
- **Firestore Security Rules:** Lớp bảo vệ tối thượng — kiểm tra vai trò, quyền truy cập bản ghi, tính hợp lệ kiểu dữ liệu, quy tắc transaction đặt lịch và hiệu lực `expiresAt` theo đồng hồ server (`request.time`).
- **Admin CLI (trên dell5468):** Chỉ xử lý tác vụ hiếm (tạo tài khoản admin đầu tiên, migration 1 lần, backup đêm, emergency export).

### Lý do chọn / không chọn công nghệ
- **Vite + TypeScript (CHỌN):** Đóng gói Tailwind CSS và icon (Lucide) ngay lúc build (loại bỏ hoàn toàn phụ thuộc CDN ngoài như hệ cũ); TypeScript chặn triệt để lỗi sai tên trường, sai kiểu VA/Rx.
- **React (nhẹ, không Redux) thay vì Vanilla TS (CHỌN REACT):**
  - Dù quy mô PK nhỏ, nghiệp vụ EMR có **form lâm sàng rất nặng** (40–60 trường 2 mắt OD/OS, bảng kê thuốc thêm/xóa động, form khúc xạ 3 tầng với 6 loại tròng ẩn/hiện trường điều kiện, modal chọn BN trùng SĐT, queue realtime).
  - Dùng Vanilla TS thuần sẽ phải tự quản lý DOM sync, cleanup listener và chống XSS thủ công — khó bảo trì và dễ sinh bug khi AI coding agent (OpenCode/DeepSeek) phát triển mở rộng tính năng về sau.
  - Dùng **React + TypeScript + Zod + HashRouter (wouter hoặc react-router nhẹ)** cho bundle gzip rất nhỏ (~70–90 KB), code tách component cực rõ, và đây là stack AI viết ổn định nhất.
- **Cloud Functions (KHÔNG CHỌN ở v1):** Giữ đúng ràng buộc gói Spark miễn phí không cần thẻ, không cold-start khi in PDF, giảm một tầng vận hành. Chỉ bổ sung về sau nếu phát sinh nhu cầu gửi SMS/Zalo tự động, ký số PKI hoặc liên thông cổng đơn thuốc quốc gia.

---

## 3. Schema Firestore + Rules phác

### Quy ước dữ liệu an toàn chung
- **Thị lực (VA):** Bắt buộc lưu kiểu **`string`** trong object có cấu trúc (`va.ucOd`, `va.ucOs`, `va.ccOd`, `va.ccOs`, `va.phOd`, `va.phOs`). Validate regex chấp nhận các giá trị nhãn khoa hợp lệ (`"10/10"`, `"5/10"`, `"20/20"`, `"ĐNT 2m"`, `"BBT"`, `"ST(+)"`, `"ST(-)"`, `"Không hợp tác"`), giới hạn ≤ 20 ký tự. Không bao giờ parse thành số hay Date.
- **Số điện thoại (`phone`):** Lưu kiểu **`string`** chuẩn hóa (bỏ khoảng trắng/dấu gạch, 10 số VN bắt đầu bằng `0`, VD `"0912345678"`). **Xóa bỏ tên cột `Phone_Hash` gây hiểu nhầm**; bảo mật SĐT bằng phân quyền Firestore Rules (không lộ ra public).
- **`Patient_ID`:** Document ID của `patients` là **Firestore Auto-ID ngẫu nhiên** (không chứa tên hay ngày sinh, không thể đoán, không thể trùng). Sinh thêm mã hiển thị thân thiện `patientCode` (VD `CV-260125`) cho giấy in, và lưu `legacyPatientId` (`NGUYENVANA-YYYYMMDD`) để đối chiếu hệ cũ.
- **Ngày giờ:** Ngày thuần (DOB, ngày hẹn, ngày khám) lưu chuỗi ISO `"YYYY-MM-DD"` theo múi giờ chuẩn `Asia/Ho_Chi_Minh`; mốc thời gian hệ thống lưu `Firestore Timestamp` (`serverTimestamp()`).

### Chi tiết các Collection & Index

1. **`users/{uid}`** (Tài khoản nội bộ)
   - Fields: `email` (string), `displayName` (string), `role` (`'admin' | 'doctor' | 'staff'`), `active` (boolean), `createdAt`, `updatedAt`.
   - Mục đích: Kiểm tra vai trò và **vô hiệu hóa ngay lập tức** (`active: false`) khi nhân viên nghỉ việc mà không phải chờ JWT hết hạn 1 giờ.

2. **`clinicConfig/schedule`** (1 document cấu hình chung)
   - Fields: `slotDurationMin` (30), `maxPerSlot` (3), `maxAdvanceDays` (7), `timezone` (`"Asia/Ho_Chi_Minh"`), `weeklyHours` (map khung giờ T2–CN), `holidays` (map theo `"YYYY-MM-DD"` → `{ closedAllDay, closedSlots[], reason }`), `clinicInfo` (tên PK, địa chỉ, SĐT, tên BS in trên đơn).

3. **`slotAvailability/{YYYY-MM-DD}`** (Bộ đếm slot công khai — KHÔNG chứa PII)
   - Fields: `date` (`"YYYY-MM-DD"`), `counts` (map `{ "18:00": 2, "18:30": 3, ... }`), `closedAllDay` (boolean), `closedSlots` (array string), `lastApptId` (string — dùng để Rules liên kết transaction với `appointments`), `updatedAt`.

4. **`appointments/{appointmentId}`** (Lịch hẹn đặt trước)
   - Fields: `date` (`"YYYY-MM-DD"`), `slotTime` (`"18:00"`), `slotStartAt` (Timestamp — để Rules kiểm tra ≤ 7 ngày so với `request.time`), `patientName` (string), `phone` (string), `dob` (`"YYYY-MM-DD"`), `note` (string), `status` (`'booked' | 'checked_in' | 'cancelled' | 'no_show'`), `bookedByUid` (string — Anonymous UID hoặc Staff UID), `patientId` (string | null), `encounterId` (string | null), `createdAt`, `updatedAt`.
   - Indexes: `(date ASC, slotTime ASC, status ASC)`, `(phone ASC, date DESC)`, `(bookedByUid ASC, createdAt DESC)`.

5. **`patients/{patientId}`** (Hồ sơ hành chính bệnh nhân)
   - Fields: `patientCode` (string), `legacyPatientId` (string | null), `fullName` (string), `fullNameNormalized` (string không dấu thường — hỗ trợ tìm kiếm prefix), `dob` (`"YYYY-MM-DD"`), `gender` (`'M' | 'F' | 'O'`), `phone` (string), `secondaryPhone` (string | null), `address` (string), `guardian` (`{ name, relation, phone } | null` — bắt buộc khác null nếu <72 tháng tuổi), `allergies` (string), `medicalHistory` (string), `createdAt`, `updatedAt`, `createdBy`.
   - Indexes: `(phone ASC, fullNameNormalized ASC)`, `(fullNameNormalized ASC)`, `(legacyPatientId ASC)`.

6. **`encounters/{encounterId}`** (Lượt khám lâm sàng + trạng thái hàng đợi)
   - Fields: `encounterCode` (`"ENC-20261206-001"`), `legacyEncounterId` (string | null), `patientId`, `patientSnapshot` (`{ fullName, dob, phone, gender, patientCode }` — denormalize để dashboard không phải N+1 read), `appointmentId` (string | null), `visitDate` (`"YYYY-MM-DD"`), `queueOrder` (number/timestamp), `status` (`'waiting' | 'examining' | 'refracting' | 'completed' | 'cancelled'`), `version` (int — optimistic locking), `chiefComplaint`, `hpi`, `history`, `va` (object các trường string), `iop` (`{ od, os, method }`), `exam` (object các bộ phận mắt OD/OS), `diagnoses` (array `{ code, name, eye }`), `doctorNote`, `followUpDate`, `hasRefraction` (bool), `hasPrescription` (bool), `doctorUid`, `createdAt`, `updatedAt`, `updatedBy`, `completedAt`.
   - Indexes: `(visitDate ASC, status ASC, queueOrder ASC)`, `(patientId ASC, visitDate DESC)`, `(legacyEncounterId ASC)`.

7. **`refractions/{encounterId}`** (1-1 với `encounters`, dùng chung `encounterId`)
   - Fields: `encounterId`, `patientId`, `visitDate`, `version` (int), `oldRx` (`{ od, os, addOd, addOs, pd }`), `objective` (`{ method, od, os }`), `finalRx` (`{ od, os, addOd, addOs, pdFar, pdNear, vaOd, vaOs }`), `lensType` (enum chặt: `'SV' | 'Progressive' | 'Bifocal' | 'SV_Contact' | 'Progressive_Contact' | 'Ortho_K'`), `instructions`, `optometristUid`, `updatedAt`, `updatedBy`. (Mỗi mắt `od/os`: `{ sph, cyl, axis }` kiểu number/null, validate dải hợp lý).
   - Index: `(patientId ASC, visitDate DESC)` (để lấy nhanh Old Rx từ lần khám trước).

8. **`prescriptions/{encounterId}`** (1-1 với `encounters`, dùng chung `encounterId`)
   - Fields: `encounterId`, `patientId`, `visitDate`, `version` (int), `doctorUid`, `doctorName`, `items` (array `[{ medicineId, name, activeIngredient, eye, dosage, frequency, durationDays, quantity, unit, instruction }]` — lưu nguyên mảng trong 1 doc nên cập nhật luôn **atomic**, triệt tiêu lỗi mất đơn khi crash giữa chừng như hệ cũ), `generalAdvice`, `updatedAt`, `updatedBy`.

9. **`medicines/{medicineId}`** (Danh mục thuốc)
   - Fields: `name`, `nameNormalized`, `activeIngredient`, `unit`, `defaultDosage`, `defaultInstruction`, `active` (boolean), `updatedAt`.
   - Index: `(active ASC, nameNormalized ASC)`.

10. **`shareTokens/{tokenId}`** (Token tra cứu có hạn cho BN & QR)
    - `tokenId`: chuỗi ngẫu nhiên mật mã ≥ 32 ký tự base64url (≥ 192 bit entropy).
    - Fields: `patientId`, `encounterId`, `expiresAt` (Timestamp, mặc định +30 ngày), `revoked` (boolean), `createdAt`, `createdBy`, `payload` (snapshot chỉ-đọc: thông tin định danh tối thiểu của BN, chi tiết lượt khám/đơn kính/đơn thuốc hiện tại, và mảng lịch sử tóm tắt tối đa 20 lần khám gần nhất).
    - Index: `(encounterId ASC, revoked ASC)`, `(patientId ASC, createdAt DESC)`.

11. **`auditLogs/{logId}`** (Nhật ký thao tác append-only)
    - Fields: `actorUid`, `actorRole`, `actorName`, `action` (enum hành động), `targetCollection`, `targetId`, `changedFields` (array string), `timestamp` (Timestamp).
    - Index: `(targetId ASC, timestamp DESC)`, `(timestamp DESC)`.

### Firestore Security Rules phác (theo vai trò)

- **Hàm trợ giúp dùng chung:**
  - `userDoc()` = `get(/databases/$(database)/documents/users/$(request.auth.uid)).data`
  - `isActiveUser()` = đã đăng nhập, không phải anonymous, `userDoc().active == true`
  - `isAdmin()` = `isActiveUser() && userDoc().role == 'admin'`
  - `isDoctor()` = `isActiveUser() && userDoc().role in ['doctor', 'admin']`
  - `isStaff()` = `isActiveUser() && userDoc().role in ['staff', 'doctor', 'admin']`
- **Phân quyền từng collection:**
  - `users/{uid}`: chính chủ `get` được hồ sơ mình; chỉ `isAdmin()` được `list/create/update` (cấm user tự sửa `role` hoặc `active`). Cấm `delete`.
  - `clinicConfig/schedule`: công khai `get` (cấm `list`), chỉ `isDoctor()` được `write`.
  - `slotAvailability/{date}`: công khai `get` (cấm `list`); `isStaff()` được toàn quyền quản lý; Anonymous Auth chỉ được `create/update` trong transaction đặt/hủy lịch (chỉ đổi đúng 1 slot, `+1` không vượt `3`, không đóng nghỉ, và phải tồn tại `appointment` tương ứng qua `existsAfter`).
  - `appointments/{id}`: `isStaff()` đọc/sửa được mọi lịch; Anonymous Auth chỉ được `create` (khi `bookedByUid == request.auth.uid`, `status == 'booked'`, `slotStartAt` trong `(request.time, request.time + 7d]`, khớp tăng `slotAvailability`), `get` đúng lịch mình tạo, và `update` chuyển `booked -> cancelled` (khớp giảm `slotAvailability`). Cấm anonymous `list` toàn bảng.
  - `patients/{id}`: chỉ `isStaff()` được `read/create/update` (validate kiểu dữ liệu + bắt buộc `guardian` nếu `dob` < 72 tháng); cấm `delete` (chỉ soft-archive nếu cần).
  - `encounters/{id}`: `isStaff()` được `read`, `create` trạng thái `waiting`, và cập nhật thông tin hành chính/trạng thái; **chỉ `isDoctor()`** được ghi chẩn đoán, ghi chú bác sĩ, kết thúc/mở lại bệnh án; kiểm tra `va.*` phải là `string`. Cấm `delete`.
  - `refractions/{id}`: `isStaff()` (tiếp đón/KTV khúc xạ) và `isDoctor()` được `read/write` (validate `lensType` thuộc enum 6 giá trị, `axis` trong `0..180`). Cấm `delete`.
  - `prescriptions/{id}`: `isStaff()` được `read` (để hỗ trợ in); **chỉ `isDoctor()`** được `create/update`. Cấm `delete`.
  - `medicines/{id}`: `isStaff()` được `read`; chỉ `isDoctor()` được `write`.
  - `shareTokens/{tokenId}`:
    - `allow get`: `isStaff()` HOẶC `(resource.data.revoked == false && resource.data.expiresAt > request.time)`.
    - `allow list`: **chỉ `isStaff()`** (khách/anonymous **tuyệt đối bị cấm `list`**).
    - `allow create, update`: chỉ `isStaff()` (cập nhật chỉ cho đổi `revoked` hoặc refresh `payload` khi sửa đơn).
    - `allow delete`: `false` (dọn dẹp token quá hạn chạy bằng Admin SDK cron trên `dell5468`).
  - `auditLogs/{logId}`: `allow create`: `isStaff()` và `actorUid == request.auth.uid` và `timestamp == request.time`; `allow read`: chỉ `isDoctor()`; `allow update, delete`: **`false`**.

---

## 4. Auth và phân quyền

### 1. Đăng nhập Nhân viên / Bác sĩ
- Dùng **Firebase Auth (Email + Password)**, KHÔNG Google Sign-In (user chốt 6/12/2026); tắt hoàn toàn self-signup, chỉ Admin tạo tài khoản qua Firebase Console hoặc Admin CLI trên `dell5468`. Mật khẩu staff ≥ 16 ký tự.
- **Bảo vệ máy dùng chung tại phòng khám:**
  - Phiên staff bền bằng `indexedDBLocalPersistence` + `browserLocalPersistence`; sau 30 phút không thao tác thì **App Lock Overlay** khóa màn hình (giữ phiên Auth), mở khóa bằng `reauthenticateWithCredential` và **chỉ khi online**.
  - **Bỏ hẳn cách lưu `current_Encounter_ID` vĩnh viễn trong `localStorage`** như hệ cũ; ngữ cảnh bệnh nhân đang khám đi theo URL route (`/#/clinical/<encounterId>`) và React memory state.
- **Tách quyền 3 mức:**
  - `admin` (bác sĩ chủ PK): toàn quyền + quản lý tài khoản + cấu hình lịch nghỉ + xem audit log.
  - `doctor`: toàn quyền lâm sàng, kê đơn thuốc, khúc xạ, in ấn, cấp/thu hồi QR, quản lý danh mục thuốc.
  - `staff` (tiếp đón / KTV khúc xạ): quản lý lịch hẹn, tiếp nhận, hàng đợi, đo khúc xạ, in ấn; **không được kê/sửa đơn thuốc, không sửa chẩn đoán bác sĩ, không xem audit log**.

### 2. Tra cứu bệnh nhân — thay thế hoàn toàn SĐT + năm sinh
- **Không dùng:**
  - SĐT + năm sinh (dễ vét brute-force, lỗi P0-2).
  - SMS OTP của Firebase Phone Auth (không còn miễn phí rộng rãi trên Spark và chi phí SMS tại Việt Nam cao ~$0.06/tin).
  - Anonymous Auth + Custom Token (đòi hỏi backend/Cloud Function sinh custom token).
- **Giải pháp chọn: Capability Link có thời hạn (`shareTokens/{tokenId}`)**
  - **Cơ chế:** Khi hoàn tất khám hoặc bấm in, app sinh `tokenId` bằng `crypto.getRandomValues` (24–32 byte, mã hóa base64url → 32–43 ký tự, ≥ 192 bit entropy — không thể vét cạn).
  - **Không cần đăng nhập cho bệnh nhân:** Giảm ma sát tối đa cho người lớn tuổi/phụ huynh — chỉ cần mở camera điện thoại quét QR là xem được ngay.
  - **Thời hạn:** Mặc định **30 ngày** kể từ lúc cấp (có thể chọn nhanh 7 / 30 / 90 ngày khi cấp). Hết hạn → Firestore Rules tự động từ chối bằng `request.time` phía server.
  - **Thu hồi:** Trong chi tiết lượt khám hiển thị danh sách các link tra cứu đang hoạt động; bác sĩ/nhân viên bấm 1 nút **"Thu hồi"** → đặt `revoked: true` → link chết **tức thì** (phục vụ tình huống in nhầm bệnh nhân hoặc mất tờ đơn).
  - **Khi bác sĩ sửa đơn sau khi đã cấp link:** App tự hỏi "Cập nhật nội dung vào link QR cũ hay thu hồi link cũ & in lại QR mới?" để tránh bệnh nhân xem đơn sai.
  - **Khi bệnh nhân làm mất giấy QR:** Nhắn Zalo/gọi PK → nhân viên xác minh nhanh và bấm "Tạo link mới (hạn 7 hoặc 30 ngày)" gửi lại cho BN.
  - **Giải quyết dứt điểm lỗi P0-5 (gia đình chung SĐT):** Mỗi người có `patientId` riêng, mỗi tờ đơn/QR gắn với đúng `patientId` và `encounterId` của người đó — không bao giờ bị lẫn hay gãy modal như hệ cũ.

### 3. QR trên đơn in
- Nội dung QR chỉ chứa URL: `https://<domain>/#/lookup?t=<tokenId>`.
- **Tuyệt đối không chứa** `Encounter_ID`, `Patient_ID`, SĐT hay tên bệnh nhân trong chuỗi URL.
- QR được sinh **100% tại trình duyệt** bằng thư viện mã nguồn mở (`qrcode` dạng SVG sắc nét khi in), xóa hoàn toàn việc gửi dữ liệu sang `api.qrserver.com`.
- Bên dưới mã QR luôn in rõ dòng chú thích: *"Quét mã để xem bệnh án/đơn kính — Hiệu lực đến DD/MM/YYYY"*.

---

## 5. Luồng đặt lịch bằng transaction

### Quy tắc nghiệp vụ giữ nguyên
- Khung giờ: **T2–T6: 18:00–21:00** (6 slot: 18:00, 18:30, 19:00, 19:30, 20:00, 20:30); **T7–CN: 08:00–11:00** (6 slot) và **14:00–17:00** (6 slot).
- Mỗi slot 30 phút, **tối đa 3 BN/slot**.
- Đặt trước **≤ 7 ngày** (tính theo múi giờ `Asia/Ho_Chi_Minh`), không đặt slot đã qua giờ.
- Tuân thủ lịch nghỉ toàn ngày hoặc nghỉ theo từng khung giờ trong `clinicConfig/schedule` và `slotAvailability/{date}`.

### Cơ chế Transaction chống race condition

```text
Client (Anonymous Auth + App Check)
  1. Kiểm tra UI: ngày hợp lệ (hôm nay..+7d), thuộc khung giờ mở, chưa nghỉ.
  2. Chạy Firestore runTransaction(db, async (tx) => {
       a. READ slotAvailability/{date}
       b. Kiểm tra:
            - !doc.closedAllDay
            - slotTime không nằm trong doc.closedSlots
            - currentCount = doc.counts[slotTime] ?? 0
            - Nếu currentCount >= 3  --> ABORT ("Khung giờ vừa đầy")
       c. Tạo appointmentId mới
       d. WRITE slotAvailability/{date}:
            - counts[slotTime] = currentCount + 1
            - lastApptId = appointmentId
            - updatedAt = serverTimestamp()
       e. CREATE appointments/{appointmentId}:
            - { date, slotTime, slotStartAt, patientName, phone, dob,
                note, status: 'booked', bookedByUid: auth.uid, createdAt }
     })
  3. Firestore Server xác thực đồng thời:
       - Optimistic concurrency của transaction: nếu 2 người cùng đọc count=2,
         người sau tự retry, đọc lại thấy count=3 -> bị chặn!
       - Security Rules xác thực song song:
         * slotStartAt > request.time && slotStartAt <= request.time + 7d
         * counts[slotTime] tăng đúng +1 và <= 3
         * Chỉ 1 slot duy nhất trong map counts bị thay đổi
         * appointments/{lastApptId} tồn tại sau transaction (existsAfter)
```

### Chống spam khi không có backend
- Bật **App Check (reCAPTCHA v3)** để chặn script tự động ngoài trình duyệt.
- Lưu `bookedByUid` (Anonymous UID): giao diện hạn chế spam nhiều lần liên tiếp; trên UI đặt lịch thêm kiểm tra SĐT hợp lệ và hiển thị các lịch đã đặt trong phiên.
- Trang quản trị của nhân viên có danh sách lịch đặt hôm nay/7 ngày tới với nút hủy nhanh 1 chạm nếu phát hiện đặt ảo.

### Xử lý Hủy / Đổi lịch / Quá hạn
- **Hủy lịch:**
  - Chạy trong **1 Firestore Transaction**: đọc `appointments/{id}` (kiểm tra `status == 'booked'`) + đọc `slotAvailability/{date}` → đổi `status = 'cancelled'` và giảm `counts[slotTime] = max(0, count - 1)`.
  - Ai được hủy: nhân viên/bác sĩ hủy được mọi lịch; bệnh nhân tự hủy được lịch của chính phiên đặt (`bookedByUid == request.auth.uid`) trước giờ hẹn.
- **Đổi lịch:**
  - Chạy trong **1 Firestore Transaction duy nhất**: đọc `slotAvailability/{oldDate}` và `slotAvailability/{newDate}` + `appointments/{id}` → kiểm tra slot mới `< 3` và không nghỉ → giảm slot cũ `-1`, tăng slot mới `+1`, cập nhật `date/slotTime/slotStartAt` trên `appointments/{id}` (đảm bảo atomic: không bao giờ rơi vào cảnh hủy mất lịch cũ mà không đặt được lịch mới).
- **Quá hạn (`no_show`):**
  - Không chạy cron server; giao diện Tiếp nhận tự highlight các lịch `booked` đã quá giờ hẹn > 30 phút để nhân viên bấm 1 nút đánh dấu `no_show` (không hoàn lại slot đã qua).
- **Bác sĩ cấu hình lịch nghỉ đột xuất:**
  - Khi đánh dấu nghỉ ngày `D` trên trang quản trị, app kiểm tra xem ngày `D` đã có `appointments` trạng thái `booked` nào chưa → hiện danh sách SĐT để PK gọi báo dời lịch, đồng thời ghi `closedAllDay: true` vào `slotAvailability/{D}` để khóa đặt mới ngay lập tức.

---

## 6. PDF

### Phương án chọn: Client-side Print-to-PDF (HTML + CSS `@page`) — KHÔNG dùng Cloud Function
- **Lý do chọn:**
  1. Tốc độ tức thì (< 100ms, không phải đợi 5–10 giây copy Google Docs → convert PDF → lưu Drive như hệ cũ).
  2. Chi phí $0, chạy 100% gói Spark, **hoạt động cả khi mất mạng tạm thời** tại phòng khám.
  3. Không sinh file rác trên Drive/Storage, tránh hoàn toàn lỗi `Promise.all` lỗi 1 trong 2 PDF như audit đã ghi nhận.
  4. Dễ tùy biến bố cục cho máy in nhiệt/A5/A4 bằng CSS chuẩn.
- **Template lấy từ đâu?**
  - Lưu ngay trong codebase SPA dưới dạng 3 component in chuẩn hóa: `MedicalRecordPrint` (Bệnh án), `PrescriptionPrint` (Đơn thuốc), `GlassesRxPrint` (Đơn kính).
  - Thông tin tiêu đề phòng khám (tên, địa chỉ, SĐT, chữ ký/tên bác sĩ) đổ động từ `clinicConfig/schedule.clinicInfo`, không hard-code.
  - Đóng gói font tiếng Việt (hoặc dùng font hệ thống sạch) và CSS `@media print` kiểm soát ngắt trang (`break-inside: avoid`).
- **Trải nghiệm phía Bệnh nhân (điện thoại):**
  - Mở link QR trên điện thoại xem trực tiếp bản HTML tối ưu cho màn hình nhỏ (dễ đọc hơn PDF phóng to thu nhỏ).
  - Nút **"In / Lưu PDF"** gọi `window.print()` (hỗ trợ sẵn "Save as PDF" trên cả iOS Safari và Android Chrome) — nếu cần 1 chạm tải file `.pdf`, có thể nạp lười (lazy-load) thư viện mã nguồn mở nhẹ phía client, không cần server.
- **Lưu trữ & Chia sẻ để không lặp lại lỗi `ANYONE_WITH_LINK` vĩnh viễn:**
  - **Không tạo và không lưu file PDF công khai trên cloud.**
  - Chỉ lưu dữ liệu cấu trúc trong `shareTokens/{tokenId}` có `expiresAt` và cờ `revoked`. Mọi bản PDF đều được dựng động lúc xem/in. Khi token hết hạn hoặc bị thu hồi, liên kết lập tức mất quyền truy cập.

---

## 7. Offline và realtime

> **LỖI THỜI từ 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám.** Toàn bộ phần offline-tolerant / Firestore persistence / PWA / in offline dưới đây chỉ còn giá trị lịch sử; code hiện tại gỡ persistence, khóa thao tác ghi và nút In khi mất mạng.

### Mất mạng trong lúc khám — Firestore offline persistence đủ tới đâu?
- Bật **Firestore Persistent Local Cache (hỗ trợ đa tab)** trong trình duyệt + **PWA Service Worker** (chỉ cache app shell tĩnh để F5 lúc mất mạng không bị trắng trang).
- **Làm được khi mất mạng tạm thời:**
  - Tiếp tục xem hồ sơ BN đang mở và danh sách chờ đã tải từ trước.
  - Nhập và lưu Khám lâm sàng, Khúc xạ, Đơn thuốc (Firestore ghi vào local queue, hiển thị badge vàng *"Đang offline — chờ đồng bộ"*).
  - **In bệnh án, đơn kính, đơn thuốc trực tiếp ra máy in giấy bình thường** (nếu chưa sync được `shareTokens` lên cloud thì ẩn tạm mã QR hoặc báo *"Chưa có mạng để kích hoạt QR"* để tránh in QR chết!).
  - Khi có mạng lại, Firestore tự đẩy toàn bộ thay đổi lên cloud.
- **Giới hạn bắt buộc phải biết rõ:**
  1. **Transaction không chạy offline:** Đặt lịch và mọi thao tác cần `runTransaction` sẽ thất bại khi mất mạng. (Do đó thao tác **Tiếp nhận BN mới** dùng `setDoc` với ID ngẫu nhiên + `queueOrder = Date.now()`, không dùng transaction counter, để tiếp nhận vẫn tạo được lượt khám lúc mất mạng).
  2. **Không tìm được BN cũ chưa từng được cache** trên máy đó.
  3. **Không đồng bộ giữa máy Tiếp đón ↔ Bác sĩ ↔ Khúc xạ** khi mất internet (vì DB ở trên cloud, không ở trên `dell5468`). *Biện pháp dự phòng thực tế:* phát 4G hotspot điện thoại cho các máy PK — lưu lượng Firestore rất nhỏ (chỉ vài MB/ngày).

### Dashboard hàng đợi: Realtime listener (`onSnapshot`)
- **Chọn `onSnapshot`** thay vì polling.
- **Phạm vi truy vấn hẹp:** Chỉ lắng nghe `encounters` có `visitDate == hôm nay` và `status in ['waiting', 'examining', 'refracting']`.
- **Lợi ích:** Cập nhật gần như tức thì (< 1 giây) giữa tiếp đón → khám → khúc xạ, và **tiết kiệm quota reads gấp nhiều lần polling** (mỗi thay đổi trạng thái chỉ tốn 1 read cho đúng document đổi, thay vì polling đọc lại toàn bộ danh sách mỗi 30 giây).
- Tự động hủy listener (`unsubscribe`) khi chuyển trang, hiện chỉ báo kết nối (`Online / Reconnecting / Offline`).

### Xung đột khi 2 máy sửa cùng 1 Encounter
- **Chống xung đột tầng kiến trúc (quan trọng nhất):** Tách dữ liệu theo vai trò vào 3 document độc lập (`encounters/{id}` cho lâm sàng, `refractions/{id}` cho khúc xạ, `prescriptions/{id}` cho đơn thuốc). Bác sĩ kê đơn và KTV nhập khúc xạ cùng lúc cho 1 bệnh nhân **không bao giờ xung đột**.
- **Chống ghi đè cùng 1 document (Optimistic Locking):**
  - Mọi document chính có trường `version` (tăng `+1` mỗi lần lưu) và `updatedBy`.
  - Khi lưu online, kiểm tra `version` hiện tại trên server khớp `version` lúc mở form; nếu lệch, chặn ghi đè âm thầm và hiện hộp thoại đối chiếu (*"Hồ sơ vừa được [Tên] sửa lúc HH:mm — Tải bản mới / Giữ thay đổi của tôi"*).
  - Luôn dùng cập nhật từng phần (`updateDoc`) cho các thao tác đổi trạng thái hàng đợi, không ghi đè toàn bộ document.

---

## 8. Migration từ Sheets

### Chiến lược: Script import 1 lần (Idempotent), cắt 1 lần — KHÔNG dual-write
- Viết 1 script chạy bằng Admin SDK trên `dell5468` (đọc từ file `.xlsx`/CSV export của Sheet đã đóng băng hoặc Sheets API read-only), có thể chạy lặp lại an toàn (dựa vào `legacyId` làm khóa ánh xạ để không tạo trùng).
- **Vì sao không dual-write:** Dual-write từ hệ mới ngược về GAS/Sheets buộc phải duy trì API GAS kém bảo mật ngay trong app mới và tạo ra bài toán lệch dữ liệu rất khó xử lý khi 1 trong 2 bên lỗi. Với quy mô PK nhỏ, đóng băng cuối ngày và import 1 lần chỉ mất vài phút, sạch sẽ hơn nhiều.

### Mapping bảng cũ → Collection mới
| Bảng Sheets cũ | Collection Firestore mới | Cách chuyển đổi |
|---|---|---|
| `Patients` | `patients/{newId}` | Sinh opaque ID mới; giữ `legacyPatientId`; chuẩn hóa `phone`, tạo `fullNameNormalized`, tách `guardian`. |
| `Appointments` + sheet gid=0 | `appointments/{id}` + `slotAvailability/{date}` | Migrate đầy đủ các lịch từ ngày cắt trở về tương lai + tính lại `counts` chuẩn cho `slotAvailability`. (Lịch hẹn quá khứ cũ giữ ở Sheet archive trừ khi cần thống kê). |
| Sheet gid=116919464 (lịch nghỉ) | `clinicConfig/schedule.holidays` | Chuyển các ngày nghỉ tương lai sang map `holidays`. |
| `Medicines` | `medicines/{medId}` | Chuẩn hóa tên thuốc, đơn vị, liều mặc định, gắn `active: true`. |
| `Encounters` | `encounters/{newId}` | Lưu `legacyEncounterId`; ánh xạ `legacyPatientId -> newPatientId`; tạo `patientSnapshot`; chuẩn hóa `va` sang string. |
| `Refractions` | `refractions/{sameEncounterId}` | Khớp theo `Encounter_ID`; chuẩn hóa `lensType` (map đúng `Ortho_K`); tách số `sph/cyl/axis`. |
| `Prescriptions` (nhiều dòng/lượt) | `prescriptions/{sameEncounterId}` | Gom nhóm toàn bộ dòng thuốc cùng `Encounter_ID` thành 1 mảng `items[]` duy nhất. |

### Xử lý dữ liệu bẩn (Quy tắc: không đoán mù, xuất báo cáo ngoại lệ)
1. **VA đã bị Sheets biến thành ngày (`10/10` → Date):**
   - Kiểm tra trước locale của Sheet gốc để biết quy ước ngày/tháng.
   - Các ô đã thành Date mà khớp mẫu hiển nhiên (VD ngày/tháng có một vế là `10` và vế kia `1..10`) → khôi phục thành chuỗi `"X/10"` nhưng lưu kèm `legacyRawVa` và gắn cờ `dataQualityFlags: ['va_inferred_from_date']`.
   - Các trường hợp mơ hồ không chắc chắn → không tự bịa số, gán `"[Cần đối chiếu: <raw>]"` và ghi vào file `migration_exceptions.csv` để bác sĩ soát lại.
2. **`Patient_ID` cũ trùng nhau (trùng tên + DOB):**
   - Script kiểm tra trùng `(legacyPatientId)` đi kèm khác SĐT/địa chỉ/giám hộ → đẩy ra `migration_exceptions.csv` để tách thành 2 `patientId` mới riêng biệt trước khi chạy import chính thức.
3. **SĐT bẩn (mất số `0` đầu, dính khoảng trắng/dấu chấm, 2 SĐT trong 1 ô):**
   - Lọc ký tự không phải số; nếu 9 số bắt đầu bằng `3/5/7/8/9` thì bù `0` đầu; nếu 2 số thì đưa số chính vào `phone`, số phụ vào `secondaryPhone`; số sai định dạng ghi vào file ngoại lệ (không chặn import nhưng đánh dấu cần cập nhật lại khi BN quay lại).
4. **Bản ghi mồ côi (Encounter không có Patient, Prescription không có Encounter):**
   - Ghi chi tiết ra `migration_exceptions.csv` để xử lý thủ công trước ngày cắt; tuyệt đối không bỏ qua âm thầm.

### Tiêu chí kiểm chứng sau import
- **Khớp số lượng 100%:** Số bản ghi `patients`, `encounters`, `refractions`, `medicines` và số nhóm `prescriptions` trên Firestore khớp tuyệt đối số dòng hợp lệ trên Sheet gốc.
- **Toàn vẹn tham chiếu = 100%:** 0 bản ghi mồ côi giữa `encounters ↔ patients`, `refractions ↔ encounters`, `prescriptions ↔ encounters`.
- **Sạch dữ liệu VA:** 0 trường `va.*` nào có kiểu Date/Timestamp hoặc định dạng ISO date.
- **Kiểm tra mẫu (Spot-check):** Đối chiếu trực tiếp trên UI hệ mới ít nhất 20 hồ sơ tiêu biểu (gia đình trùng SĐT, trẻ <72 tháng, ca Ortho-K, ca có cả đơn thuốc + đơn kính, ca từng dính lỗi VA `10/10`, ca có lịch sử nhiều lần khám).

---

## 9. Kế hoạch cắt qua + rollback

### Thời điểm sống của hệ cũ
- Hệ cũ (Sheets + GAS + Blogger) tiếp tục phục vụ bình thường toàn bộ giai đoạn phát triển và thử nghiệm (UAT).
- Chỉ dừng ghi vào hệ cũ tại **cửa sổ đóng băng (Freeze Window)** ngay sau buổi khám cuối ngày trước giờ cắt (ví dụ 21:30 tối hoặc cuối ngày Chủ nhật).
- Sau cắt qua thành công **2–4 tuần ổn định**: khóa Sheet cũ sang chế độ **chỉ-đọc (Archive)**, gỡ 2 deployment GAS cũ (đóng triệt để các lỗ hổng P0 cũ), và thay 5 trang Blogger bằng trang chuyển hướng sang URL hệ mới.

### Chiến lược cắt: Thử nghiệm song song trên Staging → Cắt đồng bộ 7 module trong 1 nhịp
- Không cắt rời rạc từng module (vì Đặt lịch → Tiếp nhận → Khám → Khúc xạ → In QR → Tra cứu là một chuỗi liên kết dữ liệu).
- **Tuần trước cắt (UAT / Shadow Test):** Import snapshot dữ liệu lên project Firebase Staging; nhân viên và bác sĩ chạy thử đủ 7 module cuối buổi, test in trực tiếp trên máy in thật của phòng khám.
- **Đêm cắt qua (khoảng 1–2 giờ, không ảnh hưởng giờ khám):**
  1. Đóng băng Sheet cũ + xuất bản sao lưu `.xlsx` đóng dấu ngày.
  2. Chạy script migration lên Firebase Production + chạy bộ kiểm chứng tự động + spot-check.
  3. Kiểm tra lịch hẹn của 7 ngày sắp tới đã có mặt đủ trong `appointments` và `slotAvailability`.
  4. Cập nhật đường link đặt lịch/tra cứu công khai (Blogger, Zalo OA, Facebook) sang địa chỉ mới.
  5. *QR cũ BN đã in trước ngày cắt:* Trang tra cứu cũ hiển thị hướng dẫn liên hệ PK nếu cần xem lại, hoặc nhân viên tìm bằng `legacyEncounterId` trên hệ mới để cấp link QR mới trong 5 giây.

### Checklist nghiệm thu trước khi cắt (Go / No-Go)
- [ ] Bộ test tự động **Firestore Security Rules** đạt 100% trên Emulator (bao gồm toàn bộ ca phủ định: không login không đọc được hồ sơ, anonymous không list được `shareTokens`, không vượt 3 BN/slot, không đặt quá 7 ngày/ngày nghỉ, `staff` không sửa được đơn thuốc và `auditLogs`, tài khoản `active=false` bị chặn ngay).
- [ ] Test đồng thời đặt lịch: 10 yêu cầu cùng lúc vào 1 slot trống → đúng 3 thành công, 7 báo đầy.
- [ ] Test in thực tế trên máy in PK: đúng khổ giấy, không vỡ trang, không lỗi font tiếng Việt; quét QR trên iOS & Android mở được ngay; test thu hồi token khóa tức thì.
- [ ] Test chạy thử trên **cả 2 nơi deploy** (GitHub Pages và `dell5468` qua HTTPS).
- [ ] Chạy thử migration trên dữ liệu thật + xử lý xong toàn bộ danh sách `migration_exceptions.csv`.
- [ ] Cron backup tự động trên `dell5468` đã chạy thành công và thử đọc lại file backup.
- [ ] Script **Emergency Export (Delta Rollback)** đã được viết sẵn và test trước.

### Kế hoạch Rollback (< 15 phút nếu sự cố nghiêm trọng sau cắt)
- **Kích hoạt khi:** Lỗi chặn quy trình khám/in đơn, mất đồng bộ dữ liệu nghiêm trọng, hoặc sự cố cloud kéo dài trong giờ khám.
- **Các bước:**
  1. Chuyển hệ mới sang chế độ thông báo bảo trì / ngừng nhập liệu.
  2. Khôi phục lại link hệ cũ GAS/Blogger (chưa bị xóa trong 2–4 tuần đầu) để tiếp tục khám ngay.
  3. **Xử lý dữ liệu đã ghi mới trong thời gian chạy hệ mới:** Chạy script `export-delta-to-csv` trên `dell5468` lọc tất cả `patients / appointments / encounters / refractions / prescriptions` có `createdAt >= thời_điểm_cắt` xuất đúng cấu trúc cột của Sheet cũ → dán nối đuôi vào Sheet cũ (nếu chạy vài tiếng đến 1–2 ngày chỉ khoảng 10–60 lượt khám, đối soát tay dễ dàng, không mất hồ sơ BN nào).

---

## 10. Rủi ro + chi phí

### Ước tính chi phí & Quota Firebase Spark (Miễn phí)
Giả định quy mô PK mắt tư: **30–50 lượt khám/ngày** (~1.200 lượt/tháng), **100 lượt đặt lịch & tra cứu/ngày**, **2–4 nhân viên**.

| Tài nguyên | Hạn mức Spark miễn phí | Ước tính sử dụng thực tế | Tỷ lệ dùng |
|---|---|---|---|
| Firestore Storage | 1 GiB | ~15 KB/lượt khám → ~200 MB/năm | ~20%/năm (đủ 4–5 năm, dọn token cũ dùng >10 năm) |
| Firestore Reads | 50.000 / ngày | ~2.500 – 4.500 / ngày | ~5–9% |
| Firestore Writes | 20.000 / ngày | ~600 – 1.000 / ngày | ~3–5% |
| Firestore Deletes | 20.000 / ngày | < 50 / ngày (dọn token hết hạn) | < 0.3% |
| Firebase Auth | 50.000 MAU / tháng | < 3.000 / tháng (gồm anonymous) | < 6% |
| App Check (reCAPTCHA v3) | 10.000 assessments / tháng | ~1.500 – 3.000 / tháng (chỉ gọi ở đặt lịch) | ~15–30% |
| Hosting (GitHub Pages + dell5468) | Miễn phí (100 GB/tháng) | < 1 GB/tháng | < 1% |

→ **Tổng chi phí ước tính: $0/tháng**, dư địa an toàn gấp ~10 lần quy mô hiện tại. *(Lưu ý: chỉ gọi App Check ở các thao tác cần thiết và tuyệt đối không bật SMS Phone Auth vì có phí theo tin nhắn tại Việt Nam).*

### Rủi ro bảo mật & pháp lý dữ liệu y tế
- **Pháp lý (Nghị định 13/2023/NĐ-CP):** Hồ sơ khám bệnh là **dữ liệu cá nhân nhạy cảm**. Chọn region Firestore gần nhất (`asia-southeast1` — Singapore), bổ sung hộp kiểm đồng ý xử lý dữ liệu khi bệnh nhân đặt lịch, hạn chế thu thập thông tin thừa (không lưu CCCD nếu không cần).
- **Lộ QR vật lý:** Bất kỳ ai cầm tờ giấy đơn đều quét được QR trong 30 ngày — chấp nhận được ở mức tương đương tờ đơn giấy và đã có cơ chế tự hết hạn + thu hồi tức thì.
- **An toàn thiết bị nội bộ:** Mất máy tính chưa khóa hoặc dùng mật khẩu yếu là rủi ro lớn hơn tấn công mạng; bắt buộc bật khóa màn hình hệ điều hành, session tự đăng xuất, và 2FA cho tài khoản bác sĩ/admin.

### Rủi ro phụ thuộc Google (Vendor Lock-in)
- Phụ thuộc chính sách Free Tier và quy tắc truy vấn của Firestore.
- **Giảm thiểu:** Toàn bộ truy cập DB đi qua lớp `repositories/` tách biệt + **cron backup JSON hàng đêm về `dell5468` (lưu trong `restic`)**. Dữ liệu luôn thuộc quyền kiểm soát vật lý của bác sĩ; nếu cần rời Firebase sau này có thể chuyển sang Postgres/Supabase/PocketBase trên `dell5468` mà không mất dữ liệu và không phải viết lại giao diện.

### Rủi ro lớn nhất của thiết kế này
- **Rủi ro #1 — Lỗi cấu hình Firestore Security Rules:** Vì không có backend server riêng, **Firestore Security Rules là bức tường bảo mật duy nhất** bảo vệ toàn bộ dữ liệu bệnh án. Chỉ một lỗi nhỏ trong Rules (nhầm `read` với `get` trên `shareTokens`, hoặc quên chặn user tự nâng `role`) sẽ gây lộ hoặc hỏng dữ liệu nghiêm trọng. **Biện pháp bắt buộc:** Mọi thay đổi Rules phải đi kèm bộ test tự động trên Firestore Emulator chạy trong CI, và Muse bắt buộc kiểm chứng kết quả test Rules trước mỗi lần deploy.
- **Rủi ro #2 — Mất internet kéo dài trong giờ khám:** Làm gián đoạn đồng bộ thời gian thực giữa các máy trong PK. **Biện pháp:** Có sẵn phương án dự phòng phát 4G hotspot điện thoại (tốn rất ít dung lượng).

---

## 11. Cần quyết

Trước khi OpenCode bắt đầu viết code, bác sĩ / Muse cần chốt **7 điểm** sau:

1. **Gói Firebase (Spark thuần vs Blaze $0):** Xác nhận chốt **100% Spark (0 Cloud Functions, không cần gắn thẻ)** theo thiết kế trên hay sẵn sàng bật Blaze (có budget alert) để mở đường cho Function về sau?
2. **Vá khẩn cấp P0 hệ cũ trong thời gian build hệ mới:** Có dành 0.5–1 ngày vá nhanh các lỗi P0 đang chảy máu trên hệ cũ (ít nhất sửa link `mcauvong`, modal trùng SĐT, và chặn chia sẻ `ANYONE_WITH_LINK` cho PDF mới) hay chấp nhận giữ nguyên hệ cũ trong 4–6 tuần chờ cắt qua?
3. **Phạm vi migrate dữ liệu cũ:** Migrate **toàn bộ lịch sử** trong Google Sheet (khuyến nghị nếu tổng số dòng < 50.000 để xem Old Rx liền mạch) hay chỉ migrate bệnh nhân khám trong 1–2 năm gần nhất?
4. **Chính sách QR tra cứu cho bệnh nhân:** Chốt thời hạn mặc định là **30 ngày** (hay 60/90 ngày)? Khi quét QR trên đơn mới, bệnh nhân xem **chỉ lượt khám đó** hay xem kèm **lịch sử các lần khám trước** của riêng mình?
5. **Tên miền & HTTPS:** Dùng tên miền riêng (ví dụ `app.matcauvong.com` trên GitHub Pages và 1 subdomain/Tailscale HTTPS nội bộ cho `dell5468`) hay dùng đường dẫn mặc định `github.io`? (Ảnh hưởng trực tiếp tới cấu hình Firebase Auth Authorized Domains và URL in trong mã QR).
6. **Cơ cấu phân quyền thực tế:** Ở v1 chỉ cần **2 nhóm quyền** (`doctor/admin` và `staff` chung cho tiếp đón + đo khúc xạ) hay cần tách riêng quyền `optometrist` (KTV khúc xạ)?
7. **Khổ giấy in chuẩn tại phòng khám:** Máy in hiện tại in Bệnh án, Đơn thuốc và Đơn kính trên khổ **A5 hay A4** (hay mỗi loại 1 khổ khác nhau) để dựng mẫu CSS `@page` chuẩn ngay từ đầu?

---

# PHẦN B — Bản sửa delta theo dữ liệu thật + quyết định mới (lượt 2)

Dưới đây là phần **DELTA** cập nhật cho bản thiết kế kiến trúc Firebase của Phòng khám Mắt Cầu Vồng, căn cứ trên dữ liệu thực tế tại phụ lục [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L125-L137) và 3 quyết định mới (tách project Firebase, single-operator, offline).

---

## 1. Schema Firestore — sửa theo thực tế

- **`patients` (xử lý 5 cột bị thiếu trên Sheet):**
  - **Không bỏ, mà giữ lại dưới dạng trường tùy chọn (`nullable`)** trong schema mới, vì nghiệp vụ PK mắt (đặc biệt bệnh nhi + in đơn/bệnh án) thực sự cần: `nationalId`, `address`, `guardian` (gom `name`, `phone`, `relation` thay cho `Parent_Name`/`Parent_Phone`), và `medicalHistory`.
  - Đổi `Phone_Hash` thành `phone` (SĐT chuẩn hóa, bảo vệ bằng Security Rules — không đặt tên gây hiểu lầm là đã hash).
  - Bỏ quy tắc sinh `Patient_ID` theo `TEN-YYYYMMDD` (tránh trùng sinh đôi và lộ DOB); dùng **Firestore auto-ID** làm `patientId`, giữ thêm `legacyPatientId` (optional) để đối chiếu dữ liệu cũ.
  - `Chief_Complaint` trên Sheet vốn nằm ở `Patients` sẽ chuyển thành trường chính của **`encounters`** (mỗi lần khám có lý do khác nhau); trên `patients` chỉ giữ `legacyChiefComplaint` nếu cần lưu vết import.

- **`appointments` ↔ `patients` ↔ `encounters` (xử lý thiếu `Patient_ID` và `Appointment_ID` là timestamp):**
  - `appointments/{appointmentId}` dùng **Firestore auto-ID**; tách riêng `createdAt` (Timestamp), tuyệt đối không dùng timestamp làm ID.
  - Khách đặt lịch online chưa xác thực và 1 SĐT có thể dùng chung cho cả gia đình nên tại lúc đặt lịch **`patientId` để `null`**, chỉ lưu `guestName`, `guestPhone`, `scheduledDate` (`YYYY-MM-DD`), `scheduledSlot`, `status` (`booked | checked_in | completed | cancelled | no_show`), `encounterId` (`null`), `notes`.
  - **Liên kết diễn ra ở bước Tiếp nhận (Check-in):** khi BN tới phòng khám, hệ thống gợi ý hồ sơ cũ theo `guestPhone` (bác sĩ chọn đúng thành viên trong gia đình hoặc tạo `patient` mới). Một thao tác xác nhận ghi đồng bộ: gán `appointments.patientId`, tạo `encounters/{encounterId}` có `patientId` + `appointmentId` (nullable cho khách walk-in), và ghi ngược `appointments.encounterId` + `status = checked_in`.

- **`Inventory_Optical` & `Transactions`:**
  - **Chưa đưa vào schema triển khai ở Phase 1** (không tạo collection/rules/index/UI trong đợt đầu vì dữ liệu hiện bằng 0). Chỉ giữ sẵn các **khóa ngoại chuẩn hóa** trên `refractions` (`refractionId`, `patientId`, `encounterId`, enum `lensType`) làm điểm nối cho Phase 2 (chi tiết ở Mục 4).

---

## 2. Migration — dữ liệu thật chỉ 8 BN / 10 encounter

- **Thay đổi kế hoạch so với bản trước:**
  - Tổng dữ liệu rất nhỏ (8 BN, 10 encounter, 8 appointment, 7 refraction, 2 prescription, 61 thuốc; kho/giao dịch = 0 dòng) → **bỏ hoàn toàn giai đoạn dual-write 1–2 tuần và bỏ Phase 1 refactor GAS kéo dài**.
  - Chuyển sang **cutover 1 lần trong 1 buổi**: backup toàn bộ Sheet (`.xlsx` + bản sao Drive) → đóng băng ghi Sheet cũ → chạy script import 1 lần qua Admin SDK (lọc bỏ bản ghi test nếu có) → chuyển sang app mới → giữ Sheet cũ làm archive chỉ đọc.
  - `Medicines` (61 dòng) import đầy đủ và rà chuẩn hóa để kê đơn ngay; `Inventory_Optical` và `Transactions` (0 dòng) bỏ qua.

- **Xử lý dữ liệu bẩn / bị mất:**
  - **Địa chỉ, CCCD, tên/SĐT người giám hộ, `Medical_History`:** **KHÔNG KHÔI PHỤC ĐƯỢC** từ Sheet (do `indexOf = -1` nên dữ liệu chưa từng được ghi). Khi import set `null` và đánh dấu hồ sơ thiếu thông tin hành chính để bác sĩ bổ sung dần khi BN tái khám (chỉ phục hồi được nếu bác sĩ có lưu rời ngoài Sheet/PDF cũ và nhập tay).
  - **Thị lực (VA) bị Sheets auto-format thành ngày** (trong 10 encounter / 7 refraction): số lượng ít nên **rà tay 100%** khi import; dòng nào không đối chiếu được với PDF/sổ cũ thì gắn cờ `vaUnverified` thay vì suy đoán; trong Firestore lưu VA dạng chuỗi chuẩn hóa hoặc cấu trúc số tách tử/mẫu để không bao giờ bị parse thành ngày.
  - **1 Encounter đang ở trạng thái `Examining`:** xác nhận với bác sĩ trước cutover là ca test hay ca đã xong để chốt trạng thái.

- **Mapping `Appointment_ID` (timestamp) sang ID mới:**
  - Cấp Firestore auto-ID mới cho từng dòng; parse chuỗi timestamp ở cột A (theo `Asia/Ho_Chi_Minh`) vào `createdAt` và lưu chuỗi gốc vào `legacyAppointmentTimestamp`.
  - Với 8 dòng appointment, đối chiếu thủ công `(Phone, Patient_Name)` với 8 BN hiện có để gán `patientId` nếu đã khám, còn lại để `patientId = null`.

- **Kiểm chứng sau import:**
  - Với tổng chưa tới 100 bản ghi, **đối chiếu 100% (không lấy mẫu)**: kiểm tra số lượng từng collection, kiểm tra toàn vẹn khóa ngoại (`encounter → patient`, `refraction/prescription → encounter`), kiểm tra mắt 100% thông số lâm sàng/kính (DOB, SĐT, VA, SPH/CYL/AXIS) so với file `.xlsx` backup, và test mở/in thử PDF cho 1 hồ sơ cũ để đảm bảo không lỗi `null` ở 5 trường mới.

---

## 3. Lỗi `isClosed` sai cột

- **Nguyên tắc tránh lỗi triệt để:** bỏ hoàn toàn kiểu bảng matrix phụ thuộc vị trí cột và so khớp chuỗi tự do `"Phòng khám nghỉ"`; tách cấu hình lịch làm việc thành dữ liệu có kiểu tường minh (`boolean` / `enum`) và khóa theo ngày ISO.

- **Cấu trúc trong Firestore:**
  - `clinic_config/schedule`: lịch mở cửa chuẩn theo thứ trong tuần (`dayOfWeek 0..6`), độ dài slot (`30` phút), giới hạn `maxPatientsPerSlot` (`3`), số ngày cho đặt trước (`7`), `timezone: "Asia/Ho_Chi_Minh"`.
  - `schedule_overrides/{YYYY-MM-DD}` (Doc ID là chính ngày ISO, truy xuất O(1)):
    - `isClosed` (`boolean` — nguồn sự thật duy nhất cho nghỉ cả ngày)
    - `closedSlots` (mảng khung giờ nghỉ cục bộ, ví dụ chỉ nghỉ sáng T7)
    - `customSlots` / `maxPatientsPerSlot` (tùy chọn mở thêm hoặc đổi giới hạn riêng ngày đó)
    - `reason` (chuỗi hiển thị cho khách, ví dụ `"Phòng khám nghỉ lễ"` — **chỉ để hiển thị, logic không đọc trường này**)
    - `updatedAt`, `updatedBy`
  - `slot_counters/{YYYY-MM-DD_HHmm}`: đếm số lịch đã đặt cho từng slot, cập nhật trong transaction.

- **Chống đặt vào ngày nghỉ ở tầng server:** hàm/transaction đặt lịch bắt buộc đọc lại `schedule_overrides/{date}` phía server và từ chối nếu `isClosed == true` hoặc slot nằm trong `closedSlots`, không tin dữ liệu từ client. Khi bác sĩ bật `isClosed = true` trên ngày đã có khách đặt, UI cảnh báo danh sách khách bị ảnh hưởng để bác sĩ chủ động liên hệ đổi lịch.

- **Ai được sửa lịch nghỉ:** chỉ tài khoản **staff (bác sĩ)** được ghi `clinic_config/*` và `schedule_overrides/*` (ép cứng trong Firestore Rules). Khách công khai chỉ đọc được danh sách slot khả dụng.

---

## 4. Module kho / bán hàng (`Inventory_Optical` + `Transactions`)

- **QUYẾT ĐỊNH: ĐỂ PHASE SAU (Phase 2 — Optical Retail & Inventory), KHÔNG làm trong Phase 1.**
- **Lý do:**
  1. Cả 2 bảng hiện đều **0 dòng** và chưa có dòng code nào sử dụng — chưa có quy trình nhập/xuất kính thực tế đã kiểm chứng.
  2. Nghiệp vụ bán kính thực tế phức tạp hơn schema 8 cột hiện có (1 đơn kính thường gồm 1 gọng + 2 mắt tròng đặt theo độ, có đặt cọc – hẹn lấy – thanh toán phần còn lại, đổi trả, kiểm kê tồn kho). Làm ngay sẽ tăng gần gấp đôi khối lượng xây dựng và gánh nặng nhập liệu cho **1 bác sĩ chạy một mình**, làm chậm mục tiêu khẩn cấp là thay thế hệ GAS có nhiều lỗi P0.

- **Chỗ mở rộng (Extension Points) chừa sẵn trong Phase 1 để gắn Phase 2 không phải đập đi làm lại:**
  - **Khóa ngoại đơn kính bất biến:** mỗi bản ghi `refractions/{refractionId}` có ID ổn định, gắn rõ `patientId`, `encounterId`, `recordType` (`old_rx | objective | final_rx`), và chuẩn hóa đầy đủ enum `lensType` (bổ sung `Ortho_K`, `Myopia_Control`, `Contact_Lens`, `Progressive`... để vá thiếu sót `Ortho_K` ở hệ cũ).
  - **Tách rạch ròi dữ liệu lâm sàng vs thương mại:** không nhét giá tiền, mã SKU hay trạng thái thanh toán vào `refractions` hoặc `encounters`. Khi làm Phase 2 sẽ bổ sung các collection độc lập (`optical_products`, `stock_movements` để truy vết nhập–xuất thay vì sửa tay số tồn, và `optical_orders` chứa mảng nhiều dòng sản phẩm — khắc phục hạn chế chỉ có 1 `SKU_ID` trên mỗi dòng `Transactions` cũ — liên kết về `linkedRefractionId`).
  - **UI & Security Rules tách theo module:** cấu trúc route và rules tách riêng từng nghiệp vụ; ở màn hình Khúc xạ chừa sẵn vị trí nút hành động để Phase 2 gắn luồng `"Tạo đơn kính từ Final Rx"` mà không đổi cấu trúc EMR.

---

## 5. Các điểm khác trong thiết kế cũ cần sửa theo dữ liệu thật

- **Bỏ nhầm lẫn ở `getBookedList`:** bảng cũ trên gid `116919464` thực chất đọc lịch BS khám và hard-code tối đa 8 dòng (`A1:D9`) → hệ mới tách hẳn 2 màn hình: *Quản lý lịch làm việc/ngày nghỉ* và *Danh sách lịch hẹn theo ngày* (không giới hạn dòng).
- **Chuẩn hóa Timezone sang `Asia/Ho_Chi_Minh`:** thay vì `Asia/Bangkok` ở Sheet cũ; mọi ngày thuần (`dob`, `scheduledDate`, `overrideDate`) lưu chuỗi `YYYY-MM-DD`, chỉ thời điểm sự kiện mới dùng Firestore `Timestamp`.
- **Chuyển cơ chế xuất PDF sang phía Client (Browser Print / Client-side PDF + QR local):** thay cho Google Docs template + Drive `ANYONE_WITH_LINK` + `api.qrserver.com` ở thiết kế cũ; giải quyết đồng thời 3 vấn đề: không lộ link Drive vĩnh viễn, không gửi `Encounter_ID` cho bên thứ ba, và **in được cả khi mất mạng**. **[LỖI THỜI 6/12/2026: online-only — mất mạng là dừng khám, không in.]**
- **Bỏ lưu ngữ cảnh bệnh nhân trong `localStorage`:** thay bằng URL route (`/clinic/encounters/:encounterId`) để không bao giờ mở nhầm BN cũ.

---

## 6. Cần quyết

1. **Cổng tra cứu bệnh nhân (Patient Portal):** Bỏ hẳn cơ chế `SĐT + năm sinh`, bác sĩ chọn **(A) In mã QR kèm token ngẫu nhiên có hạn dùng (ví dụ 30–90 ngày) cho từng lượt khám** hay **(B) Tạm bỏ trang tra cứu online ở Phase 1** (bệnh nhân dùng đơn in/ảnh chụp)?
2. **Làm sạch 8 BN / 10 encounter trước cutover:** Bản ghi nào là dữ liệu test cần loại bỏ, ca `Examining` còn dở xử lý thế nào, và các dòng VA bị Sheets đổi sang ngày bác sĩ có PDF/sổ cũ để đối chiếu sửa tay không?
3. **Xác nhận giả định Offline ở Mục 9:** Thực tế tại phòng khám chỉ rớt mạng ngắn (vài phút–vài giờ, có 4G dự phòng) để dùng phương án mặc định **Firestore Offline Persistence**, hay có nhu cầu làm việc hoàn toàn không có internet nhiều ngày liên tiếp?
4. **Domain triển khai:** Bác sĩ chốt subdomain cho hệ EMR mới (ví dụ `pk.matcauvong.com` hoặc `emr.matcauvong.com`) để cấu hình Firebase Hosting và giới hạn API Key.

---

## 7. Project Firebase tách riêng

- **Định danh & Region project mới:**
  - Display name: `PK Mat Cau Vong EMR`
  - Project ID đề xuất (tuân thủ quy tắc Firebase: 6–30 ký tự, `a-z`, `0-9`, `-`, duy nhất toàn cầu): `pk-matcauvong-emr` (dự phòng: `matcauvong-clinic-prod`). Môi trường dev/test dùng **Firebase Emulator Suite** ở local (hoặc thêm `pk-matcauvong-emr-dev` nếu cần staging online).
  - Region Firestore & Cloud Functions: **`asia-southeast1` (Singapore)** — chốt cố định khi khởi tạo để tối ưu độ trễ từ Việt Nam.

- **Tách biệt hoàn toàn 4 dịch vụ cốt lõi:**
  - **Auth:** User pool riêng, tách hẳn khỏi tài khoản người dùng `app.matcauvong.com`.
  - **Firestore:** Database, Security Rules, Indexes và chính sách backup riêng cho dữ liệu y tế (PII/PHI).
  - **Hosting:** Site và custom subdomain riêng (ví dụ `pk.matcauvong.com`).
  - **Storage** (nếu dùng sau này): Bucket và rules riêng.

- **Quản lý Config & Secret:**
  - **Tuyệt đối không tái dùng** `apiKey`, `projectId`, `authDomain`, `appId`... của `app.matcauvong.com`.
  - Web config của project PK mới nạp qua biến môi trường (`.env.local` / CI secrets), chỉ commit `.env.example`, không commit `.env` hay Service Account key; giới hạn HTTP referrer cho API key theo domain PK và bật **Firebase App Check** cho endpoint đặt lịch công khai. Service Account key dùng cho script migration xóa/thu hồi ngay sau cutover.

- **Được chia sẻ vs Tuyệt đối không chia sẻ:**
  - *Được chia sẻ:* tài khoản Google quản trị (Owner), tên miền gốc `matcauvong.com` ở tầng DNS (mỗi project 1 subdomain riêng), và tùy chọn cùng Google Cloud Billing Account (nếu dùng chung thẻ nhưng bắt buộc đặt **Budget Alert riêng** cho Project ID của PK; giai đoạn đầu tối ưu chạy trong hạn mức miễn phí nếu chưa cần Blaze).
  - *Tuyệt đối KHÔNG chia sẻ:* **Git repository** (khuyến nghị tách repo riêng để tránh nhầm `.firebaserc` hoặc deploy đè lên `app.matcauvong.com`), Firebase config/secrets, Auth session/claims, Firestore DB, Storage bucket, và dữ liệu bệnh nhân.

---

## 8. Single-operator

- **Auth & Phân quyền tinh gọn:**
  - **1 tài khoản Staff duy nhất** cho bác sĩ (**Email + Password thuần**, mật khẩu ≥16 ký tự + App Lock Overlay 30 phút; KHÔNG Google Sign-In — user chốt 6/12/2026), **tắt hoàn toàn tự đăng ký (Self Sign-up)**.
  - Vẫn tách rạch ròi 3 vùng truy cập:
    1. **Công khai đặt lịch (`/dat-lich`):** không cần đăng nhập, chỉ đọc slot mở và gửi yêu cầu đặt lịch (qua endpoint có rate-limit/App Check), không đọc được dữ liệu BN hay danh sách khách khác.
    2. **Tra cứu BN (`/tra-cuu`, nếu giữ):** chỉ truy cập đúng 1 lượt khám qua token ngẫu nhiên 256-bit có thời hạn, không đọc trực tiếp collection EMR.
    3. **Không gian làm việc bác sĩ (`/clinic/*`):** bắt buộc đăng nhập Staff với Custom Claim (`staff: true`).

- **Luồng làm việc 1 người liền mạch (`Unified Visit Workspace`):**
  - **Màn hình "Hôm nay":** danh sách lịch hẹn theo ngày + nút *"Tiếp nhận trực tiếp (Walk-in)"* + thanh tìm BN nhanh.
  - Bấm vào 1 lịch hẹn hoặc BN → mở **1 màn hình lượt khám duy nhất** gồm các khối/tab liền mạch: *Hành chính BN* → *Khám lâm sàng & Kê đơn* → *Đo khúc xạ* → *In đơn/phiếu*.
  - Rút gọn vòng đời encounter còn **`in_progress` → `completed`** (và `cancelled`), bỏ bước chuyển ca trung gian.

- **Chừa chỗ mở rộng cho nhiều nhân sự sau này:**
  - Tạo sẵn collection `staff_users/{uid}` (`role: "owner"`, `active: true`) và gắn Custom Claims `{ staff: true, role: "owner" }`.
  - Mọi bản ghi lâm sàng/lịch nghỉ đều lưu sẵn `createdBy` / `updatedBy` (`uid`).
  - Viết Firestore Rules qua hàm helper (`isStaff()`, `hasRole(...)`). Khi có thêm lễ tân/KTV khúc xạ sau này chỉ cần thêm user với `role` mới và siết helper trong Rules + bật lại filter hàng đợi — **không phải sửa schema hay đập lại app**.

- **Những gì ở thiết kế đầu trở nên THỪA / CẦN BỎ:**
  - Bỏ ma trận phân quyền RBAC nhiều vai và màn hình quản trị nhân sự ở Phase 1.
  - Bỏ 3 trang UI rời (`Tiếp đón`, `Khám`, `Khúc xạ`) và cơ chế hàng đợi bàn giao (`Waiting` → `Examining` → `Waiting_Refraction`, đồng bộ `loadWaitingQueue` giữa các phòng).
  - Bỏ cơ chế khóa bi quan (pessimistic locking) chống nhiều nhân viên sửa trùng 1 bệnh án cùng lúc.
  - Bỏ module Audit Log phức tạp để truy trách nhiệm đa nhân sự (chỉ giữ `createdAt / updatedAt / updatedBy`).

---

## 9. Offline khi mất mạng

> **LỖI THỜI từ 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám.** Mục này giữ làm lịch sử so sánh 3 phương án; quyết định hiện hành là Online-only (cột 3), không dùng Firestore Offline Persistence, không hàng đợi ghi offline, không in QR offline.

### So sánh 3 phương án

| Tiêu chí | 1. Firestore Offline Persistence (+ PWA) | 2. Local-first (IndexedDB tự quản + sync engine) | 3. Online-only |
|---|---|---|---|
| **Độ phức tạp** | Thấp–Trung bình (dùng sẵn SDK + SW cache app shell) | Rất cao (tự viết queue, conflict, retry, migration) | Thấp nhất |
| **Rủi ro mất / xung đột dữ liệu** | Thấp với 1 người dùng (chỉ rủi ro nếu xóa cache trình duyệt trước khi sync) | Cao nếu tự viết sync engine không hoàn hảo | Rủi ro mất nội dung đang nhập khi rớt mạng giữa ca |
| **Chi phí** | $0 thêm | Chi phí dev & bảo trì rất cao | $0 |
| **Trải nghiệm khi mất mạng** | Tốt cho sự cố ngắn–vài giờ: vẫn khám, đo kính, in đơn bình thường | Tốt nhất (chạy nhiều ngày không mạng), nhưng thừa quy mô | Kém: rớt mạng là gián đoạn ca khám ngay |

### Đề xuất mặc định & Giả định
- **Chọn mặc định: Phương án 1 — Firestore Offline Persistence (Multi-tab IndexedDB cache) + PWA App Shell tối giản cho `/clinic` + In PDF phía client.**
- **Giả định tường minh:** phòng khám có internet thường trực (Wi-Fi + 4G điện thoại dự phòng); sự cố mất mạng chỉ kéo dài từ vài phút đến một buổi khám; bác sĩ dùng 1–2 thiết bị cá nhân tin cậy và mở app đăng nhập đầu buổi lúc còn mạng. *(Nếu thực tế phòng khám thường xuyên không có internet nhiều ngày liên tục, phương án Firebase không còn tối ưu — phải chuyển sang tự host LAN.)*

### Chi tiết từng điểm kỹ thuật

- **Khám lâm sàng / khúc xạ tiếp tục offline tới đâu?**
  - **Tiếp tục được trọn vẹn ca khám:** khi mở app đầu buổi lúc có mạng, ứng dụng chủ động **prefetch** danh mục 61 thuốc, lịch hẹn hôm nay/ngày mai và hồ sơ các BN có hẹn (với quy mô còn nhỏ có thể prefetch toàn bộ danh sách tóm tắt BN). Khi mất mạng, bác sĩ vẫn tạo BN walk-in, mở encounter, ghi khám lâm sàng, kê đơn thuốc, đo khúc xạ và lưu vào cache local bình thường; chỉ không tra được hồ sơ BN vãng lai chưa từng được cache.
- **Đặt lịch có cho offline không (chống double-booking)?**
  - **KHÔNG.** Firestore `runTransaction` bắt buộc online; nếu cho đặt slot offline sẽ chắc chắn sinh rủi ro double-booking và đặt nhầm ngày nghỉ.
  - Trang khách đặt lịch (`/dat-lich`) chạy **online-only**. Trong workspace bác sĩ khi mất mạng: **tạm khóa chức năng đặt slot hẹn mới** (hiện cảnh báo ngoại tuyến); với khách đang có mặt tại phòng khám thì dùng nút **"Tiếp nhận trực tiếp (Walk-in)"** tạo thẳng `encounter` không đụng `slot_counters`.
- **Auth / token hết hạn khi offline:**
  - ID Token sống 1 giờ; trong lúc mất mạng, phiên đang mở vẫn đọc/ghi local cache bình thường và giữ các ghi nhận chờ đồng bộ trong IndexedDB. Khi có mạng lại, SDK tự dùng Refresh Token làm mới phiên và đẩy dữ liệu lên.
  - **Rủi ro:** không thể đăng nhập mới khi đang mất mạng, và nếu đăng xuất/xóa trình duyệt lúc còn `pendingWrites` sẽ mất dữ liệu chưa sync. Giải pháp: thanh trạng thái luôn báo rõ `"Ngoại tuyến — N thay đổi chưa đồng bộ"`, khóa/cảnh báo mạnh nút Đăng xuất khi còn pending writes, và nếu có mạng lại mà hết phiên thì bật hộp thoại đăng nhập lại tại chỗ (re-auth) không xóa IndexedDB.
- **PWA / Service Worker có cần không?**
  - **Cần**, ở mức **App Shell precaching** (chỉ cache file tĩnh HTML/JS/CSS/font/thư viện in) để nếu bác sĩ lỡ bấm reload (`F5`) lúc mất mạng thì app vẫn mở lên được. **Tuyệt đối không** cache dữ liệu bệnh nhân trong Service Worker Cache Storage (dữ liệu chỉ đi qua IndexedDB của Firestore).
- **Bảo mật PII bệnh nhân trong IndexedDB:**
  - IndexedDB của Firestore không tự mã hóa tầng ứng dụng; **không khuyến nghị tự mã hóa thủ công từng trường** (vì phá vỡ query/index của Firestore).
  - Bảo vệ bằng 3 lớp thực tế cho single-operator: (1) chỉ dùng trên thiết bị riêng của bác sĩ có mật khẩu HĐH + mã hóa ổ cứng (BitLocker/FileVault/LUKS) + tự khóa màn hình; (2) tự động khóa giao diện app (idle lock) khi không thao tác; (3) gọi xóa sạch IndexedDB (`clearIndexedDbPersistence`) khi bác sĩ chủ động **Đăng xuất** (sau khi đã đồng bộ xong).
- **Sync lại khi có mạng & xử lý xung đột:**
  - SDK tự đẩy hàng đợi ghi theo thứ tự (FIFO) khi có mạng trở lại; UI hiển thị rõ trạng thái `Online` / `Đang đồng bộ` / `Ngoại tuyến (N thay đổi)`.
  - Với single-operator hầu như không có xung đột. Để tránh ghi đè nếu lỡ sửa trên 2 thiết bị: luôn dùng cập nhật từng trường (`updateDoc` / merge), tách `refractions` và `prescriptions` khỏi `encounters`, bật `persistentMultipleTabManager` để nhiều tab trên cùng 1 máy dùng chung cache nhất quán.
- **In PDF offline được không?**
  - **Được 100%** nhờ chuyển sang in phía client (`@media print` / client-side PDF + tạo mã QR cục bộ không gọi API ngoài), in thẳng ra máy in USB/LAN của phòng khám. Nếu đơn in có mã QR tra cứu online: tạo sẵn `lookupToken` ngẫu nhiên 256-bit bằng Web Crypto phía client để gắn vào bản ghi chờ sync (QR sẽ mở được ngay sau khi máy có mạng và đồng bộ xong), hoặc ẩn QR khi in ở trạng thái offline. **[LỖI THỜI 6/12/2026: online-only — mất mạng là dừng khám, không in.]**

### Danh sách tường minh — Cái gì KHÔNG làm offline
1. Đặt lịch hẹn theo slot (cả trang khách `/dat-lich` lẫn đặt slot từ phía bác sĩ).
2. Chỉnh sửa cấu hình lịch làm việc (`clinic_config/schedule`) và bật/tắt ngày nghỉ (`schedule_overrides`).
3. Đăng nhập mới lần đầu, đổi mật khẩu/MFA, hoặc đăng xuất khi còn thay đổi chưa đồng bộ.
4. Cổng tra cứu bệnh nhân công khai và tạo/thu hồi link chia sẻ từ server.
5. Tải lên/tải xuống tệp đính kèm trên Cloud Storage (ảnh khám, OCT nếu có sau này) và gửi thông báo ra ngoài (Zalo/Email/SMS).
6. Tìm kiếm toàn cục trên những hồ sơ bệnh nhân chưa từng được tải vào cache thiết bị.
7. Chạy công cụ backup / export toàn bộ cơ sở dữ liệu.

---

## Quyết định chốt 8 ý (user chốt 6/12/2026, sau tư vấn tradeoff — thắng mọi điểm mở trong §11 Phần A và §6 Phần B)
1. **Spark thuần** — 100%, 0 Cloud Function, không gắn thẻ.
2. **Vá hẹp hệ cũ** — nửa buổi: sửa link `mcauvong`, modal trùng SĐT, `isClosed` sai cột. Lỗi bảo mật chấp nhận rủi ro có ý thức nếu cắt qua trong 2 tuần; quá 2 tuần thì vá token.
3. **Migrate toàn bộ lịch sử.**
4. **QR mặc định 30 ngày, xem lượt đó + lịch sử tóm tắt** (ngày, chẩn đoán, Final Rx các lần trước). Đơn kính được chọn kéo dài tới 90 ngày khi in.
5. **Subdomain `pk.matcauvong.com`.**
6. **Khổ giấy A4 cho tất cả** — đỡ đảo giấy, đỡ mất thời gian; còn không gian bổ sung thông tin khám khúc xạ.
7. **Giữ cổng tra cứu ở Phase 1, bản tối thiểu** (chỉ đọc, không đăng nhập, token có hạn).
8. **Migrate giữ cả, kể cả bệnh nhân test** — 8 BN / 10 encounter, gồm ca test trên bản thân và ca Examining dở sáng 6/12. Không loại bản ghi nào.
- Project Firebase tách riêng, không chung với app thị lực (user hỏi lại 6/12, giữ tách).
