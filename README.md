# PK Mắt Cầu Vồng — EMR (Phase 1)

Hồ sơ điện tử phòng khám mắt, static SPA: **Vite + TypeScript + React**,
**Firebase Auth/Firestore (Spark, 0 Cloud Function)**, Tailwind đóng gói lúc build.
Một bản build chạy được cả GitHub Pages và dell5468 nhờ `base: './'` + HashRouter.

> Repo có app shell, types, Firestore Rules, test Rules, **module Đặt lịch**,
> **module Tiếp nhận + Khám lâm sàng + Đơn thuốc**, **module Khúc xạ + Kèm
> đơn kính + QR**, **cổng tra cứu chỉ-đọc** và **in A4 client-side** (bệnh án /
> đơn kính / đơn thuốc). Migration còn là placeholder. Xem mục "Chưa có".

## Yêu cầu

- Node 22+ (khuyến nghị), npm 10+
- Java 11+ nếu chạy Firestore Emulator (CI dùng Temurin 21)
- Không cần project Firebase thật để chạy dev: dùng Emulator Suite

## Chạy local

```bash
npm install
cp .env.example .env.local   # điền sau; với Emulator có thể để trống
npm run emu                  # Firestore :8080, Auth :9099 (terminal 1)
npm run seed:emulator        # tạo tài khoản staff + claim staff:true (terminal 2)
npm run dev                  # Vite (terminal 3)
```

`npm run seed:emulator` tạo user `bacsi@pk-mat.local` với mật khẩu mặc định
`CauVongMat2026!@#` (17 ký tự) và claim `{ staff: true, role: "owner" }`, khớp
helper `isStaff()`/`hasRole()` trong Rules. Override bằng `SEED_STAFF_EMAIL`,
`SEED_STAFF_PASSWORD` (≥16 ký tự), `SEED_STAFF_UID`. Script chỉ dùng cho Auth
Emulator, không dùng production.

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
Hiện có **257 unit test** (19 file) và **80 Rules test** (gồm booking,
clinic, refraction, BCVA, lookup, danh mục thuốc, doc migrate khúc xạ và
siết Rules audit-plan-sync: regex `LogMAR`, cấm sửa/mở lại encounter
`cancelled`, giới hạn đơn thuốc ≤30 dòng, cấm bỏ thu hồi/gia hạn token hết
hạn, chặn `email`/`medicalHistory` trong share payload, kiểm tra `prism`
`finalRx`; xem lịch sử trong `docs/STATE.md`).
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
- Rules **siết `slotTime`**: slot phải đúng bước 30 phút, `slotStartAt` khớp
  chính xác `scheduledDate` + `scheduledSlot` theo giờ VN (UTC+7), và thuộc
  `clinic_config/schedule.allowedSlotsByWeekday` (key `"1"`..`"7"`, 1 = T2 …
  7 = CN; chưa có doc thì fallback T2–T6 18–21h / T7–CN 8–11h & 14–17h) hoặc
  `schedule_overrides/{date}.customSlotTimes`. `saveWeeklyHours` /
  `saveScheduleOverride` tự sinh 2 trường bung sẵn này.
- Khách tự hủy trước giờ hẹn: 1 transaction đổi `status` sang `cancelled` và
  giảm counter đúng 1 kèm `cancelledApptId` (khớp `ownerCancel` +
  `cancelCounterLinked`).
- Trang đặt lịch **online-only**: mất mạng hiện “Mất kết nối mạng — hệ thống
  tạm dừng, vui lòng kết nối lại” và khóa nút đặt/hủy; transaction không chạy
  khi offline. Toàn app dùng **`browserLocalPersistence`** (AuthGuard đã bỏ
  session persistence), không có cancel token/link riêng.
