# Review thiết kế & code bản in A4 — PK Mắt Cầu Vồng (Lượt 5)

Đối chiếu tài liệu thiết kế ([design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md), [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md), [plan-neon-reconcile-old-note-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-reconcile-old-note-2026-12-06.md), [ARCHITECTURE_BRIEF.md](file:///home/thebom/pk-mat/ARCHITECTURE_BRIEF.md)) với code hiện tại trong `/home/thebom/openchamber/workspace/pk-mat/` và bộ quyết định ngày 6/12/2026.

---

## 0. Bảng tổng kết

| # | Hạng mục kiểm tra | Nhóm | Verdict | Mức độ | Tóm tắt nguyên nhân chính |
|---|---|---|---|---|---|
| 1 | Đơn thuốc — mục **Chẩn đoán** (TT 52/2017/TT-BYT) | 1 | **THIẾU** | **P0** | `PrescriptionPrintData` và `renderPrescription` không có trường `diagnoses`. |
| 2 | Tuổi / **Số tháng tuổi (`XX tháng`)** cho trẻ `< 72 tháng` trên cả 3 giấy | 1 | **THIẾU** | **P0** | `patientBlock` chỉ in `Ngày sinh`, không in tuổi/tháng tuổi dù đã có hàm `ageMonthsAt`. |
| 3 | Dòng hạn dùng dưới mã QR ghi rõ **số ngày hết hạn** | 1 | **SAI** | **P0** | `printEngine` có hỗ trợ `tokenTtlDays`, nhưng cả 3 nút In ở `ClinicPage` và `LookupPage` đều **quên truyền `tokenTtlDays`**, khiến bản in luôn rơi về `"Hiệu lực đến DD/MM/YYYY"`. |
| 4 | Thị lực (`VA`) trên Bệnh án — mất **UC / CC / PH** | 1, 3 | **THIẾU** | **P0** | `vaBlock` chỉ in 1 dòng `BCVA`, vứt sạch 3 hàng `UC`, `CC`, `PH` đã nhập trên màn hình. |
| 5 | Thông số **Áp tròng / Ortho-K** (`BC/DIA/Hãng/Lịch đeo`) trên Đơn kính | 2 | **THIẾU** | **P0** | Có trên màn hình Khúc xạ và lưu DB, nhưng không truyền và không in lên `GlassesRxPrint` / Bệnh án / Portal. |
| 6 | Định dạng **PD** (lặp ở cả 2 cột OD/OS) & **AXIS** (in `.00`) trên Đơn kính | 2 | **SAI** | **P0** | `glassesTable` in `PD xa: 62.00 | 62.00` (gây nhầm PD 1 mắt vs 2 mắt) và `AXIS: 90.00` thay vì `90°`. |
| 7 | `lensTypeNote` (tên dòng tròng) không lên Đơn kính khi in từ phòng khám | 2 | **SAI** | **P0** | `handlePrintRx` ở `ClinicPage` quên truyền `lensTypeNote: input.lensTypeNote`. |
| 8 | `generalAdvice` (Lời dặn chung) & câu **"Mang theo đơn này khi tái khám"** | 1 | **THIẾU** | **P0** | `ClinicPage` không có ô nhập `generalAdvice`, `savePrescription` hard-code `''`; chân đơn thuốc thiếu câu mang theo đơn. |
| 9 | Lỗi kích hoạt **`window.print()` 2 lần** liên tiếp | 3 | **SAI** | **P0** | `wrapDocument` gọi `window.print()` ở 250ms **và** `openPrintWindow` gọi lại `win.print()` ở 300ms. |
| 10 | Ngắt trang CSS (`section { break-inside: avoid }` + thiếu `thead` lặp lại) | 3 | **SAI** | **P0** | Bọc `section` dễ đẩy nguyên khối lớn sang trang 2 hoặc cắt ngang nội dung; thiếu `thead { display: table-header-group }`. |
| 11 | **Cân nặng trẻ `< 72 tháng`** bắt buộc khi kê đơn + in trên Đơn thuốc | 1 | **ĐỦ** | — | Chặn cứng ở validator, `ClinicPage`, `savePrescription` và `firestore.rules`; in đúng trên `PrescriptionPrint`. *(Góp ý P2: in thêm trên Bệnh án nhi).* |
| 12 | **Portal mode ẩn sạch PII** & ẩn `internalDoctorNote` ở cả 2 mode | 1 | **ĐỦ** | — | `patientBlock` ẩn cả nhãn lẫn giá trị cho SĐT, SĐT phụ, địa chỉ, CCCD, toàn bộ giám hộ; `internalDoctorNote` không in ở cả 2 mode; Portal không vẽ QR. *(P2: thêm `!('secondaryPhone' in payload.patient)` vào Rules).* |
| 13 | Header 5 dòng `clinicInfo` + **Ngày ký & khoảng trống chữ ký** | 1 | **THIẾU** | **P1** | Đủ tên/địa chỉ/SĐT/giờ/tên BS, nhưng **thiếu dòng `Ngày DD tháng MM năm YYYY`** phía trên chức danh ký; khoảng trống ký `42px` (~11mm) hơi hẹp; `getClinicInfo().catch(() => null)` dễ làm in ra header thiếu thông tin khi mạng chập chờn. |
| 14 | Thiếu màn hình sửa **Hành chính BN** (`allergies`, `medicalHistory`, `nationalId`, `secondaryPhone`) & `followUpNote` | 1, 3 | **THIẾU** | **P1** | Có trên schema/giấy in nhưng bác sĩ không có ô nhập `allergies`, `medicalHistory`, `followUpNote` trên `ClinicPage`. |
| 15 | **Hẹn tái khám** thiếu trên Đơn thuốc & Đơn kính; Bệnh án luôn in mục trống | 1, 3 | **THIẾU** | **P1** | `PrescriptionPrint` và `GlassesRxPrint` chưa có `followUpDate`; `GlassesRxPrint` thiếu `encounterCode`. |
| 16 | Khúc xạ trên Bệnh án thiếu **Old Rx, Objective, ADD, PD, Prism, CL spec** | 2 | **THIẾU** | **P1** | `rxSummaryBlock` chỉ in `SPH/CYL/AXIS`, `VA`, `Loại tròng`, `Hướng dẫn`. |
| 17 | Lịch sử khám / độ kính tóm tắt (**tối đa 5 lần gần nhất**) trên A4 | 2 | **THIẾU** | **P1** | Chưa render trên `MedicalRecordPrint` và `GlassesRxPrint`; `listRxHistory` đang hard-code `diagnoses: []` và thiếu `lensType`. |
| 18 | Ràng buộc & quy trình Khúc xạ (`CYL +`, `SPH > 20`, `ADD = 0`, `Cycloplegic`, `trialNote`) | 2 | **SAI** | **P1** | Validator chặn `CYL > 0` và `CYL < -6`, cho phép `ADD = 0` vượt qua `required`, thiếu `Cycloplegic` + thuốc liệt điều tiết, thiếu ô ghi chú thử kính và cảnh báo mềm khi thiếu Objective. |
| 19 | **9 bộ phận khám thực thể** khớp chuẩn + gộp "Bình thường" không lẫn "Chưa khám" | 3 | **THIẾU** | **P1** | Khóa 9 bộ phận và logic không gộp ô trống đã **ĐỦ**, nhưng màn hình thiếu nút *"Bình thường"* / *"Tất cả bình thường"*, `summarizeExam` (Portal) chưa gộp gọn, và nhãn `"Chưa khám"` trên bản giao BN dễ gây hiểu nhầm. |
| 20 | **IOP** (ẩn khi chưa đo + cảnh báo `> 21` / `< 6`) & **Chẩn đoán** (ẩn `OU`) | 3 | **SAI** | **P1** | `iopBlock` in `OD — · OS — (NCT)` ngay cả khi chưa đo và không cảnh báo ngưỡng; `diagnosisBlock` ẩn mất `(OU)`. |
| 21 | Nút **"In trọn bộ"** (3 phiếu liền) & lỗi `.page-break` rỗng | 3 | **THIẾU** | **P1** | `ClinicPage` chưa có nút In trọn bộ; `printSections` không sinh QR cho mode `clinic`; `<div class="page-break">` có nguy cơ tạo trang trắng thừa. |
| 22 | Dọn hành vi **offline** trong code & tài liệu bản in | 4 | **THIẾU** | **P1** | `printEngine`, `firebaseClient`, `AuthGuard` đã online-only; còn sót `getClinicInfo` nuốt lỗi offline trả `null` và nhiều mục offline lỗi thời trong 3 file plan. |
| 23 | Font in A4, lề `@page`, đóng khung Dị ứng, số lượng `< 10` đệm `0`, `LookupPage` lỗi `formatDate` | 1, 3 | **SAI** | **P2** | `LookupPage.tsx` L481 gọi `formatDate` chưa khai báo; lề `12mm` hơi sát so với `12/15/14/15mm`; font Serif hệ thống khác nhau giữa Linux/Windows; số lượng đơn thuốc chưa đệm `01..09`. |

---

## 1. Nhóm 1 — Mục hành chính + thông tin bệnh lý theo quy định hiện hành

> **Lưu ý viện dẫn pháp lý:** Đối chiếu theo **Thông tư 52/2017/TT-BYT** (sửa đổi, bổ sung bởi **TT 18/2018/TT-BYT** và **TT 27/2021/TT-BYT**) về đơn thuốc ngoại trú và quy định hồ sơ bệnh án ngoại trú theo **Thông tư 32/2023/TT-BYT** (hướng dẫn Luật Khám bệnh, chữa bệnh 2023). Các chi tiết về số khoản chính xác hoặc thông tư cập nhật sau 2024 được đánh dấu *(cần kiểm chứng lại)*.

### 1.1. Các trường bắt buộc theo quy định — ĐỦ / THIẾU / SAI
1. **Đơn thuốc thiếu mục Chẩn đoán — THIẾU (P0)**
   - **Viện dẫn:** Điều 6 & Phụ lục I (Mẫu Đơn thuốc) Thông tư 52/2017/TT-BYT bắt buộc ghi **Chẩn đoán** trên Đơn thuốc.
   - **Hiện trạng:** `PrescriptionPrintData` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L308-L327)) và `renderPrescription` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L799-L860)) không có `diagnoses`.
   - **Cách sửa:** Thêm `diagnoses: Diagnosis[]` vào `PrescriptionPrintData`; truyền `form.diagnoses` từ `ClinicPage` và `encounter.diagnoses` từ `LookupPage`; in ngay dưới khối hành chính / cân nặng và ngay trên bảng thuốc (`<p class="meta"><b>Chẩn đoán:</b> ...</p>`), kèm mắt `(OD)/(OS)/(OU)` và mã ICD nếu có.
