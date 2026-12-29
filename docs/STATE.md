# STATE — PK Mắt Cầu Vồng EMR

Cập nhật: 2026-12-08 11:21 UTC (refraction-fix-005)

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
    `staff:true` (khớp `isStaff()`), phiên bền bằng IndexedDB + localStorage;
    tự khóa bằng App Lock Overlay sau 30 phút (giữ phiên Auth), mở khóa chỉ khi
    online; mật khẩu staff ≥16 ký tự. Có script
    `npm run seed:emulator` tạo tài khoản + claim `{staff:true, role:"owner"}`
    trên Auth Emulator (batchCreate với `Bearer owner`).
  - Validators `src/core/validators/clinical.ts`: SĐT VN 10 số, VA string theo
    regex (10/10, 5/10, 20/20, ĐNT 2m, BBT, ST(+/-), Không hợp tác, ≤20 ký tự),
    IOP 0–80, giám hộ <72 tháng theo Asia/Ho_Chi_Minh, tên không dấu.
  - Repository `src/core/repositories/clinic.ts`: tìm gia đình chung SĐT;
    walk-in tạo patient + encounter `in_progress` bằng `setDoc` ID ngẫu nhiên,
    `queueOrder = Date.now()`, KHÔNG transaction; link lịch
    hẹn `booked → checked_in`; `getTodayQueue` realtime; `saveEncounter` kiểm
    tra `version` mềm (lệch báo "Hồ sơ vừa được sửa, tải bản mới"); đơn thuốc
    atomic 1 doc, chỉ role `owner|doctor`; danh mục thuốc active.
  - UI: Dashboard `/clinic` (hàng đợi realtime + Online/Mất kết nối +
    no-show cho lịch quá 30 phút); `/clinic/:encounterId` một màn hình liền
    mạch (tiếp nhận theo SĐT → khám → đơn thuốc → hoàn tất/hủy); cập nhật từng
    phần bằng `updateDoc`.
  - Rules: `prescriptions` chỉ ghi khi `staff:true` + role `owner|doctor`.
  - Test: 37 unit (22 book + 15 clinical) và 39 Rules (33 cũ + 6 clinic-001)
    pass trên Emulator bằng JRE Temurin 21 ở `/tmp/opencode` (cổng 18080 tạm).
- README hướng dẫn local/emulator/build/deploy; `.env.example`; `.gitignore`.
- **Module Khúc xạ + Kê đơn kính (refraction-001, 2026-12-06):**
  - Validators `src/core/validators/refraction.ts`: SPH −20..+20, CYL −6..0,
    bước 0.25; AXIS nguyên 0..180 (bắt buộc khi CYL ≠ 0); ADD 0..+4; PD
    40..80; enum `lensType` đúng 8 giá trị; `lensFieldVisibility()` mã hóa
    quy tắc ẩn/hiện ADD/PD/contact lens theo plan-neon-gap §1.3.
  - Repository `src/core/repositories/refraction.ts`: `getOldRx(patientId)`
    query 1 document mới nhất; `saveRefraction` ghi
    `refractions/{encounterId}` với `version` +1 (optimistic locking mềm);
    `createShareToken` sinh tokenId 24 byte base64url (192 bit)
    và tạo/cập nhật token hoạt động của lượt khám (mặc định 30, tối đa 90
    ngày); `revokeToken` đặt `revoked: true`; `listRxHistory` tối đa 20 lần.
  - `src/types/firestore.ts`: thêm `version`, `objective | null`,
    `lensTypeNote`, `contactLensSpec` cho `Refraction`.
  - UI `/clinic/:encounterId` có khối **Khúc xạ** 3 tầng Old Rx / Objective /
    Final Rx (OD/OS SPH/CYL/AXIS, ADD, PD xa/gần, VA sau kính), chọn 8 loại
    tròng, trường điều kiện, hướng dẫn; nút **Lưu khúc xạ** và **In đơn kính
    (A4)**. Khi in hỏi 30/90 ngày, sinh QR SVG local bằng `qrcode` (thêm
    dependency này; không gọi api.qrserver.com), URL chỉ
    `https://<domain>/#/lookup?t=<tokenId>`. Nút in khóa khi mất mạng.
  - `src/core/printEngine/index.ts`: `buildLookupUrl`, `renderQrSvg`,
    `printGlassesRx` — khung in A4 client-side, tiêu đề từ `clinicInfo`, dòng
    "Quét mã để xem bệnh án/đơn kính — Hiệu lực đến DD/MM/YYYY".
  - Test: **55 unit** (37 cũ + 18 refraction) và **48 Rules** (39 cũ + 9 mới:
    token anonymous còn hạn/hết hạn/thu hồi, cấm list, staff tạo/thu hồi,
    lensType ngoài enum, axis 181, cấm xóa refraction) pass trên Emulator
    (JRE Temurin 21 ở `/tmp/opencode`, cổng 18080 tạm).

- **clinic-fix-001 (2026-12-06):** vá lỗi thật theo plan-neon-reconcile (phần CHẤP NHẬN phía khám).
  - **ONLINE-ONLY theo quyết định user 6/12/2026 (thay offline-tolerant cũ):**
    gỡ Firestore offline persistence, `fromCache`, badge “chờ đồng bộ” và mọi
    hàng đợi ghi offline; mất mạng hiện banner đỏ + khóa mọi nút lưu/in.
    Auth dùng `indexedDBLocalPersistence` + `browserLocalPersistence`; App Lock
    Overlay 30 phút giữ phiên, mở khóa bằng `reauthenticateWithCredential` chỉ
    khi online. `handleSignOut` signOut rồi reload.
  - VA nới tự do ≤30 ký tự; chỉ chặn chuỗi dạng ngày + ký tự điều khiển; gợi ý
    datalist và `maxLength=30` mọi ô VA. Thêm hàng **BCVA** `bcOd/bcOs` +
    `bcVaSource` (manual/finalRx), chưa tự đồng bộ từ Final Rx.
  - Encounter bỏ `doctorNote`, thêm `treatmentPlan` + `internalDoctorNote`
    (≤2000 ký tự; ghi chú nội bộ viền đứt hổ phách, không in/không vào QR).
    `validSharePayload` chặn `internalDoctorNote` và PII
    (`patient.phone/address/nationalId/guardian`).
  - Khám thực thể gộp đúng 9 bộ phận (`irisPupil`, thêm `motilityOrbit`) +
    `exam.otherFindings`; nút “Chép OD → OS” và “→” từng dòng có xác nhận,
    Hoàn tác trong phiên.
  - Đơn thuốc: `PrescriptionItem.lineId` + `medicineId|null`, route
    OD/OS/OU/PO/OTHER; `Medicine.defaultFrequency/defaultEye`; autocomplete
    điền đủ trường (vá thiếu `defaultFrequency`). Encounter thêm `weightKg` +
    `patientAgeMonths`; trẻ <72 tháng thiếu cân nặng bị validator + Rules chặn
    cứng. `Guardian.nationalId` tùy chọn; form tiếp nhận có ô địa chỉ/CCCD.
  - Test: **59 unit** (thêm VA mới, cân nặng, xóa dòng theo lineId) và
    **52 Rules** (thêm VA 30 ký tự/ngày, share payload PII, 2 item cùng
    medicineId, trẻ thiếu/đủ cân nặng) pass trên Emulator (JRE Temurin 21 ở
    `/tmp/opencode`, cổng 18080 tạm).

- **refraction-002a (2026-12-06):** cứu working tree dở + khép phạm vi token/prism/pdNear.
  - **Token QR:** `TOKEN_BYTES` 24 → **32 byte (256-bit, base64url 43 ký tự)**.
    `createShareToken` chỉ tái sử dụng + cập nhật `expiresAt` + refresh payload
    trên **cùng tokenId** khi token đồng thời `revoked == false` VÀ
    `expiresAt.toMillis() > Date.now()`; token hết hạn/bị thu hồi **luôn sinh
    tokenId mới** (hết bug gia hạn token cũ). Doc token lưu truy vết
    `ttlDays/updatedAt/updatedBy/extendedAt/extendedBy/revokedAt/revokedBy`.
    Rules `share_tokens` ép `expiresAt <= request.time + 90 ngày` ở cả create
    và update.
  - **Lăng kính (prism):** `FinalRefraction.prism?: {od,os}` với
    `PrismSpec={power, base BI/BO/BU/BD}`; power 0.25–20 Δ bước 0.25, cảnh báo
    mềm > 10 Δ, bắt buộc đủ cặp, bỏ trống cả hai = `null`; độc lập SPH/CYL.
    UI khối thu gọn “+ Thêm lăng kính”, chỉ nhóm kính gọng; in A4 chỉ in hàng
    Lăng kính khi có dữ liệu.
  - **PD gần trên Old Rx:** `OldRefraction.pdNear?: number|null`; tách
    `PD_FAR 40–80` và `PD_NEAR 38–78` mm (bước 0.5), chặn
    `pdNear > pdFar` (cả finalRx và oldRx); `formFromOldFinalRx` map
    `oldPdNear` từ `finalRx.pdNear`.
  - **ONLINE-ONLY:** gỡ nhánh in offline không QR (“Chưa có mạng để kích hoạt
    QR”) khỏi printEngine; nút Lưu khúc xạ / In / Tạo token đều disable và báo
    lỗi khi mất mạng; không còn pendingWrites trong code khúc xạ.
  - Tree còn kèm phần **002b đã đúng sẵn**: đồng bộ BCVA từ Final Rx + khối
    “Link & Mã QR tra cứu” độc lập (7/30/90 ngày, copy clipboard) và
    `getActiveShareToken`/`createShareLinkForEncounter`; giữ nguyên cho 002b
    hoàn thiện.
  - Test: **69 unit** (59 cũ + 10 prism/pdNear) và **54 Rules** (52 cũ + 2 trần
    90 ngày create/update) pass trên Emulator (JRE Temurin 21 ở
    `/tmp/opencode/jdk-21.0.13.1+2-jre`, cổng 18080 tạm vì 8080 bận).