- "Lịch của tôi" chỉ liệt kê lịch của phiên hiện tại. Rules **cấm anonymous
  `list` appointments**, nên repository lưu ID lịch đã đặt theo UID trong
  `localStorage` rồi `get` từng document (chủ lịch được `get`), không query
  toàn bộ collection. Danh sách **che mờ SĐT** (`0912***678`), không hiện
  ngày sinh/ghi chú, có nút **“Xóa danh sách trên máy này”** (chỉ xóa key
  `localStorage` local). Thẻ xác nhận nhắc hotline/Zalo **0973792103** khi
  khách mở từ Zalo/Facebook hoặc đổi thiết bị.

## Khu vực phòng khám (`/clinic`)

- **Auth staff tối thiểu:** Email/Password thuần (không Google Sign-In), yêu cầu
  Custom Claim `staff:true`; phiên staff bền qua reload bằng
  `indexedDBLocalPersistence` + `browserLocalPersistence` (chỉ token đăng nhập,
  không phải cache dữ liệu). Sau **30 phút không thao tác**, App Lock Overlay
  khóa màn hình (giữ phiên Auth); mở khóa **chỉ khi online** bằng
  `reauthenticateWithCredential`. Mật khẩu staff tối thiểu **16 ký tự**.
  Route `/clinic/*` đi qua `AuthGuard`.
- **ONLINE-ONLY theo quyết định user 6/12/2026 (thay offline-tolerant cũ):**
  mất điện/mất mạng là dừng khám; Firestore không bật offline persistence,
  không có hàng đợi ghi hay badge “chờ đồng bộ”.
- **Dashboard `/clinic`:** hàng đợi hôm nay realtime (`onSnapshot`
  `encounters` có `visitDate == hôm nay`, `status == in_progress`,
  `orderBy queueOrder`), badge **Online / Mất kết nối** + banner đỏ khi offline,
  danh sách lịch hẹn hôm nay + nút **No-show** cho lịch `booked` quá giờ > 30
  phút. Thêm khối **Lượt khám đã hoàn tất hôm nay** với nút nhanh **Copy link
  QR** (chọn 7/30 ngày; 90 ngày chỉ hiện khi lượt khám có đơn kính), disable khi
  offline. Nút “Tiếp nhận trực tiếp (Walk-in)” mở `/clinic/new`.
- **Tiếp nhận theo SĐT:** trả **toàn bộ** hồ sơ dùng chung SĐT (gia đình) để
  chọn đúng người, hoặc tạo hồ sơ mới. Trẻ **< 72 tháng** bắt buộc đủ
  tên/quan hệ/SĐT người giám hộ (validator + Rules).
- **Một màn hình khám liền mạch `/clinic/:encounterId`:** lý do khám, bệnh sử,
  tiền sử, **VA tự do ≤30 ký tự** (UC/CC/PH + hàng **BCVA** với
  `bcVaSource`), IOP 0–80, khám thực thể **9 bộ phận OD/OS** (gộp
  `irisPupil`, thêm `motilityOrbit`) + phát hiện khác, nút **Chép OD → OS**
  (có xác nhận, hoàn tác trong phiên), chẩn đoán, **kế hoạch điều trị**, **ghi
  chú nội bộ** (viền đứt, không in/không vào QR), **cân nặng**, hẹn tái khám,
  đơn thuốc động (chọn từ `medicines` hoặc gõ tay).
- **Lưu an toàn:** `updateDoc` từng phần; `saveEncounter` kiểm tra `version`
  mềm, lệch báo *“Hồ sơ vừa được sửa, tải bản mới”*. Offline: banner đỏ + khóa
  mọi nút lưu/in; không còn hàng đợi ghi offline.
- **Đơn thuốc:** ghi atomic 1 doc `prescriptions/{encounterId}`; **chỉ role
  `owner|doctor`** (staff thuần bị Rules + repository từ chối). Mỗi dòng có
  `lineId` riêng (không gộp trùng `medicineId`); route OD/OS/OU/PO/OTHER.
  Bệnh nhi **< 72 tháng** bắt buộc `weightKg` (>0, ≤250, 1 chữ số thập phân)
  — validator + Rules chặn cứng khi thiếu.
- ID lượt khám dùng Firestore auto-ID; `queueOrder = Date.now()`;
  `patientSnapshot` denormalize để dashboard không N+1.