2. **Thiếu Tuổi / Số tháng tuổi (`XX tháng` cho trẻ `< 72 tháng`) trên cả 3 loại giấy — THIẾU (P0)**
   - **Viện dẫn:** Khoản 3 Điều 6 Thông tư 52/2017/TT-BYT (sửa đổi bởi TT 18/2018/TT-BYT): trẻ `< 72 tháng tuổi` **bắt buộc ghi số tháng tuổi**; mẫu Bệnh án ngoại trú (TT 32/2023/TT-BYT — *cần kiểm chứng lại số mẫu Phụ lục*) yêu cầu ghi tuổi.
   - **Hiện trạng:** `patientBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L452-L458)) chỉ in `Ngày sinh: DD/MM/YYYY`, không in tuổi/số tháng tuổi (dù `ageMonthsAt` đã viết sẵn tại L217–L226).
   - **Cách sửa:** Truyền `visitDate` và `patientAgeMonths` vào `patientBlock`; in `Ngày sinh: DD/MM/YYYY (XX tháng)` nếu `< 72 tháng` hoặc `Ngày sinh: DD/MM/YYYY (XX tuổi)` nếu `≥ 72 tháng` trên cả 3 loại giấy (kể cả `mode: 'portal'`).
3. **Cân nặng trẻ `< 72 tháng` khi kê đơn — ĐỦ (riêng Bệnh án: P2)**
   - **Viện dẫn:** Phụ lục I TT 52/2017/TT-BYT + quyết định chặn cứng 6/12/2026.
   - **Hiện trạng:** Chặn cứng đủ 3 lớp (`validatePrescriptionWeight`, `ClinicPage.handleSavePrescription`, `firestore.rules` L445–L448); `renderPrescription` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L800-L809)) luôn in `Cân nặng` cho trẻ `< 72 tháng` và in khi có số cho người lớn.
   - **Góp ý sửa (P2):** `MedicalRecordPrintData` đã nhận `weightKg` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L288)) nhưng `renderMedicalRecord` không in — nên in thêm dòng `Cân nặng` trong khối hành chính/sinh hiệu của Bệnh án khi `< 72 tháng` hoặc `weightKg != null`.
4. **Đơn thuốc: đường dùng, liều/lần/ngày, số lượng, lời dặn, hẹn tái khám, câu mang theo đơn — THIẾU (P0)**
   - **Viện dẫn:** Điều 6 & Phụ lục I Thông tư 52/2017/TT-BYT (câu chuẩn *"Khám lại xin mang theo đơn này"*; quy tắc ghi số lượng chỉ có 1 chữ số phải thêm số `0` phía trước như `01`, `02` — *cần kiểm chứng lại khoản áp dụng chính xác giữa thuốc thường và thuốc kiểm soát đặc biệt*).
   - **Hiện trạng:**
     - Liều, tần suất, số ngày, số lượng, đơn vị, đường dùng (`OD/OS/OU/PO/OTHER`) đã đủ cột trên bảng ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L811-L840)).
     - `generalAdvice` (Lời dặn chung): có trên `PrescriptionPrint` nhưng **màn hình `ClinicPage` không có ô nhập** và bị hard-code `''` ở [clinic.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/clinic.ts#L575) và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2050).
     - **Thiếu `followUpDate`/`followUpNote`** trên `PrescriptionPrint`.
     - **Thiếu câu `"Mang theo đơn này khi tái khám"`** ở chân đơn ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L859)).
   - **Cách sửa:**
     - Thêm textarea `generalAdvice` (≤ 1000 ký tự) cuối thẻ Đơn thuốc trên `ClinicPage.tsx`; truyền vào `savePrescription(encounterId, items, generalAdvice)`, `buildSharePayload`, `handlePrintPrescription`, `handlePrintMedicalRecord`.
     - Thêm `followUpDate`/`followUpNote` vào `PrescriptionPrintData`, in ngay dưới `Lời dặn chung` (ẩn nếu trống).
     - Đổi câu chân trang L859 thành: *"Mang theo đơn này khi tái khám. Dùng thuốc đúng liều, đúng đường dùng; tái khám ngay nếu có dấu hiệu bất thường."*
     - Định dạng số lượng nguyên `1..9` thành `01..09` (`String(qty).padStart(2, '0')` khi `Number.isInteger(qty) && qty < 10`).
5. **Dưới mã QR chưa ghi rõ số ngày hết hạn ở thực tế — SAI (P0)**
   - **Hiện trạng:** `formatTokenExpiryText` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L142-L157)) đã tạo chuỗi `"Link hết hạn sau N ngày (đến DD/MM/YYYY)"`, nhưng:
     - `ensureShareTokenForPrint` ([ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1944-L1966)) không trả `ttlDays`.
     - `handlePrintMedicalRecord` (L2010–L2011), `handlePrintPrescription` (L2051–L2052), `handlePrintRx` (L2230–L2231) đều **không truyền `tokenTtlDays`**.
     - `LookupPage.tsx` L589–L593 và L711–L719 cũng **không truyền `active.ttlDays` và `active.createdAt?.toDate()`**.
     - Ngoài ra [LookupPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/LookupPage.tsx#L481) gọi `formatDate(expiresAt)` (chưa định nghĩa trong file).
   - **Cách sửa:** Trả thêm `ttlDays: token.ttlDays` từ `ensureShareTokenForPrint`; truyền `tokenTtlDays` vào cả 3 hàm `print*` ở `ClinicPage`; truyền `active.ttlDays` + `active.createdAt?.toDate()` vào `buildPortalSections` và `<LookupRecord>` ở `LookupPage`; đổi L481 sang dùng `expiryText`.

### 1.2. Đối chiếu trường giữa màn hình (`ClinicPage`) và giấy in (`printEngine`)
- **Có trên schema / giấy in nhưng màn hình CHƯA NHẬP ĐƯỢC:**
  1. `prescription.generalAdvice` — thiếu textarea ở thẻ Đơn thuốc (`ClinicPage.tsx`).
  2. `encounter.followUpNote` — thiếu input ở cạnh `followUpDate` ([ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2870-L2884)).
  3. `patient.allergies`, `patient.medicalHistory`, `patient.secondaryPhone`, `patient.nationalId` — thiếu ở form tạo BN mới (`ReceptionView` L875–L1049) và **chưa có Khối A (xem/sửa hành chính BN)** trong `VisitWorkspace`. Hệ quả: bác sĩ không nhập được Dị ứng và Tiền sử bệnh nền; đồng thời `patient.medicalHistory` cũng chưa được đưa vào `PrintPatient` / `MedicalRecordPrint`.
  4. `iop.note` — có trong `plan-neon-gap` §1.3 Khối B(5) (dùng cho `Palpation` như `Tn`, `T+1`), chưa có ở schema/UI/bản in.
- **Có trên màn hình khám nhưng CHƯA LÊN GIẤY IN:**
  1. `va.ucOd/ucOs`, `va.ccOd/ccOs`, `va.phOd/phOs` — mất hoàn toàn trên `MedicalRecordPrint` (xem Nhóm 3).
  2. `contactLensSpec` (`bcOd/bcOs/diaOd/diaOs/brand/wearSchedule`) — mất hoàn toàn trên `GlassesRxPrint` / `MedicalRecordPrint` / Portal.
  3. `refraction.lensTypeNote` — quên truyền ở `handlePrintRx` ([ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2227-L2229)).
  4. `refraction.oldRx`, `refraction.objective` — chưa lên Bệnh án (và `oldRx` chưa lên Đơn kính).
  5. `encounter.weightKg` — truyền vào `MedicalRecordPrintData` nhưng không render.

### 1.3. Header phòng khám (`clinicInfo`) & Chữ ký bác sĩ — THIẾU (P1)
- **Header (`clinicHeader`, [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L431-L442)):**
  - Đã đọc động đủ 4 mục đầu (`name`, `address`, `phone`, `hours`), tên BS (`doctorName`) ở footer → khớp 5 mục đã chốt.
  - **Rủi ro:** Địa chỉ Bắc Ninh khá dài + `phone · hours` gộp 1 dòng có thể bị gãy dòng xấu; nên tách `ĐT: 0973792103` và `Giờ làm việc: T2–T6 18–21h | T7–CN 8–11h & 14–17h` thành 2 dòng rõ ràng (hoặc kiểm tra khi in thử). Thêm `pk.matcauvong.com` nhỏ nếu muốn đồng nhất `plan-neon-gap` §2.1.
  - **Rủi ro mất `clinicInfo`:** `ClinicPage.tsx` L1986/L2042/L2212 gọi `getClinicInfo().catch(() => null)` → nếu lỗi tạm thời, tờ in ra mất sạch địa chỉ, SĐT, giờ và tên bác sĩ bị thành `..............................`. Nên tải sẵn `clinicInfo` khi mở workspace và chặn/cảnh báo nếu `clinicInfo === null`.
- **Chữ ký (`signatureBlock`, [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L522-L529)):**
  - **THIẾU dòng ngày ký** `Ngày DD tháng MM năm YYYY` (lấy từ `visitDate`) ngay trên dòng chức danh bác sĩ (chuẩn Mẫu Đơn thuốc TT 52/2017 & `plan-neon-gap` §2.1).
  - **Khoảng trống ký hơi hẹp:** `.sign .name { margin-top: 42px; }` (~11mm) chưa đủ không gian ký tay + dấu tên → tăng lên `22mm` (`margin-top: 22mm`).
  - **Lưu ý chức danh:** `ClinicInfo.doctorName` đã chốt là `"BS CK1. Ngô Hữu Thế"`; đặt `role` là `"Bác sĩ khám bệnh"` (tránh lặp `"BS CK1."` ở cả `doctorTitle` lẫn `doctorName`).

### 1.4. Portal mode ẩn PII & QR — ĐỦ (có 1 bổ sung nhỏ P2)
- `patientBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L459-L489)) kiểm tra `mode === 'clinic'` trước khi render `phone`, `secondaryPhone`, `nationalId`, `address`, và toàn bộ `guardian` → **ẩn sạch cả nhãn lẫn giá trị, không để lại gạch ngang trống**.
- `internalDoctorNote` không xuất hiện trong bất kỳ `render*` nào (ẩn ở cả `clinic` và `portal`).
- `qrBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L511-L515)) ở `mode: 'portal'` không vẽ lại SVG QR, chỉ in dòng chữ hiệu lực.
- **Sửa nhỏ (P2):** Bổ sung `!('secondaryPhone' in payload.patient)` vào `validSharePayload` trong [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L463-L475) để khóa đủ cả SĐT phụ ở tầng server; cân nhắc đưa `allergies` vào `ShareTokenPayload` nếu muốn bản in Đơn thuốc từ Portal vẫn cảnh báo dị ứng thuốc.

---

## 2. Nhóm 2 — Khúc xạ: bảng, ô điền & quy trình chuẩn

### 2.1. Đủ bước theo quy trình khúc xạ chuẩn chưa?
Quy trình chuẩn: **UCVA → Kính cũ (Old Rx / VA CC) → Khúc xạ khách quan (Objective) → Khúc xạ chủ quan (Thử kính) → BCVA → ADD → PD (xa/gần) → Prism → Final Rx (+ CL/Ortho-K spec)**.

| Bước | Màn hình (`ClinicPage`) | Đơn kính (`GlassesRxPrint`) | Bệnh án (`MedicalRecordPrint`) | Nhận xét & Cách sửa |
|---|---|---|---|---|
| **UCVA / VA CC / PH** | Đủ OD/OS | **THIẾU** (chưa in VA UC) | **SAI/THIẾU** (`vaBlock` bỏ mất UC/CC/PH) | **P0:** In đủ bảng 4 hàng VA trên Bệnh án; **P1:** in thêm 1 dòng `Thị lực không kính (UC): OD ... / OS ...` trên Đơn kính (theo `plan-neon-gap` §2.2(2)). |
| **Old Rx (Kính cũ)** | Đủ `SPH/CYL/AXIS/ADD/PD/PD gần`; **thiếu** `vaOd/vaOs/note` | **THIẾU** | **THIẾU** | **P1:** Thêm bảng gọn `Kính cũ (Old Rx)` trên Bệnh án và khối tham chiếu trên Đơn kính (chỉ hiện khi có dữ liệu). Thêm `oldRx.note` trên form để ghi độ kính BN mang tới. |
| **Objective (Khách quan)** | Có `AutoRef/Retinoscopy/Other`; **thiếu** `Cycloplegic` + tên thuốc liệt điều tiết | Không nên in lên bảng chính (tránh KTV cắt nhầm) | **THIẾU** | **P1:** Thêm `method: 'cycloplegic'` + `cycloplegicAgent?: string` vào `ObjectiveRefraction`; in khối `Khúc xạ khách quan` trên **Bệnh án** (ẩn nếu `null`). Không in lên Đơn kính. |
| **Subjective (Thử kính)** | Không có tầng/ô ghi chú riêng | Không cần | Không có ô ghi lý do hạ độ | **P2:** Không cần thêm bảng tầng 4 gây nặng nhập liệu cho 1 bác sĩ, chỉ cần thêm 1 trường `trialNote?: string` (ghi chú thử kính, VD *"Hạ 0.50D để dễ thích nghi"*) hiển thị trên Bệnh án (cần bác sĩ chốt mục 6 ở §5). |
| **BCVA + `bcVaSource`** | Đủ OD/OS + badge nhắc đồng bộ | Lấy `finalRx.vaOd/vaOs` (đúng quy tắc §3c) | Lấy `va.bcOd/bcOs` (đúng) | **ĐỦ** nguyên tắc nguồn sự thật; trên Bệnh án nếu `bcVaSource === 'manual'` và `va.bc !== finalRx.va`, ghi rõ 2 dòng tách biệt: `BCVA` (ở bảng Thị lực) và `Thị lực với kính kê` (ở khối Đơn kính) là đủ rõ. |
| **Final Rx (SPH/CYL/AXIS)** | Đủ OD/OS (nhưng dải CYL bị khóa `-6..0`, SPH `-20..+20`) | Có, nhưng **AXIS in `.00`** | Có, nhưng **AXIS in `.00`** | **P0:** Sửa `fmtAxis(axis)` in số nguyên + ký hiệu độ (`90°`, không `.00`) ở `GlassesRxPrint`, `MedicalRecordPrint` và `LookupPage`. **P1:** Nới `SPH [-30, +30]`, `CYL [-12, +12]` (hoặc cảnh báo mềm khi trụ dương), tự chuẩn hóa `AXIS 0 → 180`, xóa `axis` về `null` khi `cyl == null || cyl === 0`. |
| **ADD (`addOd/addOs`)** | Có (ẩn/hiện theo `lensType`), nhưng cho phép `ADD = 0` qua `required` | Có trên Đơn kính | **THIẾU** trên Bệnh án | **P1:** Đổi `ADD_MIN = 0.5` trong [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/refraction.ts#L44) (hoặc chặn `0` khi `required`); bổ sung `ADD` vào `rxSummaryBlock` của `MedicalRecordPrint`. |
| **PD xa / PD gần** | Đủ (`pdFar`, `pdNear`) | **SAI:** lặp `pdFar`/`pdNear` vào cả 2 cột OD và OS | **THIẾU** trên Bệnh án | **P0:** Trên `GlassesRxPrint` (và `LookupPage.tsx` L206–L208), **gộp 2 cột (`colspan="2"`)** cho `PD xa` / `PD gần` (định dạng `62 mm` hoặc `62.5 mm`, không `.00`), hoặc tách thành dòng riêng dưới bảng: `Khoảng cách đồng tử (PD): Xa 62 mm · Gần 59 mm`. Bổ sung `PD` vào `rxSummaryBlock` trên Bệnh án. |
| **Lăng kính (`Prism`)** | Đủ OD/OS (`power Δ + BI/BO/BU/BD`), ẩn gọn trong toggle | Có (chỉ hiện khi có dữ liệu) | **THIẾU** trên Bệnh án | **P1:** Bổ sung `Prism` vào `rxSummaryBlock` của `MedicalRecordPrint` khi `prism?.od || prism?.os` khác `null`. |
| **Áp tròng / Ortho-K (`contactLensSpec`)** | Đủ `BC OD/OS`, `DIA OD/OS`, `Hãng`, `Lịch đeo` | **THIẾU HOÀN TOÀN** | **THIẾU HOÀN TOÀN** | **P0:** Thêm `contactLensSpec?: ContactLensSpec | null` vào `GlassesRxPrintData`, `MedicalRecordPrintData`, `ShareTokenPayload`; truyền từ `ClinicPage` & `LookupPage`; khi `lensFieldVisibility(lensType).contactLens === true`, in bảng/hàng riêng `BC (mm) | DIA (mm) | Hãng | Lịch đeo` ngay dưới bảng độ kính. |
| **Loại tròng & Hướng dẫn** | Đủ 8 `lensType` + `lensTypeNote` + `instructions` | **SAI:** `ClinicPage` quên truyền `lensTypeNote` | Có | **P0:** Truyền `lensTypeNote: input.lensTypeNote` trong `handlePrintRx` ([ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2227-L2229)). **P1:** Đổi `lensFieldVisibility('Other').note` thành `'required'` (khớp `plan-neon-gap` §1.3). |
| **Lịch sử độ kính (≤ 5 lần)** | Chỉ tải 1 lần cũ qua `getOldRx` | **THIẾU** | **THIẾU** | **P1:** Truyền `history` (tối đa 5 lần gần nhất trước `visitDate`) vào `MedicalRecordPrintData` và `GlassesRxPrintData`; sửa `listRxHistory` ([refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/refraction.ts#L147-L174)) để kèm `lensType` và đọc `diagnoses` từ `encounters` (hiện đang hard-code `diagnoses: []`). |

### 2.2. Thứ tự bảng & hướng bảng trên trang A4
- **Đơn kính (`GlassesRxPrint`):**
  - Hiện tại `glassesTable` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L862-L892)) đặt **bảng dọc** (`Cột = OD, OS`), khác `plan-neon-gap` §2.2(2) (**bảng ngang** `Hàng = OD, OS`, `Cột = SPH | CYL | AXIS | [ADD] | [Prism] | VA` + dòng PD gộp bên dưới). Bảng ngang quen mắt hơn với KTV cắt kính và không bao giờ nhầm PD 2 mắt thành PD từng mắt *(đưa vào §5 cho bác sĩ chốt)*.
  - Thứ tự đề xuất từ trên xuống cho Đơn kính A4:
    1. Header PK
    2. Tiêu đề **ĐƠN KÍNH** + Ngày khám + **`encounterCode`** (hiện đang thiếu `encounterCode`)
    3. Hành chính rút gọn (Họ tên, Mã BN, Ngày sinh + Tuổi/Tháng tuổi, Giới tính; `clinic` mode thêm SĐT + Giám hộ nếu `< 72 tháng`)
    4. **Bảng Đơn kính chính (`Final Rx`)** + khối `BC/DIA/Hãng/Lịch đeo` (nếu nhóm áp tròng/Ortho-K) + **Loại tròng & Tên dòng tròng** + **Hướng dẫn sử dụng kính**
    5. Khối tham chiếu gọn (ẩn nếu rỗng): **Thị lực không kính (UC)** & **Kính cũ (Old Rx)** + **Lịch sử độ kính (≤ 5 lần gần nhất)**
    6. **Hẹn tái khám** (nếu có) + Footer (QR + Chữ ký kèm Ngày ký) + dòng chú thích pháp lý.
- **Bệnh án (`MedicalRecordPrint`):**
  - Thứ tự đề xuất khớp luồng khám:
    1. Hành chính + Dị ứng (đóng khung) + Tiền sử nền
    2. Lý do khám + Bệnh sử + Tiền sử đợt khám
    3. **Thị lực (đủ bảng UC / CC / PH / BCVA) & Nhãn áp**
    4. Khám thực thể (9 bộ phận + phát hiện khác)
    5. Chẩn đoán
    6. **Hướng xử trí & Tư vấn (`treatmentPlan`)** *(chuyển lên trước đơn kính/đơn thuốc để khớp thứ tự tư duy lâm sàng)*
    7. Tóm tắt Khúc xạ (Old Rx / Objective nếu có + Final Rx đủ ADD/PD/Prism/CL)
    8. Tóm tắt Đơn thuốc
    9. Hẹn tái khám (ẩn nếu trống)
    10. Lịch sử khám tóm tắt (≤ 5 lần gần nhất, ẩn nếu là lần đầu)
    11. Footer (QR + Chữ ký kèm Ngày ký).
- **Cảnh báo mềm chưa nhập Objective:** `ClinicPage.tsx` chưa hiện cảnh báo xác nhận 1 chạm khi lưu Final Rx mà `objective === null` (so với `plan-neon-gap` §1.3).

---

## 3. Nhóm 3 — Khớp màn hình khám và giấy in + Ngắt trang A4

### 3.1. 9 bộ phận khám thực thể
- **Khớp khóa 9 bộ phận:** ĐÃ ĐỦ và KHỚP 100% giữa `firestore.ts`, `firestore.rules`, `ClinicPage.tsx`, `printEngine/index.ts`, `sharePayload.ts` (`eyelidLacrimal`, `conjunctiva`, `cornea`, `anteriorChamber`, `irisPupil`, `lens`, `vitreous`, `fundus`, `motilityOrbit` + `otherFindings`).
- **Phân biệt "Bình thường" vs "Chưa khám":** `examBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L590-L630)) đã xử lý đúng nguyên tắc **không gộp bộ phận bỏ trống vào câu "Bình thường"**.
- **3 điểm cần sửa (P1):**
  1. **Màn hình thiếu nút điền nhanh "Bình thường" từng dòng và "Tất cả bình thường"** ([ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2693-L2780)) — hiện chỉ có nút `Chép OD → OS`. Cần thêm 2 nút này để bác sĩ không phải gõ tay 9 lần, đồng thời đảm bảo chuỗi lưu đúng chuẩn `"Bình thường"` cho `isNormalFinding()`.
  2. **Chuỗi `"Chưa khám: ..."` in trên bản giao bệnh nhân:** Khi bác sĩ chỉ khám bán phần trước (VD viêm kết mạc, để trống Dịch kính/Đáy mắt/Vận nhãn), câu `"Chưa khám: Dịch kính, Đáy mắt..."` dễ gây hiểu lầm với bệnh nhân là khám sót *(đưa vào §5 để bác sĩ chốt: ẩn bộ phận trống — chỉ liệt kê rõ các bộ phận ĐÃ khám bình thường — hay giữ nhãn đổi tên nhẹ hơn)*.
  3. **Portal `summarizeExam()` ([sharePayload.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/lookup/sharePayload.ts#L50-L63)) chưa gộp "Bình thường":** Đang nối thô 18 cặp `OD: ...; OS: ...` lặp chữ `"Bình thường"` rất rối trên cả Portal lẫn bản in từ Portal (`MedicalRecordPrint` ở `mode: 'portal'`). Nên dùng chung logic gộp gọn của `examBlock` (liệt kê bất thường trước, rồi gom các bộ phận bình thường cả 2 mắt thành 1 câu).

### 3.2. VA, IOP, Tiền sử, Dị ứng, Chẩn đoán, `treatmentPlan`
- **VA — SAI/THIẾU (P0):** `vaBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L554-L561)) chỉ in 1 dòng `BCVA`. Phải thay bằng bảng 3 cột (`Thị lực | OD (mắt phải) | OS (mắt trái)`) in đầy đủ các hàng có dữ liệu trong 4 hàng: `Không kính (UC)`, `Có kính cũ (CC)`, `Kính lỗ (PH)`, `Tốt nhất (BCVA)`. Chỉ hiện `"Chưa ghi nhận thị lực."` khi cả 8 ô đều rỗng. *(Cập nhật tương tự thẻ Thị lực trên `LookupPage.tsx` L335–L339).*
- **IOP — SAI (P1):**
  - `iopBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L563-L571)) luôn in `Nhãn áp: OD — mmHg · OS — mmHg (NCT)` ngay cả khi cả `od` và `os` đều `null` (chưa đo). Phải trả `''` khi `iop.od == null && iop.os == null`.
  - Thiếu cảnh báo khi `> 21` hoặc `< 6` mmHg ở cả UI (`ClinicPage.tsx` L2627–L2691) lẫn giấy in. Trên giấy in đen trắng: in đậm kèm nhãn `(Cao)` nếu `> 21`, `(Thấp)` nếu `< 6`.