- **refraction-002b (2026-12-06 10:58 UTC):** hoàn thiện đồng bộ BCVA + Copy link QR + gia hạn 90 ngày.
  - Tách quy tắc BCVA thành hàm thuần `mergeBcvaFromFinalRx()`
    (`src/core/validators/bcva.ts`), `ClinicPage` dùng lại: ô BCVA trống hoặc
    nguồn `finalRx` thì ghi đè; nguồn `manual` khác Final Rx thì giữ nguyên và
    hiện badge mềm “Khác đơn kính cuối (…) — Đồng bộ”. Thêm 7 unit test.
  - Dashboard `/clinic`: thêm khối **Lượt khám đã hoàn tất hôm nay** + nút nhanh
    **Copy link QR** trên từng dòng (chọn 7/30/90 ngày trực tiếp; 90 ngày chỉ
    hiện khi `hasRefraction`), chỉ staff thấy, disable + chú thích khi offline.
  - `buildLookupUrl` chỉ dùng `VITE_PUBLIC_ORIGIN`, mặc định
    `https://pk.matcauvong.com` (không lấy origin trình duyệt khi thiếu biến).
  - VA Final Rx kiểm tra `isValidVaValue` (2 unit test mới); ô VA Khối C đã
    `maxLength=30` + datalist gợi ý nhanh.
  - ONLINE-ONLY: xác nhận `src/` không còn `pendingWrites`/`fromCache`/cache
    offline; Rules `share_tokens` create/update vẫn ép `expiresAt <= now + 90d`.
  - Test: **78 unit** (69 cũ + 7 BCVA + 2 VA) và **54 Rules** pass trên Emulator
    (JRE Temurin 21 ở `/tmp/opencode`, cổng 18080 tạm vì 8080 bận).

- **booking-fix-001 (2026-12-06 11:10 UTC):** siết Rules slotTime + persistence
  trang đặt lịch (phần CHẤP NHẬN của plan-neon-reconcile §5 B7b/c).
  - `clinic_config/schedule` có thêm `allowedSlotsByWeekday` (key `"1"`..`"5"`
    T2–T6 = 6 slot 18:00–20:30; `"6"`,`"7"` T7–CN = 08:00–10:30 & 14:00–16:30).
    `buildAllowedSlotsByWeekday()` bung từ `weeklyHours`; `saveWeeklyHours()`
    tự ghi kèm trường này. `schedule_overrides/{date}` thêm mảng phẳng
    `customSlotTimes`, `saveScheduleOverride()` tự sinh từ `customSlots`.
  - Rules helper `isValidClinicSlot(date, slot, slotStartAt)`: bước 30 phút;
    `localTs = slotStartAt + 7h`, `dow = string(localTs.dayOfWeek())`;
    năm/tháng/ngày/giờ/phút của `localTs` phải khớp `date` + `slot`; slot nằm
    trong `allowedSlotsByWeekday[dow]` (fallback 2 mảng cố định nếu chưa có doc)
    HOẶC `customSlotTimes`. Gọi trong `appointments` allow create; `slot_counters`
    được bảo vệ qua `newAppointmentMatches()` trong cùng transaction.
  - `BookPage`: "Lịch của tôi" che mờ SĐT (`0912***678`), không hiện
    `guestDob`/ghi chú, thêm nút **Xóa danh sách trên máy này** (chỉ xóa key
    `localStorage`, không hủy lịch thật); thẻ xác nhận có dòng hotline/Zalo
    **0973792103** cho trường hợp mở từ Zalo/Facebook hoặc đổi thiết bị.
    Toàn app dùng `browserLocalPersistence`; ONLINE-ONLY, mất mạng khóa nút
    đặt/hủy (không còn pendingWrites/hàng đợi ghi offline).
  - Test: **78 unit** (không đổi) và **59 Rules** (54 cũ + 5 mới: 02:00/18:15,
    08:00 T2, 18:00 CN, giả mạo `slotStartAt` CN với `scheduledDate` T2, hợp lệ
    T2 18:00 + T7 08:30 + `customSlotTimes`) pass trên Emulator (JRE Temurin 21
    ở `/tmp/opencode`, cổng 18080 tạm vì 8080 bận).

- **lookup-001 (2026-12-06 11:27 UTC):** cổng tra cứu tối thiểu chỉ-đọc.
  - `src/core/repositories/lookup.ts`: `getShareToken(tokenId)` chỉ `getDoc`
    đúng một document `share_tokens` (TUYỆT ĐỐI không query/list từ anonymous);
    trả trạng thái `active | not_found | expired | revoked | denied | offline |
    error`, thông báo tiếng Việt riêng, không lộ chi tiết nội bộ. Do Rules chỉ
    cho anonymous `get` token còn hạn + chưa thu hồi, client không phân biệt
    được 3 ca bị từ chối → dùng thông báo chung `denied`.
    `listEncounterShareTokens(encounterId)` query `encounterId` + `revoked ==
    false` chỉ cho staff.
  - `src/core/lookup/tokenStatus.ts` + `sharePayload.ts`: logic thuần (phân
    loại token, parse link/mã, dựng payload) để unit test không cần Emulator.
  - `payload.share_tokens`: `patient` chỉ `{patientCode, fullName, dob,
    gender}` (0 PII); `encounter` thêm `va` (BCVA lâm sàng), `iop`,
    `examSummary`, `treatmentPlan`, `weightKg` (chỉ <72 tháng hoặc có đơn),
    `followUpDate`, `followUpNote`, `lensType`, `lensTypeNote`, `prism`,
    `instructions`, `generalAdvice`; KHÔNG có `internalDoctorNote`.
  - `src/pages/LookupPage.tsx`: `/lookup?t=` đọc token, ô dán link/mã khi chưa
    có token, ONLINE-ONLY (mất mạng báo “Tra cứu cần kết nối mạng” + khóa),
    hiện định danh tối thiểu + lượt khám + VA BCVA + Final Rx + đơn thuốc +
    lịch sử tối đa 20 lần + hạn dùng + nút In/Lưu PDF (`window.print`).
    Hết hạn/thu hồi: chỉ hướng dẫn liên hệ PK cấp link mới, không hiện dữ liệu
    cũ; không có nút sửa/xóa.
  - `ClinicPage`: khối “Link đang hoạt động” liệt kê token còn hạn của lượt
    khám, nút Copy và **Thu hồi 1 chạm**; nút **Tạo link mới / gia hạn**
    7/30/90 ngày (90 chỉ khi có đơn kính), tái dùng `createShareToken`.
  - Rules `validSharePayload` chặn thêm `internalDoctorNote`/`doctorNote` ở
    cấp ngoài payload.
  - Test: **90 unit** (78 cũ + 12 lookup) và **63 Rules** (59 cũ + 4 lookup:
    anonymous create deny, staff list/query pass, PII address/nationalId/
    guardian deny, internalDoctorNote deny) pass trên Emulator (JRE Temurin 21
    `/tmp/opencode/jdk-21.0.13.1+2-jre`, cổng 18080 tạm vì 8080 bận).