## Khúc xạ + đơn kính (`/clinic/:encounterId`)

- Khối **Khúc xạ** nằm ngay dưới phần khám lâm sàng, 3 tầng **Old Rx /
  Objective / Final Rx**; mỗi mắt OD/OS nhập SPH/CYL/AXIS, ADD, PD xa/gần, VA
  sau kính. Nút **Tải Old Rx từ lần gần nhất** lấy `refractions` mới nhất của
  bệnh nhân (query `patientId` + `visitDate desc limit 1`).
- Chọn **8 loại tròng** (`SV_Glasses`, `Bifocal`, `Progressive`,
  `Myopia_Control`, `SV_Contact`, `Progressive_Contact`, `Ortho_K`, `Other`);
  trường ADD/PD/BC-DIA-Hãng-Lịch đeo tự ẩn/hiện theo loại tròng.
- **Lăng kính (prism) tùy chọn** trong khối thu gọn “+ Thêm lăng kính”:
  công suất 0.25–20 Δ bước 0.25 (cảnh báo mềm khi > 10 Δ), gốc BI/BO/BU/BD,
  bắt buộc đủ cặp; chỉ hiện với nhóm kính gọng, ẩn với áp tròng/Ortho-K, không
  cộng dồn vào SPH/CYL. Chỉ in hàng **Lăng kính** khi có dữ liệu.
- **Old Rx** có thêm **PD gần** (38–78 mm, bước 0.5; luôn ≤ PD xa 40–80 mm);
  nút **Tải Old Rx** map cả `pd` và `pdNear` từ đơn kính gần nhất.
- **Lưu khúc xạ** ghi `refractions/{encounterId}` tách khỏi encounter, có
  `version` +1 (optimistic locking mềm). Online-only: mất mạng trả lỗi ngay.
- Khối **Link & Mã QR tra cứu** độc lập với nút In: chọn hiệu lực **7 / 30 / 90
  ngày** (90 chỉ khi lượt khám có đơn kính), tạo token rồi copy URL; tự khóa khi
  mất mạng. **In đơn kính (A4)** dùng mã QR đã tạo, sinh 100% tại trình duyệt
  bằng thư viện `qrcode` (SVG), URL chỉ
  `https://<domain>/#/lookup?t=<tokenId>` — không có Encounter_ID/Patient_ID/
  SĐT/tên. Nút in và nút tạo token đều bị khóa khi mất mạng.
- Token lưu ở `share_tokens/{tokenId}` (**32 byte base64url = 256-bit, 43 ký
  tự**), mặc định 30 ngày, `revoked: false`; thu hồi bằng `revoked: true` (link
  chết tức thì). Chỉ **gia hạn trên cùng tokenId** khi token còn hạn
  (`revoked == false` và `expiresAt > now`); token đã hết hạn/bị thu hồi luôn
  sinh tokenId 256-bit mới. Rules ép `expiresAt` không quá 90 ngày kể từ
  `request.time` ở cả create và update. Truy vết `ttlDays/updatedAt/updatedBy/
  extendedAt/extendedBy/revokedAt/revokedBy` trên doc token.
- Domain QR lấy từ `VITE_PUBLIC_ORIGIN` (tùy chọn), mặc định
  `https://pk.matcauvong.com`.

## Cổng tra cứu (`/lookup?t=`)

- Mở bằng QR hoặc dán link/mã; **không cần đăng nhập**, chỉ đọc. Không dùng
  SĐT + năm sinh, không SMS OTP, không Custom Token.
- Repository `core/repositories/lookup.ts` chỉ `getDoc` đúng một
  `share_tokens/{tokenId}`; **không query/list** collection này từ anonymous
  (Rules cấm để chống vét token). Token không tồn tại/hết hạn/đã thu hồi đều bị
  Rules từ chối; Portal hiện hướng dẫn liên hệ PK cấp link mới, không hiện dữ
  liệu cũ.