- **Dị ứng — THIẾU nhấn mạnh (P2):** Trên `MedicalRecordPrint` và `PrescriptionPrint`, đóng khung viền nét liền đậm (`border: 1.5px solid #0f172a; padding: 4px 8px;`) để nổi bật trên máy in laser đen trắng.
- **Chẩn đoán — SAI (P1):** `diagnosisBlock` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L648)) ẩn mất mắt khi `item.eye === 'OU'` (`item.eye !== 'OU' ? ... : ''`). Nên in rõ `(Hai mắt)` hoặc `(OU)` tương ứng với `(OD)` / `(OS)` và in đậm tên chẩn đoán.
- **`treatmentPlan` — P2:** Thống nhất nhãn là `"Hướng xử trí & Tư vấn"` giữa `ClinicPage.tsx` (hiện ghi `"Kế hoạch điều trị"`), `MedicalRecordPrint` và `LookupPage`.
- **Hẹn tái khám trên Bệnh án — P2:** Chỉ in `<section>Hẹn tái khám</section>` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L785-L795)) khi `followUpDate` hoặc `followUpNote` khác rỗng.

### 3.3. Rủi ro tràn trang, ngắt trang & "In trọn bộ"
1. **Lỗi gọi `window.print()` 2 lần — SAI (P0):**
   - [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L731-L735) (script inline `load` → 250ms) **trùng** với [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L978-L980) (`openPrintWindow` → 300ms).
   - **Cách sửa:** Bỏ `win.setTimeout(() => win.print(), 300)` trong `openPrintWindow`; giữ duy nhất trigger trong `wrapDocument` (chờ `document.fonts?.ready` rồi mới gọi `window.print()` 1 lần).