- **print-001 (2026-12-06 11:45 UTC):** in A4 client-side dùng chung printEngine.
  - `src/core/printEngine`: 3 builder thuần `buildMedicalRecordHtml`,
    `buildPrescriptionHtml`, `buildGlassesRxHtml` (bắt buộc
    `mode: 'clinic' | 'portal'`), CSS `@page A4` 12mm + `break-inside: avoid`;
    mỗi cửa sổ in chỉ có **1 nút “In / Lưu PDF”** gọi `window.print()`.
  - `mode='portal'`: ẩn hoàn toàn SĐT (`phone`/`secondaryPhone`), địa chỉ,
    CCCD/định danh, toàn bộ khối người giám hộ; **không vẽ QR**, thay bằng dòng
    “Bản in từ Cổng tra cứu — Hiệu lực đến DD/MM/YYYY”. `internalDoctorNote`
    không in ở cả hai mode. `mode='clinic'` in đủ PII + QR local từ
    `share_tokens` (tái dùng `createShareToken`, 7/30/90 ngày).
  - Bệnh án: BCVA `encounters.va.bcOd/bcOs`, IOP, 9 bộ phận khám (gộp “Bình
    thường”/“BT” nhưng **không gộp ô trống**; có bất thường → bảng 3 cột
    Bộ phận | OD | OS + dòng bộ phận còn lại + `otherFindings`), chẩn đoán, tóm
    tắt đơn kính/đơn thuốc, **Hướng xử trí & Tư vấn** (`treatmentPlan`, ẩn nếu
    rỗng, đặt trước Hẹn tái khám).
  - Đơn thuốc: bảng thuốc + liều + tần suất + cách dùng + lời dặn; dòng
    **Cân nặng** khi trẻ <72 tháng (`14,5 kg` hoặc `......... kg`), ≥72 tháng chỉ
    khi có `weightKg`; route OD/OS/OU/PO/OTHER; in `guardian.nationalId` +
    `address` ở mode clinic.
  - Đơn kính: VA lấy `finalRx.vaOd/vaOs`; hàng **Lăng kính** chỉ in khi
    `prism.od`/`prism.os` khác null.
  - `ClinicPage`: thêm nút **In bệnh án (A4)** + **In đơn thuốc (A4)**, giữ
    **In đơn kính (A4)**; cả 3 khóa khi mất mạng. `LookupPage`: nút
    **In / Lưu PDF** in gộp 3 tờ portal cho lượt đang xem.
  - `ClinicInfo` thêm `hours?`/`doctorTitle?`; `scripts/seed-emulator.mjs` seed
    `clinic_config/schedule.clinicInfo` đúng giá trị user chốt (Phòng khám Mắt
    Cầu Vồng, địa chỉ Cụm Bông…, `0973792103`, giờ mở cửa, `BS CK1 Ngô Hữu
    Thế`) + `weeklyHours`/`allowedSlotsByWeekday`.
  - Test: **111 unit** (90 cũ + 21 print: ngày/VN, đủ trường, BCVA vs finalRx,
    khám thường/bất thường/ô trống, cân nặng, route, prism, QR URL không PII,
    PII portal ẩn + clinic hiện nhưng không lộ `internalDoctorNote`). Rules
    không đổi.

- **migrate-001 (2026-12-06 12:25 UTC):** script migration + DRY-RUN, chưa ghi thật.
  - `scripts/migrate-from-sheets.ts` (tsx, thêm devDependency `xlsx` +
    `tsx`), đọc export đóng băng `.xlsx`/CSV ngoài repo, map theo §8 +
    reconcile A3c/A4b/A5c/§3c/§7.4. Không có `--write`; tự từ chối nguồn/đầu
    ra nằm trong repo.
  - Kết quả dry-run thật (nguồn Sheet 6/12): patients **8/8**, encounters
    **10/10**, medicines **61/61**, prescription groups **2/2**, refraction
    **7/7 dòng nguồn → 4 doc** (schema 1-1 theo encounter), appointments **8**
    (8/8 không có Patient_ID → `patientId=null`), `slot_counters` **0** (toàn
    bộ lịch quá khứ), holidays tương lai **0** (1 ngày 17/7/2026 quá khứ bỏ
    qua). VA khôi phục từ Date **23 trường**, 0 ca mơ hồ; 25/61 thuốc
    `NEEDS_REVIEW` (24 dòng còn thiếu unit/dosage/frequency — cổng Pha 2 chặn).
  - Exceptions **12**: 1 thiếu guardian (trẻ <72 tháng), 2 hồ sơ trùng tên+DOB
    cùng SĐT, 2 cặp Medicine_ID trùng, 1 encounter không tìm thấy appointment,
    3 appointment quá khứ không có encounter, 1 appointment có 2 encounter,
    1 refraction thiếu Lens_Type. File ngoài repo:
    `/tmp/opencode/pk-mat-migration/out/{migration_dryrun_report.md,migration_exceptions.csv,medicines_mapping_review.csv}`.
  - Ghi chú cũ (`Treatment_Plan`) đổ vào `internalDoctorNote` (8/10 encounter);
    `treatmentPlan` để `""` theo chốt §7.4. `Physical_Examination` →
    `exam.otherFindings` (max 200); 9 bộ phận `""`. ADD 7/7 dòng rỗng → null
    hai mắt, 0 exception ADD.
  - Giới hạn: timestamps trong plan dry-run là ISO string; lớp ghi thật phải
    convert Firestore Timestamp. `dataQualityFlags`/`legacyRawVa` là field audit
    ngoài interface TypeScript (Rules không chặn), cần giữ khi ghi thật.
  - Test: `npm run lint` 0 lỗi, `npm run typecheck` 0 lỗi, `npm run build`
    pass; dry-run 2 lần cùng fingerprint `efe50a9a0d59a9e6`, cùng số đếm.

- **lookup-qr-expiry-001 (2026-12-06 13:32 UTC):** hiện số ngày hết hạn dưới QR.
  - `printEngine`: `formatTokenExpiryText()` in dòng
    “Link hết hạn sau N ngày (đến DD/MM/YYYY)” dưới QR mode clinic và trong
    `footerBlock` portal; `formatTokenExpiryCountdown()` cho nhãn Dashboard.
    N ưu tiên `ttlDays` đã lưu, thiếu thì suy `expiresAt - createdAt` (làm tròn,
    chỉ nhận đúng 7/30/90; ngoài khoảng giữ câu cũ “Hiệu lực đến …”). Không đổi
    layout A4, không thêm QR.
  - `LookupPage`: badge + dòng cuối trang dùng cùng câu; truyền `ttlDays`/
    `createdAt` của token vào builder portal. Báo lỗi link dùng
    `lookupPublicMessage()` — một câu chung cho không tồn tại/hết hạn/thu hồi/
    bị từ chối, không phân biệt lý do (chốt 6/12/2026).
  - `ClinicPage` (khối “Link đang hoạt động”): nhãn đổi thành
    “Hết hạn sau N ngày (DD/MM/YYYY)” / “Hết hạn hôm nay”.
  - Test: **123 unit** (111 cũ + 12 mới: TTL 7/30/90, gia hạn 90, hết hạn hôm
    nay, ngoài khoảng, countdown, portal suy từ createdAt, dòng dưới QR không
    lọt `dataQualityFlags`/`internalDoctorNote`/PII, thông báo link lỗi chung).
    Rules không đổi.

- **migrate-002 (2026-12-06 13:55 UTC):** dry-run lại theo 5 quyết định user 6/12.
  - **Refractions:** bỏ gộp theo `Encounter_ID`; mỗi dòng nguồn = 1 doc
    (7 dòng → **7 doc**). Doc id từ legacy row id nếu có, nếu không thì
    `encounter legacy + tầng (old/objective/final) + chỉ số dòng`; doc giữ
    `encounterId` + `recordType`; BCVA/ADD map như migrate-001.
  - **Appointments:** ghép bệnh nhân theo tên không dấu + SĐT chuẩn hóa khi
    nguồn không có `Patient_ID`; chỉ nhận khớp duy nhất 1 hồ sơ. Kết quả:
    **7 khớp** (gắn `appointment_matched_by_name_phone`), **1 mơ hồ**
    (`appointment_patient_ambiguous`, `patientId=null`), 0 không khớp.
  - **Không tự điền:** `Lens_Type` thiếu → `null` + `lens_type_missing` (4 doc,
    thay vì map `SV_Glasses`); SĐT bẩn/giới tính lạ/trạng thái encounter
    lạ/quantity thiếu → `null` + exception (0 ca thực tế).
  - **Schema:** thêm `dataQualityFlags?: string[]` + `legacyRawVa?:
    Record<string,string>` cho `Encounter`/`Refraction`, `dataQualityFlags` cho
    `Appointment`; validator `src/core/validators/dataQuality.ts` (2 cờ:
    `va_inferred_from_date`, `appointment_matched_by_name_phone`). Rules chặn 2
    field này trong `share_tokens.payload`; không in A4/không hiện Portal.
  - Dry-run 2 lần cùng fingerprint `6a9021796a6d4b00`, cùng 16 exception.
    Delta so với `f666612`: refractions 4→7, exception 12→16, appointment ghép
    tên+SĐT 0→7, patientId=null 8→1. Test: **131 unit** pass; lint/typecheck/
    build 0 lỗi. Report/CSV ở `/tmp/opencode/pk-mat-migration/out/` (ngoài repo).
  - **Còn chặn import thật:** Rules + app vẫn giả định `refractions/{encounterId}`
    (doc id = encounterId) và `lensType` bắt buộc enum; doc migrate-002 dùng id
    riêng + `lensType` có thể null. Cần chốt trước khi viết lớp ghi thật.