- Hiển thị định danh tối thiểu (`patientCode/fullName/dob/gender`), chi tiết
  lượt khám (chẩn đoán, hướng xử trí + hẹn tái khám, BCVA `va.bcOd/bcOs`,
  nhãn áp, tóm tắt khám thực thể), đơn kính (`refractions.finalRx`), đơn thuốc,
  lịch sử tóm tắt tối đa 20 lần (ngày, chẩn đoán, Final Rx), hạn dùng và nút
  **In / Lưu PDF** (`window.print`). Payload **0 PII liên hệ**, không có
  `internalDoctorNote`.
- ONLINE-ONLY: mất mạng hiện “Tra cứu cần kết nối mạng” và khóa thao tác.
- Trong `/clinic/:encounterId`, staff thấy **danh sách link đang hoạt động**
  của lượt khám, nút **Copy**, **Thu hồi 1 chạm**; nút **Tạo link mới / gia
  hạn** 7/30/90 ngày (90 chỉ khi có đơn kính), tái dùng `createShareToken`.

## In ấn A4 (client-side)

- Mọi giấy in dùng **cùng một printEngine** (`src/core/printEngine/`), khổ
  **A4** (`@page { size: A4; margin: 12mm }`), `break-inside: avoid` cho từng
  khối/bảng, không Cloud Function, không lưu file PDF.
- Ba mẫu dùng chung cho staff và bệnh nhân:
  - **Bệnh án** (`MedicalRecordPrint`): định danh, lý do khám, BCVA
    `encounters.va.bcOd/bcOs`, nhãn áp, khám 9 bộ phận, chẩn đoán, tóm tắt đơn
    kính/đơn thuốc, **Hướng xử trí & Tư vấn** (`treatmentPlan`, ẩn nếu rỗng),
    hẹn tái khám.
  - **Đơn thuốc** (`PrescriptionPrint`): bảng thuốc + liều + cách dùng + lời
    dặn; dòng **Cân nặng** khi trẻ < 72 tháng (`14,5 kg` hoặc `......... kg`).
  - **Đơn kính** (`GlassesRxPrint`): bảng OD/OS, chỉ in hàng **Lăng kính** khi
    có dữ liệu; VA lấy `finalRx.vaOd/vaOs`.
- Khám thực thể: nếu mọi bộ phận đã nhập đều “Bình thường”/“BT” thì in 1 đoạn
  gọn liệt kê đủ tên; có bất thường thì in bảng 3 cột **Bộ phận | OD | OS** chỉ
  cho bộ phận khác thường + dòng liệt kê các bộ phận còn lại. Bộ phận bỏ trống
  **không** bị gộp vào câu “Bình thường”.
- Staff: nút **In bệnh án (A4)**, **In đơn thuốc (A4)**, **In đơn kính (A4)**
  trong `/clinic/:encounterId`. Mỗi lần in mở cửa sổ A4 có đúng **1 nút
  “In / Lưu PDF”** gọi `window.print()` — chọn *Save as PDF* của trình duyệt.
  In đơn kính tạo/gia hạn `share_tokens` (7/30/90 ngày) và QR local; bệnh án /
  đơn thuốc tái dùng token còn hạn hoặc tạo/gia hạn theo mức đang chọn (mặc
  định 30 ngày).
- Cổng tra cứu: nút **In / Lưu PDF** in gộp 3 tờ cho lượt đang xem ở
  `mode: 'portal'` — **ẩn hoàn toàn** SĐT, địa chỉ, CCCD/định danh và khối
  người giám hộ; **không vẽ QR**, thay bằng dòng *“Bản in từ Cổng tra cứu —
  Hiệu lực đến DD/MM/YYYY”*. `internalDoctorNote` không in ở cả hai mode.
- ONLINE-ONLY: mất mạng thì nút in bị khóa và hiện thông báo; QR luôn sinh
  local (không gọi API ngoài). Font dùng Times New Roman / Liberation Serif /
  DejaVu Serif có sẵn, không tải font ngoài nên tiếng Việt không lỗi.