2. **Lỗi CSS `section { break-inside: avoid; }` — SAI (P0):**
   - Tại [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L426), đặt `break-inside: avoid` lên toàn bộ `section` khiến bảng khám thực thể 9 dòng, danh sách thuốc tóm tắt dài, hoặc lịch sử 5 lần bị đẩy nguyên cục sang trang 2 (để khoảng trắng lớn) hoặc bị cắt giữa chừng nếu vượt 1 trang.
   - **Cách sửa:** Xóa `section` khỏi rule `break-inside: avoid`; chỉ giữ `tr, .patient, .footer, .sign, .qr, .allergy-box { break-inside: avoid; page-break-inside: avoid; }` và `h2, h3 { break-after: avoid; page-break-after: avoid; }`.
3. **Thiếu `thead { display: table-header-group; }` — THIẾU (P0):**
   - Thêm vào `@media print` để bảng đơn thuốc dài (> 8–10 thuốc) hoặc bảng khám thực thể sang trang 2 tự lặp lại dòng tiêu đề cột.
4. **Lề trang & Font in — P1/P2:**
   - Đổi `@page` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L363)) từ `margin: 12mm` sang `margin: 12mm 15mm 14mm 15mm` (đúng `plan-neon-gap` §2.1, tránh máy in laser cắt mép và chừa lề trái kẹp ghim).
   - Font hệ thống Serif (`Times New Roman` / `Liberation Serif` / `DejaVu Serif`) khác bề rộng chữ giữa Windows và Linux (`dell5468`). Khuyến nghị đóng gói 1 font tiếng Việt `.woff2` (Be Vietnam Pro hoặc Inter/Noto Serif subset `vietnamese + latin`) trong `public/fonts/` để độ rộng dòng ổn định trên mọi máy.