- **print-fix-001 (2026-12-06 15:20 UTC):** sửa bản in A4 theo review Neon lượt 5 + 6 quyết định user 6/12.
  - **Chốt bản in (áp dụng đúng):** (1) Đơn kính **bảng ngang** Hàng=OD/OS, Cột=SPH/CYL/AXIS/[ADD]/[Prism]/VA + dòng PD gộp; (2) bản giao BN **ẩn bộ phận chưa khám**, bản lưu nội bộ hiện đủ 9 (checkbox “Bản lưu nội bộ” trên ClinicPage); (3) **QR góc trên phải header** 30mm (≥26mm) + dòng “Link hết hạn sau N ngày (đến DD/MM/YYYY)”; (4) khúc xạ đầy đủ Old/Objective/Subjective/Final + lịch sử ≤5, cho tràn trang 2; (5) CCCD giám hộ tùy chọn; (6) đủ 4 tầng Subjective gập/mở.
  - **P0:** Đơn thuốc có **Chẩn đoán** + hẹn tái khám + câu “Mang theo đơn này khi tái khám”; tuổi/số tháng tuổi trên cả 3 giấy; **VA đủ 4 hàng UC/CC/PH/BCVA** trên Bệnh án + Portal; **thông số Áp tròng/Ortho-K** (BC/DIA/Hãng/Lịch đeo) lên Đơn kính/Bệnh án/Portal (qua `ShareTokenPayload`); **PD một lần dạng “62 mm”**, **AXIS nguyên + °**; truyền `lensTypeNote`; ô `generalAdvice` ≤1000 ký tự (bỏ hard-code `''`); **chỉ 1 lần `window.print()`** sau `document.fonts.ready`; CSS ngắt trang (bỏ `section`, giữ `tr/.patient/.footer/.sign/.qr/.allergy-box`, thêm `thead` lặp).
  - **P0 #3 đã có từ f80ba6f:** `formatTokenExpiryText` + `tokenTtlDays` đã truyền đủ ở 3 handler ClinicPage và LookupPage; task này chỉ kiểm chứng, không sửa lại.
  - **P1:** dòng “Ngày DD tháng MM năm YYYY” + khoảng ký 22mm; tải sẵn `clinicInfo` khi mở workspace, chặn in nếu null; khối **Hành chính BN** (dị ứng/tiền sử/CCCD/SĐT phụ/địa chỉ) + ô `followUpNote`; hẹn tái khám + `encounterCode` lên Đơn kính; `rxSummaryBlock` đủ Old/Objective/Subjective/ADD/PD/Prism/CL + lịch sử ≤5; `listRxHistory` kèm `lensType` + đọc chẩn đoán từ `encounters`; nới SPH [-30,+30], CYL [-12,+12], chuẩn hóa AXIS 0→180, bỏ axis khi cyl null/0, ADD_MIN 0.5, thêm Cycloplegic + tên thuốc, `trialNote`, cảnh báo mềm thiếu Objective; nút “Bình thường”/“Tất cả bình thường” + gộp `summarizeExam`; IOP ẩn khi chưa đo + cảnh báo >21 (Cao)/<6 (Thấp); chẩn đoán in rõ (OD)/(OS)/(Hai mắt); nút **In trọn bộ (A4)** dùng chung 1 token QR, bọc `<article class="print-doc">`.
  - **P2:** in Cân nặng lên Bệnh án khi <72 tháng hoặc có số; Rules chặn `secondaryPhone` trong payload; lề `12mm 15mm 14mm 15mm`; số lượng thuốc 1..9 đệm `01..09`; khung Dị ứng viền đậm; nhãn “Hướng xử trí & Tư vấn”; chỉ in Hẹn tái khám khi có dữ liệu; LookupPage dùng `expiryText` (không còn `formatDate`).
  - **Dọn offline:** `getClinicInfo` không còn nuốt lỗi offline (ném `ClinicError('offline')`); 3 chỗ in ở ClinicPage dùng `clinicInfo` tải sẵn và dừng in nếu null; comment offline cũ đã chỉnh; gắn nhãn **LỖI THỜI 6/12/2026** vào các mục offline trong 3 file plan/design.
  - **Test:** **137 unit** (131 cũ + 6 mới cho tuổi/chẩn đoán/bảng ngang/VA 4 hàng/CL+lịch sử/in trọn bộ) và **64 Rules** pass trên Emulator (JRE Temurin 21 `/tmp/opencode/jdk-21.0.13.1+2-jre`, cổng 18080). `lint` 0 lỗi, `typecheck` 0 lỗi, `build` pass. Chưa in thử giấy thật (theo checklist §6 review).

- **print-fix-002 (2026-12-06 15:50 UTC):** nạp Old Rx đầy đủ + drawer lịch sử khám + ngày khám ở danh sách trùng SĐT.
  - **Old Rx:** `OldRefraction` thêm `prism?: PrismPair | null`, `vaOd?/vaOs?: string | null`, `note?: string` (≤500). `formFromOldFinalRx` tách sang `src/core/refraction/oldRxForm.ts`, chép đủ SPH/CYL/AXIS, ADD, PD xa/gần, VA, lăng kính; **không chép `note`** (để bác sĩ ghi tay). Form khúc xạ có ô VA kính cũ OD/OS + ghi chú và hiển thị lăng kính cũ; validator chặn VA >30 ký tự/dạng ngày và note >500. Rules `validOldRx` cho phép 3 trường mới (prism 0.25–20Δ, base BI/BO/BU/BD) và vẫn tương thích doc cũ không có trường. Bệnh án in thêm VA/ghi chú/lăng kính cũ ở khối “Kính cũ (Old Rx)”, ẩn nếu trống.
  - **Drawer “Lịch sử khám cũ”:** nút mở ở header VisitWorkspace (ẩn khi lần khám đầu); drawer phải hiển thị tối đa 5 lượt trước lượt hiện tại, ngày giảm dần, mỗi dòng Ngày | Chẩn đoán chính | Final Rx rút gọn OD/OS | Loại tròng. Dùng `listRxHistory` đã sửa ở print-fix-001 (diagnoses + lensType) và helper thuần `historyRowsForDrawer`.
  - **Danh sách trùng SĐT:** mỗi thành viên thêm “Lần khám gần nhất: DD/MM/YYYY” hoặc “Chưa khám lần nào”; query hẹp `encounters` `limit(1)` qua `getLatestVisitDate`, không đọc toàn bảng.
  - **Kiểm chứng (c):** lịch sử ≤5 trên Bệnh án/Đơn kính đã có từ print-fix-001 (`historyBlock`, limit mặc định 5) — task này chỉ kiểm chứng, không sửa lại.
  - Test: **144 unit** (137 cũ + 4 oldRx + 3 history) và **66 Rules** (64 cũ + 2 oldRx prism/VA) pass trên Emulator; `lint`/`typecheck`/`build` 0 lỗi.

- **print-test-001 (2026-12-06 16:08 UTC):** in thử PDF A4 thật bằng đúng printEngine hiện tại, dữ liệu GIẢ (không sửa `src/`).
  - `scripts/print-test/seed.ts`: 3 ca giả có nhãn TEST, `visitDate` chung
    2026-12-06, `clinicInfo` đúng 5 dòng đã chốt. tokenId GIẢ = sha256 →
    base64url 43 ký tự (không ghi Firestore); QR SVG thật bằng `qrcode` +
    `buildLookupUrl`. Ca 1 TTL 30 (bệnh nhi 56 tháng, 16,5 kg, giám hộ + CCCD,
    dị ứng Sulfonamide, VA đủ 4 hàng, IOP 24/24, exam 3 bất thường + 4 BT + 2
    trống, đơn thuốc đúng 10 dòng có OD/OS/OU/PO, 2 dòng trùng medicineId,
    SL 1 và 12). Ca 2 TTL 90 (Progressive + prism OD/OS, Old/AutoRef/
    Subjective/Final đủ SPH/CYL/AXIS/ADD/PD xa-gần/VA, 3 lần sử khám).
    Ca 3 Ortho-K ở `mode='portal'`, không truyền `qrSvg`; dữ liệu nguồn vẫn
    đủ SĐT/địa chỉ/CCCD/giám hộ để test ẩn PII.
  - `scripts/print-test/render.ts`: xuất 9 HTML + 9 PDF `print-test/*` (không
    commit) bằng Chromium headless; khổ/lề lấy nguyên từ `@page` printEngine.
  - Kết quả A4 thật: 595,0 × 841,9 pt; lề trái 15,06 mm / lề trên 11,9 mm;
    tiếng Việt trích đúng. **4/9 PDF vừa 1 trang** (ca1 đơn kính, ca2 đơn
    thuốc, ca3 đơn kính, ca3 đơn thuốc); **5/9 tràn trang 2** (ca1 bệnh
    án/đơn thuốc, ca2 bệnh án/đơn kính, ca3 bệnh án).
  - Ca 3 portal: HTML + PDF không lộ SĐT/địa chỉ/CCCD, khối giám hộ hay
    `internalDoctorNote`; không vẽ QR. Ca 2: AXIS "90°" (không `.00`), PD in
    một lần dạng "PD Xa 64 mm · Gần 60 mm".
  - Lỗi layout ghi nhận (chỉ ghi nhận, không sửa): **ca2 đơn kính trang 2 chỉ
    còn khối chữ ký + dòng legal** (footer bị `break-inside: avoid` đẩy
    nguyên khối sang trang 2); ca1 bệnh án tách khối "Khúc xạ (tóm tắt)" giữa
    trang; chú thích QR xuống 2–3 dòng. Chi tiết `print-test/REPORT.md`.
  - `npm run lint` 0 lỗi; `npm run typecheck` 0 lỗi; 2 file script mới được
    kiểm thêm bằng `tsc` trực tiếp (tsconfig không include `scripts/print-test`).