- Tiêu đề phòng khám đọc động từ `clinic_config/schedule.clinicInfo`; chạy
  `npm run seed:emulator` để seed đúng giá trị (Phòng khám Mắt Cầu Vồng ·
  `0973792103` · `BS CK1 Ngô Hữu Thế` · giờ mở cửa).

## Migration từ Sheets (migrate-002 — dry-run)

Script `scripts/migrate-from-sheets.ts` đọc **file export đóng băng** (`.xlsx`
hoặc thư mục CSV) và map sang schema Firestore. Mặc định vẫn là dry-run,
nhưng đã có cờ `--write` + `--key` (migrate-003). **Import thật đã chạy xong
ngày 8/12/2026** — 96 bản ghi (8 bệnh nhân, 10 encounter, 7 refraction,
8 appointment, 61 thuốc `NEEDS_REVIEW`, 2 đơn thuốc); key service account đã
xóa khỏi cả 2 máy.

```bash
# Mặc định đọc /home/thebom/pk-mat-migration/source/ và ghi ra ../out/
npm run migrate:dry-run

# Chỉ định nguồn/đầu ra (BẮT BUỘC nằm ngoài repo)
npx tsx scripts/migrate-from-sheets.ts --dry-run \
  --source /duong/dan/export.xlsx \
  --out /duong/dan/out
```

- Nguồn và đầu ra **tuyệt đối không đặt trong repo**; script tự từ chối nếu
  đường dẫn nằm trong repo. Không commit `.xlsx`, `.csv`, report hay PII.
- Kết quả ngoài repo: `migration_dryrun_report.md` (đếm + bảng delta so với
  migrate-001 `f666612` + exceptions, không PII đầy đủ),
  `migration_exceptions.csv` (chi tiết để xử lý tay),
  `medicines_mapping_review.csv` (Pha 1 rà `Default_Usage`).
- Map: Patients → `patients` (opaque ID, giữ `legacyPatientId`, chuẩn hóa SĐT,
  `guardian = null` + exception nếu trẻ <72 tháng); Appointments →
  `appointments` + `slot_counters` (chỉ lịch tương lai); lịch nghỉ →
  `clinic_config/schedule.holidays` (chỉ ngày tương lai); Medicines →
  `medicines`; Encounters → `encounters` (ca `Examining` → `in_progress`);
  Prescriptions gom nhóm `prescriptions/{encounterId}`.
- **Refractions (migrate-002):** mỗi dòng nguồn = **1 doc riêng** (7 dòng → 7
  doc, không gộp theo `Encounter_ID`). Doc id lấy từ legacy row id nếu có, nếu
  không thì `encounter legacy + tầng Rx (old/objective/final) + chỉ số dòng`;
  mỗi doc giữ `encounterId` + `recordType`, BCVA/ADD map như migrate-001.
- **Lịch hẹn thiếu `Patient_ID`:** ghép bệnh nhân theo tên không dấu
  (`normalizeName`) + SĐT đã chuẩn hóa; CHỈ ghép khi khớp duy nhất 1 hồ sơ.
  Khớp → gắn `dataQualityFlags: ['appointment_matched_by_name_phone']`; nhiều
  hồ sơ/không khớp → `patientId = null` + exception
  `appointment_patient_ambiguous` / `appointment_patient_not_found`.
- **Không tự điền dữ liệu cũ thiếu/bẩn:** `Lens_Type`, SĐT bẩn, giới tính lạ,
  trạng thái encounter lạ, quantity thiếu → để `null` + exception (không tự
  map `SV_Glasses`/`O`/`in_progress`/`0`).
- **2 field kiểm toán nội bộ trong schema:** `dataQualityFlags?: string[]` và
  `legacyRawVa?: Record<string, string>` trên `Encounter`/`Refraction`
  (`Appointment` chỉ có `dataQualityFlags`). Validator
  `src/core/validators/dataQuality.ts` chỉ nhận cờ
  `va_inferred_from_date`, `appointment_matched_by_name_phone`; Rules chặn 2
  field này trong `share_tokens.payload`; không in lên A4, không hiện Portal.