5. **"In trọn bộ" (3 phiếu liền) & lỗi `.page-break` — THIẾU / SAI (P1):**
   - `ClinicPage.tsx` chưa có nút **"In trọn bộ (A4)"** (gộp Bệnh án + Đơn kính nếu có + Đơn thuốc nếu có trong 1 hộp thoại in).
   - `printSections` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L1018-L1023)) không gọi `maybeQr()` cho từng section → nếu dùng cho `mode: 'clinic'` sẽ bị mất mã QR. Cần chạy `maybeQr` 1 lần (dùng chung 1 `tokenId` của lượt khám) và truyền `qrSvg` vào cả 3 phiếu.
   - `buildSectionsHtml` ([printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L947-L958)) chèn `<div class="page-break"></div>` rỗng giữa các phiếu → nếu phiếu trước kết thúc vừa chạm đáy A4, Chrome có thể sinh **1 trang trắng thừa**. **Cách sửa:** Bọc từng phiếu trong `<article class="print-doc">...</article>` và dùng CSS `.print-doc + .print-doc { break-before: page; page-break-before: always; }`.

---

## 4. Các điểm còn sót hành vi offline trong code & thiết kế bản in

### 4.1. Trong code (`/home/thebom/openchamber/workspace/pk-mat/`)
- **Code lõi bản in & Auth đã sạch:** [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts) (không còn khung QR offline), [firebaseClient/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/firebaseClient/index.ts#L87-L89) (không bật Firestore offline persistence), [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L139-L141) (mở khóa online-only), và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1971-L2252) (khóa mọi nút lưu/in/QR khi `!online`).
- **Các điểm còn sót cần dọn:**
  1. [src/core/repositories/refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/refraction.ts#L487-L490): `getClinicInfo()` bắt `if (isOfflineError(error)) return null` — hành vi nuốt lỗi offline từ thời cho phép in offline, làm header bản in rơi về fallback thiếu 4 dòng thông tin. Nên bỏ dòng `if (isOfflineError(error)) return null` để ném `ClinicError('offline')`.
  2. [src/pages/ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1986), [L2042](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2042), [L2212](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L2212): gọi `await getClinicInfo().catch(() => null)` ngay lúc bấm In — dễ in ra đơn thiếu địa chỉ/SĐT/chữ ký bác sĩ nếu rớt mạng đúng lúc bấm In. Nên báo lỗi dừng in nếu không tải được `clinicInfo`.
  3. [src/core/repositories/clinic.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/clinic.ts#L8) và [src/types/firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L252): comment cũ nhắc lý do offline (`"không cần transaction"`), không ảnh hưởng logic nhưng nên chỉnh comment cho thống nhất online-only.

### 4.2. Trong tài liệu thiết kế (`/home/thebom/pk-mat/`) — cần gắn nhãn LỖI THỜI
1. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L183) (§2.1): *"precache bởi PWA Service Worker"* (không cần SW offline).
2. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L235-L236) (§2.3): quy tắc *"In khi offline: Ẩn mã QR SVG, thay bằng khung nét đứt 26×26mm..."*.
3. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L396) (§6.1 mục 5): ca nghiệm thu *"Ngắt mạng rồi bấm In → ẩn mã QR..."* (đổi thành: ngắt mạng → khóa nút In + báo mất kết nối).
4. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L427) (§7 f7): chốt *"Ẩn QR khi offline"*.
5. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L41-L42), [L57-L58](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L57-L58), [L169-L170](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L169-L170), [L393-L394](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L393-L394), [L448-L450](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L448-L450): Walk-in offline, `pendingWrites`, `persistentMultipleTabManager`, `prefetchClinicCache`, `clearIndexedDbPersistence`.
6. [plan-neon-reconcile-old-note-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-reconcile-old-note-2026-12-06.md#L202-L223) (§4 B6) & [L290-L292](file:///home/thebom/pk-mat/plan-neon-reconcile-old-note-2026-12-06.md#L290-L292) (§6.3): phần `pendingWrites` / mở khóa offline PBKDF2 / kịch bản cấp bù QR sau khi in offline.
7. [design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L321), [L337-L350](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L337-L350), [L567](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L567), [L631-L675](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L631-L675): toàn bộ phần offline-tolerant / in offline.

---

## 5. CẦN BÁC SĨ CHỐT

*(Chỉ gồm các điểm chưa từng chốt trong `ARCHITECTURE_BRIEF.md`.)*

1. **Hướng bảng thông số trên Đơn kính (`GlassesRxPrint`):**
   - **A (Khuyến nghị):** **Bảng ngang** (`Hàng = OD, OS` | `Cột = SPH | CYL | AXIS | [ADD] | [Prism] | VA` + dòng PD xa/gần gộp phía dưới) → đúng chuẩn KTV cắt kính Việt Nam, loại bỏ hoàn toàn lỗi nhầm PD 2 cột.
   - **B:** **Giữ bảng dọc** (`Cột = OD, OS` như code hiện tại, nhưng gộp ô `colspan="2"` cho PD xa/gần) → dễ đối chiếu 2 mắt từ trên xuống, tốn chiều cao trang hơn một chút.

2. **Hiển thị các bộ phận khám thực thể ĐỂ TRỐNG trên Bệnh án in giao bệnh nhân (`MedicalRecordPrint`):**
   - **A (Khuyến nghị):** **Ẩn danh sách bộ phận để trống**, chỉ liệt kê tường minh các bộ phận ĐÃ khám (bảng bất thường + dòng *"Bình thường (cả 2 mắt): [danh sách đúng các bộ phận đã ghi]"*) → vẫn đảm bảo pháp lý (không gộp bộ phận trống vào "Bình thường"), tránh bệnh nhân thấy dòng *"Chưa khám: Đáy mắt, Dịch kính..."* hiểu nhầm bác sĩ khám sót.
   - **B:** **Giữ in dòng liệt kê bộ phận để trống** nhưng đổi nhãn thành *"Không ghi nhận / Không chỉ định khám: ..."* → minh bạch tuyệt đối trên bản giấy, nhưng tăng độ dài phiếu.

3. **Vị trí mã QR trên trang A4:**
   - **A (Khuyến nghị):** **Góc dưới trái footer (`28–32mm`, ngang hàng khối chữ ký)** như code hiện tại → giữ nguyên độ rộng 100% cho header địa chỉ Bắc Ninh không bị gãy dòng chật chội, mã QR to dễ quét; nhược điểm: nếu phiếu dài 2 trang thì QR nằm cuối trang 2.
   - **B:** **Góc trên phải header (`26×26mm`)** như `plan-neon-gap` §2.1 → QR luôn nằm ngay đầu trang 1; nhược điểm: header trái thu còn ~75% khiến địa chỉ dài dễ bị xuống 3–4 dòng.

4. **Mức chi tiết Khúc xạ in lên Bệnh án & Đơn kính:**
   - **A (Khuyến nghị):** **Bệnh án** in đủ `Old Rx` + `Objective` (+ thuốc liệt điều tiết nếu có) + `Final Rx` (đủ ADD/PD/Prism/CL) + Lịch sử khám ≤ 5 lần; **Đơn kính** in `Final Rx` chính + khối tham chiếu gọn `VA UC` & `Old Rx` + Lịch sử độ kính ≤ 5 lần (**KHÔNG** in `Objective` lên Đơn kính để KTV không cắt nhầm).
   - **B:** **Tối giản 1 trang**: Bệnh án chỉ in `Final Rx` rút gọn (đủ ADD/PD/Prism/CL) + Lịch sử ≤ 5 lần; Đơn kính chỉ in `Final Rx` + Lịch sử độ kính ≤ 5 lần → luôn gọn trong 1 trang A4 nhưng trên giấy bệnh án sẽ không thấy số đo máy khách quan (`Objective`).

5. **CCCD người giám hộ trẻ `< 72 tháng` (TT 18/2018 sửa đổi TT 52/2017) & quy cách số lượng thuốc `< 10`:**
   - **A (Khuyến nghị):** Giữ `guardian.nationalId` là **tùy chọn** (có nhập thì in lên Đơn thuốc, không chặn cứng tránh tắc khám khi phụ huynh quên giấy tờ); **tự động đệm `0`** trước số lượng nguyên 1 chữ số (`01 Lọ`, `02 Hộp`) khi in Đơn thuốc.
   - **B:** **Chặn cứng bắt buộc nhập CCCD người giám hộ** khi kê đơn cho trẻ `< 72 tháng` → tuân thủ tuyệt đối câu chữ TT 18/2018 nhưng có thể gián đoạn kê đơn khi phụ huynh không mang/không nhớ số CCCD.

6. **Ghi chú thử kính / Khúc xạ chủ quan (`Subjective`):**
   - **A (Khuyến nghị):** Giữ 3 tầng (`Old Rx → Objective → Final Rx`), chỉ thêm **`Cycloplegic` + tên thuốc** ở `Objective` và **1 ô ghi chú thử kính (`trialNote`)** (in trên Bệnh án) → đủ ghi nhận lý do hạ độ/thử kính mà không tăng thao tác nhập cho 1 bác sĩ.
   - **B:** Tách đủ **4 tầng** (thêm bảng `Subjective` riêng giữa `Objective` và `Final Rx`) → chuẩn optometry đầy đủ nhưng tăng ~30–60 giây nhập mỗi ca.

---

## 6. Checklist in thử thật (1 lần in A4 trên Chrome + máy in laser tại phòng khám)

Chuẩn bị **3 ca test** (sau khi sửa xong toàn bộ mục P0 ở bảng 0):
- **Ca 1 (Bệnh nhi `< 72 tháng`, có Đơn thuốc + Bệnh án):** nhập đủ giám hộ, CCCD giám hộ, địa chỉ, dị ứng, cân nặng, VA UC/CC/PH/BCVA, IOP `24 mmHg` (ngưỡng cảnh báo), 3 bộ phận bất thường + 4 bộ phận bình thường + 2 bộ phận để trống, **10 dòng thuốc** (có cả `OD`, `OS`, `OU`, `PO`, số lượng `1` và `12`, có 2 dòng trùng `medicineId`), có `generalAdvice` và `followUpDate`.
- **Ca 2 (Đơn kính đa tròng + Lăng kính, TTL 90 ngày):** có Old Rx, Objective, Final Rx đủ `SPH/CYL/AXIS/ADD/PD xa/PD gần/Prism/VA`, `lensTypeNote`, `instructions`, và ≥ 3 lần khám lịch sử trước đó.
- **Ca 3 (Đơn kính Ortho-K / Áp tròng + In từ Portal mode):** có `BC/DIA/Hãng/Lịch đeo`, in từ `ClinicPage` (mode `clinic`) và in lại đúng ca đó từ `LookupPage` trên điện thoại/Chrome (mode `portal`).

Kiểm tra trực tiếp trên **tờ giấy A4 in ra thật**:
1. **Hộp thoại in Chrome:** Bấm In chỉ bật hộp thoại **đúng 1 lần** (không bật lần 2 sau khi đóng/in); chọn đúng khổ `A4`, `Margins: Default` (theo `@page`), **tắt** *"Headers and footers"* của Chrome (để không in URL `https://pk.matcauvong.com/...` ở mép giấy).
2. **Lề & Bố cục trang:** 4 lề đều, không mất đường viền bảng ở mép phải/dưới; địa chỉ Bắc Ninh ở header không bị đè hoặc cắt chữ; kẹp ghim góc trên trái không che chữ.
3. **Font & Độ đậm nhạt (máy in laser đen trắng):** 100% dấu tiếng Việt sắc nét (chữ `ệ, ư, ơ, Đ, ẫ` không nhảy font); chữ xám `.muted`/`.sub` vẫn đọc rõ trên bản in đen trắng (không bị mờ nhạt khi mực yếu); nền tiêu đề bảng xám nhạt không che chữ; khung **Dị ứng** và cảnh báo **IOP cao** nổi bật rõ ràng không cần màu.
4. **Ngắt trang (> 1 trang A4 — Ca 1 với 10 thuốc & "In trọn bộ"):**
   - Dòng tiêu đề bảng (`STT | Thuốc | ...`) **tự lặp lại** ở đầu trang 2.
   - Không có dòng thuốc, hàng bảng, hay khối **Ngày ký + Chữ ký + QR** nào bị xé làm đôi giữa 2 trang.
   - Khi bấm **"In trọn bộ"** (Bệnh án + Đơn kính + Đơn thuốc): mỗi phiếu bắt đầu đúng đầu trang mới, **0 trang trắng thừa** ở giữa.
5. **Nội dung chuyên môn & pháp lý trên giấy:**
   - **Đơn thuốc:** có đủ Chẩn đoán, `XX tháng`, Cân nặng, Giám hộ (+ CCCD nếu nhập), Địa chỉ, Lời dặn chung, Hẹn tái khám, câu *"Mang theo đơn này khi tái khám"*, `Ngày DD tháng MM năm YYYY`, tên `"BS CK1. Ngô Hữu Thế"`, khoảng trống ký tay đủ rộng (~22mm).
   - **Bệnh án:** có đủ 4 hàng Thị lực (UC/CC/PH/BCVA), không hiện `internalDoctorNote`, 9 bộ phận gộp gọn không gộp ô trống vào "Bình thường".
   - **Đơn kính:** `SPH/CYL` đủ dấu `+`/`-` 2 số thập phân, `AXIS` là số nguyên kèm `°` (không `.00`), `PD` không lặp 2 cột, Ca 3 hiện đủ `BC/DIA/Hãng/Lịch đeo` và ẩn `ADD/PD`, có `lensTypeNote`.
6. **Mã QR vật lý & Portal mode:**
   - Quét mã QR trực tiếp trên tờ giấy vừa in bằng **camera iOS (Safari) và Android (Chrome)** qua mạng 4G: bắt nét trong `< 2 giây`, mở đúng `/#/lookup?t=...`.
   - Dưới mã QR in rõ **`"Link hết hạn sau 30 ngày (đến DD/MM/YYYY)"`** (Ca 1) và **`"Link hết hạn sau 90 ngày (đến DD/MM/YYYY)"`** (Ca 2).
   - Soi bản in từ **Portal mode** (Ca 3): **0 xuất hiện** SĐT, SĐT phụ, địa chỉ, CCCD, toàn bộ khối giám hộ, `internalDoctorNote`, và không vẽ lại QR (chỉ có dòng *"Bản in từ Cổng tra cứu — Link hết hạn sau N ngày (đến DD/MM/YYYY)"*).
   - Thử bấm **Thu hồi** token trong `ClinicPage` → tải lại trang trên điện thoại phải báo chung `"Không mở được link..."` ngay lập tức.

---

## 7. Trạng thái đối chiếu lại 23 hạng mục §0 (Audit 27/12/2026)

- **Đã hoàn tất trong code:** `#1` (Chẩn đoán trên Đơn thuốc), `#2` (tuổi/tháng tuổi trên 3 giấy), `#4` (VA 4 hàng UC/CC/PH/BCVA), `#5` (`contactLensSpec`), `#6` (PD `colspan`, AXIS kèm `°`), `#7` (`lensTypeNote`), `#8` (`generalAdvice` + câu chân đơn), `#9` (chỉ 1 lần `window.print()`), `#10` (bỏ `section { break-inside: avoid }`, thêm `thead { display: table-header-group }`), `#11` (cân nặng `<72m`, in thêm cả Bệnh án), `#12` (Portal ẩn sạch PII, Rules chặn `secondaryPhone` + thêm `email`/`medicalHistory`), `#15` (hẹn tái khám + `encounterCode` trên Đơn kính), `#20` (IOP ẩn khi trống + cảnh báo + hiện `(Hai mắt)`), `#21` (`In trọn bộ` + QR + `.print-doc + .print-doc`, đã dọn CSS `.page-break` thừa ở đợt audit này), `#22` (`getClinicInfo` không nuốt lỗi offline).
- **Đã chủ động đổi so với bản review cũ:** `#3` — nhãn dưới QR bản in chốt dạng ngắn `"QR hết hạn ngày DD/MM/YYYY"` (`print-fix-005`), còn Portal vẫn hiển thị số ngày hiệu lực.
- **Đã bổ sung ở đợt audit 27/12/2026:** truyền `patient.medicalHistory` lên `MedicalRecordPrint`, in thêm `ADD` / `PD xa` / `PD gần` cho `oldRxExtraBlock`, dọn CSS `.page-break` thừa, và bổ sung cảnh báo mềm `|SPH| > 15 D` + `prism > 10 Δ` trong `refractionWarnings`.
- **Còn một phần (đề xuất cho vòng kế tiếp):** `#13` (QR đang `22mm` thay vì `26mm`, tách 2 dòng SĐT/giờ & thêm `pk.matcauvong.com` ở header), `#14` (sửa họ tên/DOB/giới tính/SĐT + đồng bộ `patientSnapshot` và sửa giám hộ trong Khối A), `#17` (in lịch sử trên Bệnh án kể cả khi lượt hiện tại chưa có khúc xạ), `#18` (`lensType='Other'` bắt buộc `lensTypeNote`, validate biên `BC`/`DIA`, xác nhận trước khi lưu thiếu `Objective`, chuẩn hóa `AXIS 0 → 180` ngay trên UI), `#19` (bổ sung `iop.note`), `#23` (đóng gói font `.woff2` tiếng Việt trong `public/fonts/`).
- **Vượt plan đã có sẵn:** bộ harness in PDF headless `scripts/print-test/`, chế độ `Bản lưu nội bộ` (`examShowEmpty`), và bố cục `.medical-record` co gọn để cả 3 bệnh án mẫu nằm vừa 1 trang A4.