- **print-fix-003 (2026-12-06 16:29 UTC):** sửa 2 lỗi ngắt trang A4 do
  print-test-001 phát hiện (chỉ sửa `src/core/printEngine`, không đổi seed/data).
  - **Footer đơn kính:** `.footer` bỏ khỏi `break-inside: avoid`, thêm
    `break-before: avoid` (nếu buộc ngắt trang thì kéo theo nội dung ngay trước,
    không còn trang 2 chỉ có chữ ký). Đơn kính `.glasses-rx` thu gọn đệm khi sát
    giới hạn: footer 16→8 px, `instructions`/`section` sát hơn, bảng lịch sử
    padding 5→3 px + 11,5 px (giữ khoảng ký 22 mm). `ca2-don-kinh` từ 2 trang → **1
    trang** (bảng + 3 dòng lịch sử + hẹn + chữ ký + legal); `ca1/ca3-don-kinh`
    vẫn 1 trang.
  - **Khối “Khúc xạ (tóm tắt)”:** chỉ khối NGẮN (không Old/Objective/
    Subjective/contact lens, không lịch sử) mới có class `rx-summary-keep` +
    `break-inside: avoid`; section dài vẫn ngắt tự nhiên (không lặp lỗi P0
    `section { break-inside: avoid }`). `ca1-benh-an` giữ trọn khối ở trang 2,
    không còn tách “Thị lực sau kính”.
  - Render lại đủ 9 PDF/HTML bằng `scripts/print-test/render.ts` + seed cũ:
    **5/9 vừa 1 trang**; 4 file tràn trang 2 (ca1 bệnh án/đơn thuốc, ca2 bệnh án,
    ca3 bệnh án) đều có nội dung thật. `ca1-don-thuoc`
    trang 2 vẫn lặp `thead`, chữ ký cùng trang. Khổ 595×841,9 pt, tiếng Việt
    trích đúng. Chi tiết `print-test/REPORT.md`.
  - Kiểm chứng: `npm run lint` 0 lỗi, `npm run typecheck` 0 lỗi,
    `npm run test:unit` **144/144 pass** (repo không có script `npm test`).
    Rules test không chạy được trên máy này (không có Java) — chờ CI.


- **print-fix-004 (2026-12-06 16:51 UTC):** QR 22 mm + nhãn ngắn + bệnh án co gọn
  (chỉ sửa `src/core/printEngine`, không đổi seed/schema/Rules).
  - **QR header clinic:** 30 → **22 mm** (đo PDF thật 62,4 pt = 22,0 mm). Nhãn
    dưới QR đổi sang **“QR hết hạn ngày DD/MM/YYYY”** qua hàm riêng
    `formatPrintQrExpiryLabel`; `formatTokenExpiryText`/nhãn Dashboard giữ
    nguyên. Portal không QR vẫn dùng dòng “Bản in từ Cổng tra cứu …” như cũ.
  - **Bệnh án co gọn:** wrapper `.medical-record`, header gọn (QR và chú thích
    xếp ngang), giảm đệm section/bảng, line-height, chẩn đoán 1 dòng, tóm tắt
    đơn thuốc 2 cột + route ngắn, Hướng xử trí + Hẹn tái khám 2 cột. Giữ đủ
    trường, chữ chính **10,0 pt**, khoảng trống chữ ký **22,1 mm**. Đơn
    kính/đơn thuốc không co layout.
  - **Render lại 9 PDF/HTML** bằng `scripts/print-test/render.ts` + seed cũ:
    **8/9 vừa 1 trang**; cả **3 bệnh án về 1 trang**; chỉ `ca1-don-thuoc` còn 2
    trang (10 dòng thuốc, `thead` lặp, chữ ký cùng trang — giữ nguyên layout).
    QR 22 mm decode được ở cả 6 file có QR (PyMuPDF 300 dpi + zxing-cpp 3.2.1),
    đúng URL token; ca3 portal không QR, không lộ PII.
  - Kiểm chứng: `npm run lint` 0 lỗi, `npm run typecheck` 0 lỗi,
    `npm run test:unit` **144/144 pass**. Rules chờ CI (máy không có Java).
    Cập nhật 1 assertion trong `test/unit/print.test.ts` sang nhãn QR mới.

- **print-fix-005 (2026-12-06 17:11 UTC):** Portal dùng nhãn QR ngắn (chốt user
  7/12/2026; chỉ sửa `src/core/printEngine`, không đổi seed/schema/Rules).
  - **Chân trang Portal** (`qrBlock`) đổi từ “Bản in từ Cổng tra cứu — Link hết
    hạn sau N ngày (đến DD/MM/YYYY)” sang **“QR hết hạn ngày DD/MM/YYYY”**, dùng
    lại `formatPrintQrExpiryLabel` với ngày lấy động từ `expiresAt` của token —
    đồng nhất nhãn dưới QR bản clinic. Không đổi logic hạn, Dashboard, bản
    clinic; Portal vẫn không vẽ QR. Thiếu `expiresAt` thì chỉ còn “Bản in từ
    Cổng tra cứu”.
  - Cập nhật 4 assertion Portal trong `test/unit/print.test.ts`; test TTL 7/90
    thành “vẫn dùng nhãn ngắn, không in dạng dài”.
  - Render lại 9 PDF/HTML bằng `scripts/print-test/render.ts` + seed cũ:
    **số trang không đổi** (ca1 1/1/2, ca2 1/1/1, ca3 1/1/1); “Link hết hạn
    sau” = 0 trên cả 9 PDF + 9 HTML; 3 file ca3 có “QR hết hạn ngày
    05/01/2027”; ca3 vẫn không lộ PII/không QR. Chi tiết `print-test/REPORT.md`.
  - Kiểm chứng: `npm run lint` 0 lỗi, `npm run typecheck` 0 lỗi,
    `npm run test:unit` **144/144 pass** (repo không có script `npm test`).
    Rules chờ CI (máy không có Java).

- **pk-deploy-001/002 (2026-12-06 23:20 UTC):** đóng gói deploy GitHub Pages + seed
  staff production (repo-side; chưa chạm console).
  - `.firebaserc` → `pk-matcauvong-emr`; `public/CNAME` đúng 1 dòng
    `pk.matcauvong.com` (Vite copy vào `dist/`).
  - `.github/workflows/deploy.yml` MỚI (giữ nguyên `ci.yml`): push `main` →
    lint → typecheck → Rules test (Temurin 21 + Firestore Emulator) → build với
    7 secret `VITE_*` (rỗng vẫn pass nhờ fallback `demo-api-key`) →
    configure-pages/upload-pages-artifact/deploy-pages; `pages: write` +
    `id-token: write`, concurrency `pages`.
  - `scripts/seed-staff.mjs` (thêm devDependency `firebase-admin`): claim
    `{staff:true, role:"owner"}` cho UID có sẵn, ghi `staff_users/{uid}`, seed
    `clinic_config/schedule` + clinicInfo chuẩn **chỉ khi doc chưa tồn tại**;
    không hard-code uid/email/key; README đầu file có cách chạy + xóa key.
  - `docs/deploy-console-checklist.md` (a–i, ghi rõ repo xong / console chờ);
    `docs/deploy-dns.md` (Cloudflare CNAME `pk` → `drthe92.github.io`, DNS only).
  - Indexes: rà 11 index hiện có với mọi query `where`+`orderBy` trong
    `src/core/repositories/` — **không thiếu**, không thêm index mới.
  - Kiểm chứng: lint/typecheck/build 0 lỗi, unit 144/144 pass, `dist/` có
    CNAME/index.html/assets; Rules chờ CI (máy không có Java).