- VA bị Sheets đổi thành Date: khôi phục `X/10` khi khớp mẫu rõ ràng, gắn
  `dataQualityFlags: ['va_inferred_from_date']` + `legacyRawVa`; mơ hồ →
  `[Cần đối chiếu: <raw>]` + exception.
- Thuốc chạy **2 pha**: Pha 1 dry-run tách `Default_Usage` và xuất file rà tay;
  Pha 2 chỉ import từ file bác sĩ đã duyệt 100% và từ chối nếu còn thuốc active
  thiếu `unit`/`defaultDosage`/`defaultFrequency`.
- Import thật đã chạy 1 lần ngày 8/12/2026 (96 bản ghi, key đã xóa khỏi cả
  2 máy); chạy lại chỉ nên dùng dry-run để đối chiếu.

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
  components/          AppHeader, EmptyState, AuthGuard (staff login + idle lock)
  pages/               Dashboard (/clinic), Book, Clinic (/clinic/:encounterId), Lookup
  core/
    firebaseClient/    init từ VITE_FIREBASE_*, Emulator khi DEV, Anonymous Auth
    repositories/      booking, clinic, refraction, lookup (Portal chỉ-đọc)
    lookup/            logic thuần token + dựng share payload (unit test)
    validators/        booking (SĐT/ngày/slot) + clinical (VA, IOP, giám hộ <72th)
    printEngine/       in A4 client-side (bệnh án / đơn kính / đơn thuốc) + QR local
  types/               schema Firestore (patients, encounters, prescriptions, ...)
scripts/               seed-emulator.mjs (Auth Emulator) + migrate-from-sheets.ts (dry-run)
test/unit/             unit test booking + clinical + lookup (không cần Emulator)
test/rules/            test Firestore Rules trên Emulator
firestore.rules        Rules single-operator (Custom Claim staff:true)
firestore.indexes.json composite indexes
firebase.json          Firestore + emulators (8080/9099)
```

## Quyết định đã chốt (không đổi trong scaffold)

Spark thuần 100% · 0 Cloud Function · single-operator (`staff:true`) ·
đăng nhập staff **Email/Password thuần** (không Google), mật khẩu ≥16 ký tự ·
**ONLINE-ONLY theo quyết định user 6/12/2026 (thay offline-tolerant cũ)** ·
subdomain `pk.matcauvong.com` ·
tên collection snake_case theo plan-neon-gap §7 (`share_tokens`, `staff_users`,
`clinic_config`, `schedule_overrides`, `slot_counters`) ·
mọi giấy in A4 · QR **256-bit** mặc định 30 ngày, đơn kính tới 90 ngày
(xem lượt đó + lịch sử tóm tắt) ·
giữ cổng tra cứu tối thiểu · kho/bán hàng để Phase 2 ·
khách tự hủy lịch trước giờ hẹn (chỉ chủ lịch; counter giảm đúng 1) ·
bộ đếm slot chỉ dùng `slot_counters` (bỏ hẳn kiểu đếm theo ngày của Phần A) ·
migrate giữ cả bản ghi test (không làm trong đợt này).

## Chưa có (cần làm ở bước sau)

- In thử PDF thật trên Chrome/máy in A4 để kiểm khổ giấy (môi trường dev hiện
  chưa có trình duyệt đồ họa), PWA.
- Migration dữ liệu từ Sheets: **đã import thật xong ngày 8/12/2026** — 96
  bản ghi (8 bệnh nhân, 10 encounter, 7 refraction, 8 appointment, 61 thuốc
  `NEEDS_REVIEW`, 2 đơn thuốc), key service account đã xóa khỏi cả 2 máy; còn
  rà ngoại lệ tay + 61 thuốc `NEEDS_REVIEW` + xác nhận `lensType` 7 doc khúc
  xạ migrate.
- Project Firebase `pk-matcauvong-emr` đã tạo (Spark, chưa có web app /
  Firestore DB / billing) và config thật.
- App Check, backup cron trên dell5468, deploy production.