- **pk-deploy-002c (2026-12-07 05:32 UTC):** staff production thật + seed thật
  (dùng service account key tạm, đã xóa ngay sau khi chạy).
  - Tạo user Auth `thengohuu@gmail.com` (displayName "Ngô Hữu Thế") bằng Admin
    SDK → UID **Bdrzazsf5yPNxgPNAYs5ClwgqHo2**. Mật khẩu chỉ truyền qua biến môi
    trường lúc tạo, KHÔNG ghi vào repo/log/STATE.
  - `scripts/seed-staff.mjs` chạy thật: claim `{staff:true, role:"owner"}` OK;
    ghi `staff_users/{uid}` (email, displayName, role owner, active true,
    createdAt/updatedAt); seed lần đầu `clinic_config/schedule` đủ 7 khoá thứ
    (T2–T6 18:00–20:30; T7–CN 08:00–10:30 & 14:00–16:30), `clinicInfo` chuẩn.
  - Kiểm chứng Admin SDK: `getUser` trả claim đúng; đọc lại 2 doc thấy đủ dữ
    liệu. Key service account đã `rm`; `ls` xác nhận không còn.
  - **Rules + Indexes CHƯA deploy được:** `firebase deploy --only
    firestore:rules,firestore:indexes` dừng ở bước bật API với
    `403 Permission denied to get service [firestore.googleapis.com]` (service
    account `firebase-adminsdk` thiếu quyền `serviceusage.services.get`).
    Không đổi sang cách khác theo yêu cầu.
  - Môi trường: `NODE_ENV=production` khiến `npm ci` bỏ devDependencies (mất
    `firebase-admin`) → phải `NODE_ENV=development npm ci --include=dev`.
    `firebase-admin@14` khai `@google-cloud/firestore@9` là optional với engine
    Node ≥22 nên npm bỏ qua trên Node 20 → cài trực tiếp package đó vào
    `node_modules` (không sửa `package.json`/lock).

- **pk-deploy-002d (2026-12-07 05:45 UTC):** deploy Rules bằng REST API trực
  tiếp (bỏ qua `firebase deploy`/bước Service Usage), dùng access token của
  service account (key tạm ngoài repo, xóa ngay sau task).
  - Lấy token bằng `firebase-admin` `credential.getAccessToken()` rồi gọi thẳng
    `firebaserules.googleapis.com` bằng `fetch`.
  - **Rules: XONG.** POST `projects/pk-matcauvong-emr/rulesets` →
    `projects/pk-matcauvong-emr/rulesets/9993d606-407f-4b76-8cb7-7a3152035de5`;
    PATCH release `cloud.firestore` (body `UpdateReleaseRequest` bọc
    `{release, updateMask:"rulesetName"}`) → 200. GET release trỏ đúng ruleset
    vừa tạo; GET ruleset khớp **từng byte** với `firestore.rules` trong repo
    (21.495 byte, 532 dòng kể cả dòng cuối).
  - **Indexes: CHƯA deploy được.** POST
    `firestore.googleapis.com/v1/.../collectionGroups/{cg}/indexes` cho cả 11
    index đều **403 PERMISSION_DENIED** ("The caller does not have permission");
    đây là thiếu quyền tạo composite index (dạng `datastore.indexes.create`)
    của `firebase-adminsdk-fbsvc`, không phải lỗi body. GET database/indexes
    vẫn 200 (chỉ đọc được). Theo yêu cầu: không cấp thêm role IAM, không chạy
    lại `firebase deploy`, không dùng gcloud/`login:ci`.
  - Kiểm chứng sau deploy: `getUser` UID `Bdrzazsf5yPNxgPNAYs5ClwgqHo2` vẫn
    claim `{staff:true, role:"owner"}`; đọc lại `staff_users/{uid}` (role owner,
    active true) và `clinic_config/schedule` (đủ 7 khoá thứ +
    `allowedSlotsByWeekday` + `clinicInfo`) — còn nguyên.
  - Dọn: `rm` key service account (`ls` xác nhận không còn), xóa script tạm
    trong `/tmp`, `unset GOOGLE_APPLICATION_CREDENTIALS`.

- **pk-deploy-003 (2026-12-07 06:04 UTC):** tạo đủ 11 composite index qua
  Firestore Admin API + sửa dependency cho `npm ci` sạch trên Node 20.
  - IAM index đã lan truyền: POST `collectionGroups/{cg}/indexes` cho **11/11**
    index đều **200 ngay lần 1** (0 lần 403, 0 retry). Poll tới **11/11 READY**
    lúc **05:59 UTC** (tạo 05:53, khoảng 6 phút): appointments ×3, encounters ×2,
    share_tokens ×2, patients/refractions/prescriptions/medicines mỗi collection 1.
  - Kiểm chứng tổng: release `cloud.firestore` → ruleset
    `9993d606-407f-4b76-8cb7-7a3152035de5` (khớp từng byte, 21.495 byte);
    `getUser` UID `Bdrzazsf5yPNxgPNAYs5ClwgqHo2` claim
    `{staff:true, role:"owner"}`; `staff_users/{uid}` + `clinic_config/schedule`
    còn nguyên.
  - Dep: thêm `@google-cloud/firestore@^9.4.1` vào devDependencies;
    `rm -rf node_modules && npm ci` sạch trên Node 20 (chỉ EBADENGINE warning vì
    package khai `node >=22`), `node_modules/@google-cloud/firestore` = 9.4.1.
    lint/typecheck/build 0 lỗi; unit **144/144**; Rules **66/66** (JRE Temurin 21
    portable ở `/tmp/opencode`, cổng 18080).
  - Key service account (bản container) đã `rm`; `ls` xác nhận không còn.

- **migrate-003 (2026-12-08 05:35 UTC):** thêm lớp GHI THẬT cho
  `scripts/migrate-from-sheets.ts` (lúc đó chưa chạy `--write`; đã import thật
  xong ngày 8/12/2026 — xem `## Chưa xong`).
  - **Probe TZ trước khi sửa:** chạy dry-run đúng nguồn đóng băng + `--as-of
    2026-12-06` với `TZ=Asia/Ho_Chi_Minh` → **fingerprint ef2ca0a4bc28bf2e**,
    exceptions 36, VA 27 khôi phục + 5 mơ hồ, appointment ghép 7/1 mơ hồ/0,
    slot_counters 0 → khớp mốc chuẩn (không cần chạy TZ=UTC đối chiếu).
    Nguyên nhân lệch đã xác định: `recoverVa` dùng `getUTCDate/getUTCMonth` trên
    `Date` do SheetJS parse theo giờ LOCAL, nên TZ máy đổi → 5 ca VA lật kết quả.
  - **Cờ CLI:** `--write` (mặc định vẫn dry-run), `--key <path>`; key lấy từ
    `--key` → `GOOGLE_APPLICATION_CREDENTIALS` → mặc định
    `/home/openchamber/workspaces/pk-mat-service-account.json`. Key phải NGOÀI
    repo; thiếu key thì từ chối **trước** batch đầu tiên (không ghi nửa vời).
  - **Ghi Firestore:** `firebase-admin` (dynamic import), project
    `pk-matcauvong-emr`, database `(default)`, batch tối đa **500 op/batch**,
    `set()` đúng mapping dry-run. Whitelist collection:
    patients/appointments/encounters/refractions/medicines/prescriptions/
    slot_counters — **KHÔNG** tạo `share_tokens`, **KHÔNG** chạm
    `staff_users`/`clinic_config`/hệ cũ.
  - **ISO→Timestamp:** chuỗi ISO datetime đầy đủ (…Z) convert
    `Timestamp.fromDate` đệ quy trong object/array; chuỗi ngày thuần
    `YYYY-MM-DD` (dob/visitDate/scheduledDate) giữ nguyên string.
  - **BẮT BUỘC TZ:** mọi lần chạy migrate (dry-run LẪN `--write`) phải đặt
    `TZ=Asia/Ho_Chi_Minh`; script in cảnh báo nếu TZ khác. Lý do: giữ
    fingerprint khớp báo cáo đã duyệt ef2ca0a4bc28bf2e.
  - Kiểm chứng: dry-run lại sau sửa vẫn **ef2ca0a4bc28bf2e**, counts không đổi;
    `--write` với key không tồn tại bị từ chối trước khi ghi. `npm run lint` 0
    lỗi, `npm run typecheck` 0 lỗi, `npm run build` pass, `npm run test:unit`
    **144/144 pass**. Rules test **chưa chạy được trên máy này vì thiếu Java,
    chờ CI kiểm chứng**.

- **migrate-004b (2026-12-08, commit `f7e8705`):** fix decode CSV codepage
  **65001** (UTF-8) — hết mojibake tiếng Việt, **0 marker mojibake**.
  - Dry-run fingerprint **7395ffa0da4fddc1**; counts 8 patients / 10 encounters /
    7 refractions / 8 appointments / 61 medicines / 2 prescription groups /
    slot_counters 0.
  - Exceptions **29** (không 36: 7 ca `unknown_gender` biến mất vì "Nữ" parse
    đúng thành F); NEEDS_REVIEW **25/61**.

- **migrate-004 (2026-12-08, commit `fde634a`):** ép `needsReview=true` cho đủ
  61 thuốc (quyết định 7A của user).
  - Dry-run `TZ=Asia/Ho_Chi_Minh` → fingerprint **010e59e66d28400e** (khác
    7395ffa0da4fddc1 — đổi là đúng vì thêm field); NEEDS_REVIEW **61/61**,
    `legacyRawUsage` đủ **61/61**.
  - Counts và exceptions 29 giữ nguyên; CI #32 **Status Success** (54s).

- **refraction-fix-001 bước 1/5 (2026-12-08 10:49 UTC):** đọc tương thích 7 doc
  migrate + Canonize-on-write (không sửa/xóa doc `rx_...`, không tự điền
  `SV_Glasses`).
  - `Refraction.lensType` → `LensType | null`; `lensFieldVisibility` nhận
    `null | undefined`; `validateRefraction` bắt buộc loại tròng khi lưu
    (Q1=1A, kể cả `''`/`null`).
  - Thêm module thuần `src/core/refraction/merge.ts`: doc id === encounterId
    thắng tuyệt đối; gộp 3 tầng doc migrate theo `updatedAt`; giữ `lensType`
    null; nối `instructions`; metadata read-only `isMigratedView`,
    `sourceDocIds`, `presentLayers`; `groupRefractionsByEncounter`.
  - Kiểm chứng: lint pass, unit **226/226 pass** (17 file). Typecheck/build còn
    đúng 1 lỗi `ClinicPage.tsx:2770` (chặn in khi `lensType` null — bước sau).

- **refraction-fix-002 bước 2/5 (2026-12-08 10:57 UTC):** repository đọc tương
  thích ngược 7 doc migrate + Canonize-on-write.
  - `getRefraction`: fast-path `refractions/{encounterId}` (1 read); fallback
    query `encounterId ==` + `limit(10)` rồi `mergeEncounterRefractions`
    (giữ `isMigratedView`/`sourceDocIds`).
  - `getOldRx(patientId, excludeEncounterId?)`: `limit(15)`, gộp theo
    encounterId, chỉ trả lượt có `hasFinalRxData`; bỏ qua doc old/objective lẻ.
  - `listRxHistory`: `limit(min(max*3+5, 60))`, gộp encounter, khử trùng ngày,
    sắp giảm dần; `finalRx` null khi tầng rỗng; chẩn đoán ưu tiên encounterId,
    fallback visitDate.
  - `createShareLinkForEncounter`: chỉ gửi `oldRx`/`finalRx` khi có dữ liệu thật.
  - `saveRefraction`: chưa có doc chuẩn → tạo `refractions/{encounterId}`
    version 1 (không sửa/xóa `rx_...`); đã có → update + optimistic locking như
    cũ; chặn `lensType` null/không hợp lệ (Q1=1A).
  - Vá typecheck `ClinicPage.resolveGlassesForPrint`: `lensType` null → không
    trả đơn để in (bước 3–4 hoàn thiện nhãn "Chưa xác định" + chặn nút in).
  - Kiểm chứng: lint/typecheck/build pass; unit **236/236** (18 file, +10 test
    repository dùng mock Firestore, không cần Emulator).

- **refraction-fix-003 bước 3/5 (2026-12-08 11:03 UTC):** printEngine + Portal
  an toàn với `lensType: null` (Q2=2A, Q3=3A).
  - `GlassesRxPrintData.lensType` → `LensType | null`; đơn kính in "Chưa xác
    định" thay vì crash `escapeHtml(null)`/tự điền `SV_Glasses`; bệnh án có
    Final Rx + lensType null cũng in "Loại tròng: Chưa xác định" và giữ
    `lensTypeNote`; chỉ có oldRx/objective thì không in "Đơn kính cuối" hay
    "Loại tròng"; cột ADD chỉ hiện khi có `addOd/addOs`.
  - LookupPage: bỏ fallback `SV_Glasses`, Portal hiển thị "Chưa xác định";
    finalRx null báo "Lượt khám này không có đơn kính.".
  - Thêm test null lensType cho print/lookup/data-quality (không lọt
    internalDoctorNote/dataQualityFlags/legacyRawVa).
  - Kiểm chứng: lint/typecheck/build pass; unit **243/243** (18 file).

- **refraction-fix-004 bước 4/5 (2026-12-08 11:16 UTC):** màn Khám xác nhận
  `lensType` cho ca migrate (Q1=1A, Q2=2A, Q3=3A).
  - `RefractionForm.lensType` → `LensType | ''`; form mới vẫn mặc định
    `SV_Glasses`, nhưng doc migrate `lensType` null → `''` (không fallback).
    Select có option "— Chưa rõ loại kính (cần xác nhận) —" + banner hổ phách
    trong khối Final Rx; Lưu bị validator chặn tới khi chọn loại tròng.
  - Tách `hasFinalRxFormData` (chỉ Final Rx: tờ Đơn kính, finalRx Portal, TTL
    90 ngày) và `hasAnyRefractionFormData` (cả 4 tầng: Old/Objective/Subjective
    luôn lên Bệnh án A4 & Portal). `resolveGlassesForPrint` trả
    `lensType: LensType | null`, không sinh tờ đơn kính khi không có Final Rx
    thật; `buildSharePayload` không gửi lensType khi finalRx null.
  - `In đơn kính (A4)` chặn khi `lensType === ''` hoặc không có Final Rx thật;
    Bệnh án / In trọn bộ không bị chặn. `handleLoadOldRx` kiểm tra
    `hasFinalRxData` (không chép đè bằng `emptyFinalRx()` truthy) và truyền
    `encounter.id` làm `excludeEncounterId`.
  - Ca `isMigratedView`: version khởi tạo 0 (Lưu đầu tạo
    `refractions/{encounterId}`, Canonize-on-write), không tự nạp Old Rx,
    không dirty khi mở; ghi chú mềm liệt kê tầng đã import. Drawer lịch sử ghi
    "Chưa xác định" khi lensType null.
  - Tách hàm thuần `src/core/refraction/clinicForm.ts` để test form↔record;
    kiểm chứng lint/typecheck/build pass, unit **256/256** (19 file, +13 test).

- **refraction-fix-005 bước 5/5 (2026-12-08 11:21 UTC):** thêm 4 Rules test
  cho doc migrate khúc xạ (`rx_N`, `lensType: null`, recordType old/objective/
  final): staff get/list/query theo `encounterId` = pass; update trực tiếp
  `rx_1` = deny (`encounterId != docId`); setDoc `refractions/{encounterId}`
  lensType `SV_Glasses` = pass; lensType null + finalRx có độ kính = deny
  (Q1=1A, giữ nguyên `firestore.rules`). Test chưa chạy local (máy không có
  Java/Emulator) — **chờ CI xác nhận**; lint/typecheck/unit 256/256/build
  đã pass local.

- **audit-plan-sync (2026-12-27, nhánh `audit/plan-sync-and-fixes`):**
  - Đối chiếu toàn bộ 3 file plan (`plan-neon-gap`, `plan-neon-reconcile`,
    `plan-neon-review-print`) với mã nguồn thực tế và đồng bộ code vượt plan
    vào 3 file plan (giữ nguyên `design-neon-2026-12-06.md` làm lịch sử).
  - Vá Rules (`firestore.rules`): thêm ranh giới từ cho regex tháng trong
    `isVaValue()` (hết chặn nhầm `"LogMAR 0.1"`) + chặn ngày `DD-MM-YYYY`/
    `DD.MM.YYYY`; cấm update encounter `cancelled`; giới hạn đơn thuốc ≤ 30
    dòng; validate `finalRx.prism`; chặn thêm `email`/`medicalHistory` trong
    `validSharePayload`; cấm bỏ thu hồi / hồi sinh `share_tokens` đã hết hạn.
  - Vá repository & validator: `booking.ts` gộp `customSlotTimes`/
    `customSlots` vào `getAvailability`; `clinic.ts` validate
    `secondaryPhone`/`nationalId` ở `createPatient`, chuyển `createEncounter`
    + `savePrescription` sang `writeBatch`, chặn sửa/kê đơn lượt `cancelled`
    và ghi `cancelledAt`; `refraction.ts` thêm cảnh báo mềm `|SPH| > 15 D` và
    `prism > 10 Δ`.
  - Vá print & UI/UX: `printEngine` in `patient.medicalHistory` + `ADD`/`PD`
    trong `oldRxExtraBlock` + dọn CSS `.page-break` thừa; `ClinicPage` sửa
    `handlePrintRx` `history` `5 → 20`, truyền `medicalHistory`, bỏ tự đánh
    dấu dirty khi auto-load Old Rx, thêm `beforeunload`; `MedicinesPage` bổ
    sung banner & khóa offline; `DashboardPage` khóa link Walk-in/Tiếp nhận
    khi offline; `BookPage` sửa chữ "trong phiên này" & thêm hotline ở "Lịch
    của tôi"; `LookupPage` ẩn thẻ Đơn thuốc rỗng & thêm nút `Thử lại`;
    `AuthGuard` chỉ hiện hint `seed:emulator` khi `IS_EMULATOR` & hiện email
    trên `AppLockOverlay`; gỡ nhãn `Phase 1` ở `AppHeader`/`index.html`; thêm
    `npm run test:unit` vào `.github/workflows/deploy.yml`.
  - Kiểm chứng local trên VM (Java 21): `lint` 0 lỗi, `typecheck` 0 lỗi,
    `test:unit` **257/257** (19 file), `test:rules` **80/80** trên Emulator,
    `build` pass (1.20s; main chunk 1,156 kB / 341 kB gzip).

## Chưa xong

- Đã in thử PDF A4 headless trên 3 ca giả (print-test-001..004): 8/9 PDF vừa 1
  trang, cả 3 bệnh án 1 trang; chỉ `ca1-don-thuoc` 2 trang (10 dòng thuốc). Còn
  cần in trên máy in A4 thật để chốt lề/ngắt trang.
- Migration: **import thật đã chạy xong ngày 8/12/2026** — 96 bản ghi (8 bệnh
  nhân, 10 encounter, 7 refraction, 8 appointment, 61 thuốc `NEEDS_REVIEW`,
  2 đơn thuốc); key service account đã xóa khỏi cả 2 máy. Script vẫn hỗ trợ
  dry-run (`migrate-002/004b/004`, fingerprint `010e59e66d28400e`, 61/61 thuốc
  `needsReview=true`) và lớp ghi thật `migrate-003` (`--write`, Admin SDK).
- Chưa có script `scripts/backup-firestore.mjs` + `scripts/cleanup-expired-tokens.mjs`
  tự động theo plan §8.1.1; chưa có các trang riêng `/#/clinic/patients`,
  `/#/clinic/schedule`, `/#/clinic/tokens`.
- **Trạng thái production (đã xác minh qua `gh` 27/12/2026):** 7/7 GitHub
  Secrets đã nạp (`VITE_FIREBASE_*` + `VITE_PUBLIC_ORIGIN`); CI và Deploy
  (GitHub Pages) của commit `034edfd` trên `main` đều **success**.
- **pk-deploy-002c/002d/003:** `firestore.rules` và **11/11** composite index
  đã lên production `pk-matcauvong-emr` (READY 2026-12-07 05:59 UTC). Auth
  user + claim + `staff_users` + `clinic_config/schedule` đã có thật.


## Bước tiếp theo

1. Xác nhận CI xanh (link Actions trong README) và cài Java cố định trên
   dell5468.
2. Tạo web app + Firestore DB trên project `pk-matcauvong-emr`, điền
   `.env.local`, tạo 1 tài khoản staff, gán claim `staff: true`.
3. In thử bệnh án/đơn kính/đơn thuốc ra PDF trên Chrome (Save as PDF) và máy
   in A4 thật để chốt lề/ngắt trang.
4. Rà các ngoại lệ còn lại sau import thật (8/12/2026): 61 thuốc
   `NEEDS_REVIEW` (rà trực tiếp trên `/#/clinic/medicines`), guardian/trùng hồ
   sơ, appointment mồ côi/mơ hồ, xác nhận `lensType` cho 7 doc khúc xạ migrate.

## Ghi chú tài liệu

- `docs/design-neon-2026-12-06.md` hầu như **không sửa**: đây là bản lưu thiết
  kế Neon gốc, Phần A là lịch sử; mục "Quyết định chốt" ở cuối file + Phần B đã
  ghi quyết định thắng Phần A (dùng `slot_counters`). Việc còn tên collection cũ
  trong file này là chủ ý, không phải sót. Ngoại lệ 6/12/2026: đã sửa các vị trí
  Google Sign-In → Email/Password thuần và ghi ONLINE-ONLY thay offline-tolerant.

## Cần quyết

- pk-deploy-003: **đã giải quyết** câu index của 002d — IAM (Cloud Datastore
  Index Admin) lan truyền xong, 11/11 index READY qua Firestore Admin API; không
  cần Console hay danh tính khác. Deploy production không còn câu mở.

- migrate-002 (chốt user 6/12) đã giải quyết 3 câu cũ: (1) giữ đủ **7 doc**
  khúc xạ theo từng dòng nguồn; (3) ghép appointment theo tên không dấu + SĐT
  (7 khớp, 1 mơ hồ để null); (5) đã thêm `dataQualityFlags`/`legacyRawVa` vào
  schema + validator. Còn lại trước khi viết import thật:
  1. `Treatment_Plan` cũ đang đổ vào `internalDoctorNote`, `treatmentPlan = ""`
     (theo chốt §7.4). Xác nhận có muốn in/hiện các nội dung này không.
  2. 1 trẻ <72 tháng thiếu guardian và 1 cặp hồ sơ trùng tên+DOB cùng SĐT cần
     bổ sung/tách tay; Rules sẽ chặn import nếu chưa xử lý.
  3. Rules/app hiện giả định `refractions/{encounterId}` (doc id = encounterId)
     và `lensType` bắt buộc enum; doc migrate-002 dùng id riêng + `lensType`
     null. Cần chốt cách ghi thật (đổi Rules/app hay thêm nhánh import).
  4. Timestamps dry-run là ISO string; lớp ghi thật phải convert Firestore
     Timestamp.
- Không có mục mới từ clinic-001. Bốn điểm plan-neon-gap §8.2 đã chốt
  6/12: Email/Password thuần (không Google), `clinicInfo` theo văn bản bác sĩ,
  `guestDob` tùy chọn, ca `Examining` giữ `in_progress`.
- refraction-002b không phát sinh câu hỏi mới: nút nhanh ở Dashboard mặc định
  30 ngày, chỉ hiện lựa chọn 90 ngày khi lượt khám có đơn kính; QR luôn dùng
  `VITE_PUBLIC_ORIGIN` (mặc định domain production).
- Hai điểm cũ vẫn giữ: ID counter `slot_counters/{YYYY-MM-DD_HHmm}` (không dấu
  hai chấm); "Lịch của tôi" dùng `localStorage` + `get` từng lịch (không mở
  `list` cho anonymous).
- Ghi chú triển khai: Rules `prescriptions` chỉ cho role `owner|doctor`; nếu
  sau này thêm nhân viên tiếp đón thuần `staff` thì cần chốt role riêng trước
  khi mở quyền ghi đơn.
- refraction-002a (đã chốt, không còn câu hỏi): chỉ gia hạn token khi còn hạn
  (`revoked == false` && `expiresAt > now`) trên cùng tokenId; hết hạn/bị thu
  hồi thì sinh tokenId mới. `history` trong payload hiện lấy từ `refractions`
  (diagnoses để rỗng) — cổng tra cứu task sau có thể đổi sang đọc `encounters`
  nếu cần chẩn đoán.
- `VITE_PUBLIC_ORIGIN` (tùy chọn) quyết định domain trong QR; mặc định
  `https://pk.matcauvong.com`. Cần điền domain thật trước khi deploy.
- lookup-001: Rules chỉ cho anonymous `get` token còn hạn + chưa thu hồi nên
  client không thể phân biệt “không tồn tại / hết hạn / đã thu hồi” (đều
  `permission-denied`); Portal dùng một thông báo chung `denied`. Nếu cần
  thông báo khác nhau thật sự thì phải thêm kênh trạng thái công khai (đánh
  đổi nguy cơ dò token) — cần chốt trước khi mở rộng.
- print-001 không phát sinh câu hỏi kiến trúc mới. Chỉ còn việc in thử PDF thật
  trên Chrome/máy in A4 để chốt lề và ngắt trang (môi trường agent không có
  trình duyệt đồ họa).
- print-fix-004: Portal từng giữ dòng “Bản in từ Cổng tra cứu — Link hết hạn
  sau N ngày (đến DD/MM/YYYY)”. **Đã giải quyết ở print-fix-005 (7/12/2026):**
  user chốt Portal dùng dạng ngắn “QR hết hạn ngày DD/MM/YYYY”, đồng nhất nhãn
  dưới QR bản clinic (Portal vẫn không in QR).
- print-fix-001: **viện dẫn pháp lý chưa chắc** giữ nguyên hành vi hiện tại, cần
  bác sĩ/Muse xác nhận trước khi đổi: (a) số hiệu Mẫu/Phụ lục của TT 32/2023
  cho bệnh án ngoại trú; (b) quy tắc đệm `0` cho thuốc kiểm soát đặc biệt (task
  chỉ áp dụng đệm `0` cho thuốc thường); (c) câu chữ chính xác về tuổi/số tháng
  tuổi và Chẩn đoán trên đơn theo TT 52/2017 (đã áp dụng theo hướng dẫn review).
