# Plan bổ sung — rà soát khoảng trống & hòa giải mâu thuẫn (Neon, lượt 3)

Ngày: 2026-12-06 | Nguồn: agy `gemini-4-neon-high`, `--mode plan`, `--output-format text`, text thuần, không viết code.
Log gốc: `pk-mat-design-neon-gap.log`. Prompt: `pk-mat-design-neon-gap.prompt.md`.

> **LỖI THỜI từ 6/12/2026: hệ thống online-only — mất điện/mất mạng là dừng khám.** Mọi đoạn trong file này nhắc offline-tolerant, `pendingWrites`, `persistentMultipleTabManager`, `prefetchClinicCache`, `clearIndexedDbPersistence`, precache PWA, “ẩn QR khi offline”, Walk-in offline chỉ còn giá trị lịch sử; code hiện tại khóa thao tác ghi/in khi mất mạng.

## Cách đọc

- **Mục 0–8 dưới đây TOÀN BỘ LÀ PLAN MỚI** (lượt 3): bảng rà soát khoảng trống, đặc tả chi tiết khám/khúc xạ, layout in A4, cổng tra cứu, runbook Firestore/subdomain/deploy, plan vá hẹp hệ cũ, tiêu chí nghiệm thu từng module, hòa giải mâu thuẫn, khoảng trống vận hành + cần quyết.
- **Đã có sẵn trong thiết kế cũ** (`design-neon-2026-12-06.md` Phần A + Phần B, xem bảng mục 0): kiến trúc tổng thể, schema Firestore mức khái quát, luồng đặt lịch transaction, cơ chế Capability Token, offline persistence, migration mapping, kế hoạch cắt qua + rollback, ước tính chi phí/quota Spark.
- **Mục 7 là đáp án chốt DUY NHẤT cho các mâu thuẫn Phần A vs Phần B** — nhưng các đáp án đổi tên collection (`shareTokens` → `share_tokens`, bỏ `users`, bỏ `auditLogs`) CHƯA được user duyệt áp dụng vào code đã scaffold (CI đang xanh với tên cũ); chỉ áp dụng sau khi user chốt.
- **ONLINE-ONLY theo quyết định user 6/12/2026 (thay offline-tolerant cũ):** mất điện/mất mạng là dừng khám; gỡ bỏ Firestore offline persistence và mọi hàng đợi ghi “chờ đồng bộ”, chỉ giữ banner cảnh báo mất mạng + khóa thao tác ghi. App Lock 30 phút là overlay, chỉ mở khóa khi online.

---

Dưới đây là bản **rà soát khoảng trống, hòa giải mâu thuẫn và đặc tả bổ sung chi tiết (Lượt 3)** dựa trên toàn bộ nội dung [design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md), [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md) và [ARCHITECTURE_BRIEF.md](file:///home/thebom/pk-mat/ARCHITECTURE_BRIEF.md). Bản này là **nguồn đặc tả bổ sung cuối cùng** cho OpenCode implement Phase 1 mà không phải tự suy đoán.

---

## 0. Bảng rà soát khoảng trống

| Mục | Đã có trong `design-neon-2026-12-06.md` | Chưa có / chỉ nêu chung chung / còn mâu thuẫn |
|---|---|---|
| **1. Đặt lịch (`book`)** | Phần A §5 (khung giờ, tối đa 3 BN/slot, ≤7 ngày); Phần B §3 (`schedule_overrides`, `slot_counters`); Quyết định bổ sung (bỏ `slotAvailability`, cho khách tự hủy). | Còn lẫn `slotAvailability` với `slot_counters`; chưa chốt tên trường chuẩn trên `appointments` (`date/slotTime` vs `scheduledDate/scheduledSlot`); chưa có bước cấu hình App Check reCAPTCHA v3 & cách đọc slot công khai không cần `list`. |
| **2. Tiếp nhận & Dashboard "Hôm nay" (`clinic`)** | Phần B §1 (liên kết `appointment.patientId` khi check-in), §8 (màn hình "Hôm nay", Walk-in). | Chưa đặc tả bố cục màn hình "Hôm nay", luồng chọn thành viên gia đình trùng SĐT lúc tiếp nhận, nút xử lý `no_show` / đổi lịch, và cơ chế tìm kiếm tên tiếng Việt (theo từ cuối). |
| **3. Khám lâm sàng & Kê đơn (`clinic`)** | Phần A §3 (danh sách tên trường mức khái quát của `encounters`, `prescriptions`, `medicines`); Phần B §8 (`Unified Visit Workspace`). | Chưa liệt kê đủ 9 bộ phận khám thực thể OD/OS; chưa chốt regex chuẩn cho VA; chưa có dải giá trị IOP & danh sách phương pháp đo; chưa có validation từng trường của 1 dòng thuốc; chưa chốt giao diện quản trị 61 thuốc; mâu thuẫn trạng thái encounter (5 vs 3) và `version` locking. |
| **4. Khúc xạ (`refraction`)** | Phần A §3 (Old/Obj/Final Rx mức tên trường, 6 `lensType`); Phần B §4 (mở rộng `lensType`, extension point Phase 2). | Mâu thuẫn cấu trúc doc (`1 doc/encounter` vs nhiều doc có `recordType`); mâu thuẫn danh sách `lensType`; chưa có dải số SPH/CYL/AXIS/ADD/PD/BC/DIA, quy tắc ẩn/hiện theo từng loại tròng, và quy tắc cho phép lưu Final Rx khi chưa có Objective. |
| **5. In A4 3 loại giấy (`print`)** | Phần A §6 (client-side `@media print`, 3 component, QR SVG); Quyết định 4 & 6 (A4 cho tất cả, lịch sử tóm tắt). | Chưa có thứ tự từng mục từ trên xuống cho 3 loại phiếu; chưa chốt vị trí/kích thước QR, font tiếng Việt offline, quy tắc ngắt trang nhiều trang, số lần lịch sử in kèm; còn lửng lơ cách xử lý QR khi in offline; chưa rõ quy trình in lại/in nhầm. |
| **6. Cổng tra cứu tối thiểu (`lookup`)** | Phần A §4 (Capability token 192–256 bit, hạn 30 ngày, thu hồi); Quyết định 4 & 7 (bản tối thiểu, đơn kính 90 ngày). | Chưa đặc tả UI 5 trạng thái (hợp lệ/hết hạn/thu hồi/không tồn tại/lỗi mạng) và giới hạn thực tế của Firestore Rules (`permission-denied`); chưa chốt lúc sinh token, cấu trúc chính xác của `payload` snapshot (tối thiểu hóa PII), cơ chế gia hạn 90 ngày, màn hình thu hồi và quy trình cấp lại khi mất giấy. |
| **7. Migration (`migrate`)** | Phần A §8; Phần B §2 (cutover 1 lần cho 8 BN/10 enc, giữ 61 thuốc, đối chiếu 100%); Quyết định 8 (giữ cả bản ghi test). | Cần hòa giải dòng "lọc bỏ test" ở Phần B §2; chưa nêu rõ quy tắc gom nhóm 7 dòng `Refractions` cũ vào `refractions/{encounterId}` và mapping ca `Examining` dở. |
| **8. Hạ tầng, Subdomain & Deploy** | Phần A §1(7), §2 (GitHub Pages + `dell5468`, HashRouter); Phần B §7 (project riêng `pk-matcauvong-emr`, `asia-southeast1`); Quyết định 5 (`pk.matcauvong.com`). | Mâu thuẫn hosting (`GitHub Pages` ở Phần A vs `Firebase Hosting` ở Phần B §7); chưa có runbook từng bước phân vai (Muse / OpenCode / Bác sĩ) để tạo DB, Web App, Cloudflare DNS, GitHub Pages, sync `dell5468`, tạo staff đầu tiên + Custom Claim + 2FA trên Spark. |
| **9. Vá hẹp hệ cũ (GAS + Blogger)** | Audit §2 + Phụ lục; Quyết định 2 (nửa buổi vá 3 lỗi, quá 2 tuần vá token). | Chưa có hướng dẫn chi tiết từng lỗi (vị trí hàm/cột, nội dung sửa chính xác, cách test tay, rollback, người thực hiện, đặc tả gói vá token dự phòng). |
| **10. Nghiệm thu & Vận hành sau cắt qua** | Phần A §9 (checklist ngắn 7 dòng), §10 (nhắc cron backup restic); Phần B §9 (offline). | Checklist Go/No-Go chưa đủ chi tiết theo từng module và thiếu tiêu chí No-Go cứng; chưa có plan chi tiết cho cron backup + kiểm chứng khôi phục, dọn token hết hạn, prefetch đầu buổi, xóa IndexedDB khi logout, và kiểm chứng Rules Emulator khi `dell5468` thiếu Java. |

---

## 1. Màn hình khám lâm sàng + khúc xạ chi tiết (Unified Visit Workspace, single-operator)

### 1.1. Màn hình "Hôm nay" (`/#/clinic`)
Bố cục 1 màn hình cho 1 bác sĩ làm cả tiếp đón + khám + khúc xạ:
- **Thanh đầu trang:**
  - Ô **Tìm bệnh nhân nhanh** (nhập SĐT hoặc tên không dấu, debounce 200ms).
  - Nút chính **"+ Tiếp nhận trực tiếp (Walk-in)"** (hoạt động cả khi offline). **[LỖI THỜI 6/12/2026: online-only — mất mạng là khóa nút.]**
  - Chỉ báo trạng thái kết nối: `Online` (xanh) / `Đang đồng bộ...` (xanh dương) / `Ngoại tuyến — N thay đổi chờ đồng bộ` (vàng).
- **Khối 1 — Lịch hẹn hôm nay (`appointments` có `scheduledDate == hôm nay`, sắp theo `scheduledSlot ASC`):**
  - Mỗi hàng hiện: Giờ slot, Tên khách, SĐT, Ghi chú, Badge trạng thái (`booked | checked_in | completed | cancelled | no_show`).
  - Lịch `booked` đã quá `slotStartAt + 30 phút` tự tô nền vàng cảnh báo + hiện nút **"Không đến (No-show)"** (đổi sang `no_show`, không giảm counter).
  - Nút hành động trên lịch `booked`: **"Tiếp nhận"** (chính), **"Đổi lịch"** (chỉ bật khi online), **"Hủy"** (chỉ bật khi online).
- **Khối 2 — Lượt khám hôm nay (`encounters` có `visitDate == hôm nay`, `onSnapshot` realtime):**
  - Nhóm trên: **`in_progress`** (sắp theo `queueOrder ASC`), bấm vào mở thẳng `/#/clinic/visit/:encounterId`.
  - Nhóm dưới (thu gọn): **`completed`** và **`cancelled`**, bấm vào mở xem lại / in lại.

### 1.2. Luồng Tiếp nhận & Xử lý trùng SĐT gia đình
- **Từ lịch hẹn (`Check-in`, cần online):**
  1. Bấm **"Tiếp nhận"** → mở modal đối chiếu, tự truy vấn `patients` có `phone == appointment.guestPhone`.
  2. Nếu có **≥ 1 hồ sơ trùng SĐT** (VD: bố + 2 con dùng chung 1 SĐT): hiển thị danh sách chọn gồm `Họ tên | Ngày sinh (Tuổi) | Giới tính | Lần khám gần nhất`, nút **"Chọn bệnh nhân này"** cho từng người, và nút **"+ Tạo thành viên mới dùng chung SĐT"**.
  3. Nếu có **0 hồ sơ**: mở ngay form tạo `patient` mới điền sẵn `fullName`, `phone`, `dob` (nếu có).
  4. Xác nhận → chạy `writeBatch` nguyên tử: tạo `encounters/{newId}` (`status: 'in_progress'`, `appointmentId`, `patientId`, `patientSnapshot`, `queueOrder: Date.now()`, `version: 1`) + cập nhật `appointments/{id}` (`patientId`, `encounterId: newId`, `status: 'checked_in'`) → chuyển thẳng vào `/#/clinic/visit/:newId`.
- **Tiếp nhận trực tiếp (`Walk-in`, chạy được cả offline):** **[LỖI THỜI 6/12/2026: online-only — bỏ nhánh offline/cache local.]**
  - Mở cùng modal tìm theo SĐT/tên (trên cache local nếu offline) hoặc tạo `patient` mới → dùng `setDoc` (KHÔNG dùng transaction, KHÔNG đụng `slot_counters`) tạo `encounters/{newId}` với `appointmentId: null`, `status: 'in_progress'` → mở thẳng `/#/clinic/visit/:newId`.

### 1.3. Unified Visit Workspace (`/#/clinic/visit/:encounterId`)
- **Header cố định (sticky):** Họ tên BN, Tuổi (nếu `< 72 tháng` hiển thị rõ `XX tháng` + tên/SĐT giám hộ), Giới tính, `patientCode`, **badge đỏ Dị ứng** (hiện ngay nếu `allergies` khác rỗng), trạng thái (`Đang khám` / `Đã hoàn tất` / `Đã hủy`), trạng thái lưu (`Đã lưu HH:mm` / `Đang lưu...` / `Chờ đồng bộ`), các nút: **Lưu**, **Hoàn tất khám**, **In A4**, menu phụ (**Mở lại để sửa**, **Hủy lượt khám**), nút mở drawer **Lịch sử khám cũ** bên phải.
- Giao diện gồm 4 khối/tab liền mạch theo thứ tự nhập của 1 bác sĩ (chuyển tab giữ nguyên state, auto-save nháp sau 1.5 giây ngừng gõ hoặc khi đổi tab):

#### Khối A — Hành chính bệnh nhân (`patients/{patientId}`, có thể thu gọn)
- `fullName`: string bắt buộc, 2–100 ký tự.
- `dob`: `"YYYY-MM-DD"`, bắt buộc, `>= 1900-01-01` và `<= hôm nay`.
- `gender`: `'M' | 'F' | 'O'`, bắt buộc.
- `phone`: string bắt buộc, chuẩn hóa bỏ khoảng trắng/dấu gạch, regex `/^0[35789]\d{8}$/`.
- `secondaryPhone`: string | null, cùng regex nếu có.
- `nationalId`: string | null, nếu có phải 9 hoặc 12 chữ số (`/^\d{9}(\d{3})?$/`).
- `address`: string | null, ≤ 200 ký tự.
- `guardian`: `{ name: string, relation: 'Bố' | 'Mẹ' | 'Ông/Bà' | 'Khác', phone: string } | null`. **Quy tắc bắt buộc:** nếu số tháng tuổi tại `visitDate` `< 72` thì `guardian` bắt buộc khác `null` và đủ 3 trường (có nút copy nhanh SĐT từ `phone`).
- `allergies`: string, ≤ 300 ký tự (lưu trên `patients`, tự hiển thị nổi bật ở mọi lượt khám).
- `medicalHistory`: string, ≤ 1000 ký tự (tiền sử bệnh toàn thân & mắt cố định của BN).
- *(Khi sửa `fullName`, `dob`, `gender`, `phone` trên `patients` trong lượt khám đang mở, đồng bộ cập nhật luôn `encounters.patientSnapshot`.)*

#### Khối B — Khám lâm sàng & Đơn thuốc (`encounters/{encounterId}` + `prescriptions/{encounterId}`)
Thứ tự nhập từ trên xuống:
1. **Lý do khám (`chiefComplaint`):** string ≤ 300 ký tự (bắt buộc nhập khi bấm *Hoàn tất khám*).
2. **Bệnh sử (`hpi`):** textarea ≤ 2000 ký tự.
3. **Tiền sử bổ sung đợt khám (`historyNote`):** string ≤ 1000 ký tự (tùy chọn; hiển thị kèm `patients.medicalHistory` ngay phía trên để tham khảo).
4. **Thị lực (`va` — 100% kiểu `string`, tuyệt đối không ép kiểu số hay Date):**
   - Bảng 2 cột **OD (Mắt phải)** / **OS (Mắt trái)** × 3 hàng:
     - Không kính: `va.ucOd`, `va.ucOs`
     - Có kính cũ: `va.ccOd`, `va.ccOs`
     - Kính lỗ: `va.phOd`, `va.phOs`
   - Validation (≤ 20 ký tự, cho phép chuỗi rỗng nếu chưa đo; có thanh chọn nhanh giá trị hay dùng):
     - Chấp nhận 1 trong các định dạng chuẩn sau (không phân biệt hoa/thường phần chữ):
       - Thang thập phân/10: `/^([1-9]|10)\/10(\s*[+-][1-3])?$/` (VD `10/10`, `7/10`, `8/10 +1`)
       - Thang Snellen 20: `/^20\/(10|15|20|25|30|40|50|60|70|80|100|200|400)(\s*[+-][1-3])?$/`
       - Số thập phân: `/^(0\.\d{1,2}|1\.[025]|1\.0|1)$/`
       - Thị lực thấp nhãn khoa VN: `/^(ĐNT|DNT)\s*\d+(\.\d+)?\s*(m|cm)$/i` (VD `ĐNT 2m`, `ĐNT 50cm`), `/^BBT(\s*\d+(\.\d+)?\s*(m|cm))?$/i`, `/^(ST|AS)\([+-]\)(\s+[A-Za-zÀ-ỹ\s]{1,12})?$/i` (VD `ST(+)`, `ST(-)`, `ST(+) hướng tốt`), hoặc các giá trị cố định: `KHT`, `Không hợp tác`, `Mù`, `Không đo được`.
     - Chặn mọi chuỗi dạng ngày ISO/Việt (`YYYY-MM-DD`, `DD/MM/YYYY`).
5. **Nhãn áp (`iop`):**
   - `iop.od`, `iop.os`: `number | null`, dải hợp lệ `[0, 80]` mmHg (tối đa 1 số thập phân); hiện cảnh báo mềm màu đỏ nếu `> 21` hoặc `< 6`.
   - `iop.method`: `'NCT' | 'Goldmann' | 'iCare' | 'Schiotz' | 'Palpation' | null` (mặc định `'NCT'`).
   - `iop.note`: `string` ≤ 100 ký tự (dùng khi `Palpation` như `Tn`, `T+1` hoặc ghi giờ đo).
6. **Khám thực thể (`exam` — cấu trúc `{ od: string, os: string }`, mỗi trường ≤ 500 ký tự):**
   - Gồm **9 bộ phận** theo trình tự khám sinh hiển vi từ trước ra sau (có nút **"Điền nhanh: Bình thường"** cho từng dòng và nút **"Tất cả bình thường"**):
     1. `eyelidLacrimal` — Mi mắt & Lệ bộ
     2. `conjunctiva` — Kết mạc
     3. `cornea` — Giác mạc
     4. `anteriorChamber` — Tiền phòng
     5. `irisPupil` — Mống mắt & Đồng tử
     6. `lens` — Thể thủy tinh
     7. `vitreous` — Dịch kính
     8. `fundus` — Đáy mắt (Võng mạc & Gai thị)
     9. `motilityOrbit` — Vận nhãn & Hốc mắt
   - Kèm `exam.otherFindings` (`string` chung, ≤ 500 ký tự).
7. **Chẩn đoán (`diagnoses`):** mảng `[{ code: string | null, name: string, eye: 'OD' | 'OS' | 'OU' | 'NONE' }]`.
   - Có danh sách gợi ý nhanh các chẩn đoán mắt hay gặp (H52.1 Cận thị, H52.0 Viễn thị, H52.2 Loạn thị, H52.4 Lão thị, H10 Viêm kết mạc, H04.1 Khô mắt, H00 Chắp/Lẹo...).
   - **Bắt buộc có ít nhất 1 chẩn đoán** (`name` ≥ 2 ký tự) mới được bấm *Hoàn tất khám*.
8. **Ghi chú bác sĩ (`doctorNote`):** textarea ≤ 2000 ký tự.
9. **Hẹn tái khám (`followUpDate`, `followUpNote`):** `followUpDate` kiểu `"YYYY-MM-DD" | null` (nếu nhập phải `>= visitDate`), `followUpNote` ≤ 200 ký tự (có nút nhanh `+1 tuần`, `+1 tháng`, `+3 tháng`, `+6 tháng`).
10. **Đơn thuốc (`prescriptions/{encounterId}` — hiển thị liền cuối Khối B, lưu doc riêng atomic):**
    - Ô chọn thuốc autocomplete từ danh mục `medicines` (`active == true`, tìm theo không dấu tên hoặc hoạt chất); cho phép gõ thuốc ngoài danh mục (`medicineId: null`).
    - Cấu trúc và validation của từng dòng trong `items[]`:
      - `medicineId`: `string | null`
      - `name`: `string` bắt buộc, 2–150 ký tự
      - `activeIngredient`: `string` tùy chọn, ≤ 150 ký tự
      - `eye`: `'OD' | 'OS' | 'OU' | 'PO' | 'OTHER'` (Mắt phải / Mắt trái / Hai mắt / Uống / Khác) — bắt buộc
      - `dosage`: `string` bắt buộc, 1–50 ký tự (VD `"1 giọt"`, `"1 viên"`)
      - `frequency`: `string` bắt buộc, 1–80 ký tự (VD `"4 lần/ngày"`, `"Tối trước ngủ"`)
      - `durationDays`: `integer | null`, `[1, 365]` (tùy chọn cho thuốc dùng theo nhu cầu)
      - `quantity`: `number` bắt buộc, `> 0` và `<= 999`
      - `unit`: `string` bắt buộc, 1–30 ký tự (VD `"Lọ"`, `"Hộp"`, `"Viên"`, `"Tuýp"`)
      - `instruction`: `string` tùy chọn, ≤ 200 ký tự
    - `generalAdvice`: `string` ≤ 1000 ký tự.
    - Lưu nguyên mảng `items[]` trong 1 lần `setDoc/updateDoc` (atomic). Cập nhật đồng thời `encounters.hasPrescription = items.length > 0`.

#### Khối C — Khúc xạ (`refractions/{encounterId}`, 1-1 với encounter)
- Nút đầu khối: **"Tải Kính cũ (Old Rx) từ lần khám gần nhất"** (đọc `refractions` mới nhất của `patientId` có `finalRx != null` đổ sang `oldRx`).
- **Thứ tự nhập 3 tầng:**
  1. **Old Rx (`oldRx | null`):** `od/os: { sph, cyl, axis }`, `addOd`, `addOs`, `pd`, `vaOd`, `vaOs`, `note`.
  2. **Objective (`objective | null`):** `method` (`'AutoRef' | 'Retinoscopy' | 'Cycloplegic' | 'Other'`), `cycloplegicAgent` (tùy chọn), `od/os: { sph, cyl, axis }`.
  3. **Final Rx (`finalRx | null`):** `lensType` (enum 8 giá trị), `lensTypeNote` (tùy chọn, bắt buộc khi `Other`), `od/os: { sph, cyl, axis }`, `addOd`, `addOs`, `pdFar`, `pdNear` (tùy chọn thêm tách nửa PD `pdFarOd/pdFarOs`), `vaOd`, `vaOs`, `contactLensSpec` (`{ bcOd, bcOs, diaOd, diaOs, brand, wearSchedule } | null`), `instructions` (≤ 500 ký tự).
- **Dải giá trị & Validation Khúc xạ:**
  - `sph`: `number | null`, `[-30.00, +30.00]`, bội số `0.25` (hiển thị luôn có dấu `+`/`-` và 2 chữ số thập phân; cảnh báo mềm nếu `|sph| > 15`).
  - `cyl`: `number | null`, `[-12.00, +12.00]`, bội số `0.25`.
  - `axis`: `integer | null`, `[1, 180]` (nhập `0` tự chuẩn hóa về `180`). **Ràng buộc bắt buộc:** nếu `cyl != null && cyl !== 0` thì `axis` bắt buộc phải có; nếu `cyl == null || cyl === 0` thì `axis` tự xóa về `null`.
  - `addOd`, `addOs`: `number | null`, `[+0.50, +4.00]`, bội số `0.25`.
  - `pdFar`: `number | null`, `[40, 80]` mm (bước `0.5`); `pdNear`: `[38, 78]` mm (`pdNear <= pdFar` nếu có cả hai).
  - `bcOd/bcOs`: `[6.5, 10.0]` mm; `diaOd/diaOs`: `[8.0, 16.0]` mm.
  - `vaOd/vaOs`: cùng quy tắc chuỗi VA ở Khối B.
- **Enum `lensType` (8 giá trị) & Quy tắc ẩn/hiện trường trên Final Rx:**

| `lensType` | Nhãn hiển thị & in | `ADD` | `PD xa / gần` | `contactLensSpec` | `lensTypeNote` |
|---|---|---|---|---|---|
| `SV_Glasses` | Kính đơn tròng | Ẩn | Hiện PD xa | Ẩn | Tùy chọn |
| `Bifocal` | Kính hai tròng | **Bắt buộc** (≥1 mắt) | Hiện cả xa & gần | Ẩn | Tùy chọn |
| `Progressive` | Kính đa tròng | **Bắt buộc** (≥1 mắt) | Hiện cả xa & gần | Ẩn | Tùy chọn |
| `Myopia_Control` | Tròng kiểm soát cận thị | Ẩn | Hiện PD xa | Ẩn | Hiện (tên dòng tròng) |
| `SV_Contact` | Kính áp tròng đơn tròng | Ẩn | Ẩn | Hiện (`BC/DIA/Hãng`) | Tùy chọn |
| `Progressive_Contact` | Kính áp tròng đa tròng | **Bắt buộc** (≥1 mắt) | Ẩn | Hiện (`BC/DIA/Hãng`) | Tùy chọn |
| `Ortho_K` | Kính áp tròng ban đêm (Ortho-K) | Ẩn | Ẩn | Hiện (`BC/DIA/Hãng/Lịch đeo`) | Tùy chọn |
| `Other` | Loại khác | Tùy chọn | Tùy chọn | Tùy chọn | **Bắt buộc** |

- **Lưu Final Rx khi chưa có Objective:** **ĐƯỢC PHÉP LƯU**, nhưng hiển thị **cảnh báo mềm (non-blocking)** yêu cầu 1 bấm xác nhận (*"Chưa nhập Khúc xạ khách quan — Xác nhận lưu Đơn kính cuối?"*) để phục vụ ca tái kiểm tra / giữ nguyên độ cũ. Khi `finalRx != null`, cập nhật `encounters.hasRefraction = true`. Chừa 1 vị trí hành động (ẩn ở Phase 1) cuối Khối C cho nút *"Tạo đơn bán kính (Phase 2)"*.

### 1.4. Vòng đời trạng thái Encounter, `version` và xử lý 2 tab cùng máy
- **Vòng đời chốt duy nhất (3 trạng thái):**
  - `in_progress`: mặc định ngay khi tiếp nhận (Check-in hoặc Walk-in).
  - `completed`: bác sĩ bấm **"Hoàn tất khám"** (đạt validation: hành chính đủ + giám hộ nếu <72 tháng + có `chiefComplaint` + có ≥ 1 chẩn đoán) → ghi `completedAt = serverTimestamp()`; nếu có `appointmentId` và đang online thì cập nhật `appointments.status = 'completed'`.
  - `cancelled`: bác sĩ bấm **"Hủy lượt khám"** (bắt buộc nhập `cancelReason` ngắn) → ghi `cancelledAt`. Không mở lại từ `cancelled`.
  - `completed → in_progress`: bác sĩ bấm **"Mở lại để sửa"** → ghi `reopenedAt`; nếu đã có `share_tokens` active thì hiện thanh nhắc *"Đã có mã QR đang hoạt động — nhớ bấm Cập nhật hoặc Thu hồi sau khi sửa xong"*.
  - Quyền chuyển trạng thái: chỉ `isStaff()`.
- **`version` (Optimistic Locking) vs Pessimistic Locking:**
  - **BỎ** pessimistic locking (không khóa hồ sơ khi mở).
  - **GIỮ** trường `version` (số nguyên, khởi tạo `1`, tăng `+1` mỗi lần lưu) trên `encounters`, `refractions`, `prescriptions` để phát hiện ghi đè nhầm ở tầng client (KHÔNG ép check trong `runTransaction` để không phá khả năng lưu offline). **[LỖI THỜI 6/12/2026: lý do “lưu offline” không còn; online-only.]**
  - **Xử lý 2 tab trên cùng 1 máy:** Bật `persistentMultipleTabManager` trong Firestore SDK để các tab dùng chung 1 IndexedDB nhất quán và lắng nghe `onSnapshot` của chính encounter đang mở. Nếu `snapshot.version > localLoadedVersion` khi người dùng đang có thay đổi chưa lưu → hiện banner cảnh báo *"Hồ sơ vừa được cập nhật ở tab/thiết bị khác lúc HH:mm"* với 2 nút **"Tải bản mới nhất"** hoặc **"Giữ bản đang nhập và ghi đè"**. **[LỖI THỜI 6/12/2026: đã gỡ Firestore offline persistence; so sánh `version` vẫn giữ nhưng không dựa IndexedDB.]**

### 1.5. Quản lý danh mục thuốc (`/#/clinic/medicines`)
- Chỉ `isStaff()` truy cập. Hiển thị toàn bộ 61 thuốc đã import (tải 1 lần vào bộ nhớ, lọc tức thì trên client).
- Thanh tìm kiếm theo tên không dấu (`nameNormalized`) và hoạt chất (`activeIngredient`); bộ lọc `Đang dùng / Đã ẩn / Tất cả`.
- Thao tác: **Thêm thuốc**, **Sửa** (`name`, tự sinh `nameNormalized`, `activeIngredient`, `unit`, `defaultDosage`, `defaultFrequency`, `defaultInstruction`), **Vô hiệu hóa / Kích hoạt lại** (`active: false / true`). **Cấm xóa cứng** để không ảnh hưởng đơn thuốc lịch sử.

---

## 2. Layout in A4 chi tiết cho 3 loại giấy

### 2.1. Quy chuẩn kỹ thuật chung (`@media print`)
- **Khổ giấy & lề:** `@page { size: A4 portrait; margin: 12mm 15mm 14mm 15mm; }`.
- **Font tiếng Việt:** Đóng gói sẵn font không chân hỗ trợ đầy đủ dấu tiếng Việt (khuyến nghị **Be Vietnam Pro** hoặc **Inter** subset `vietnamese + latin` dạng `.woff2` trong `public/fonts/`, precache bởi PWA Service Worker — không tải CDN ngoài). **[LỖI THỜI 6/12/2026: không cần precache offline; font đóng gói tĩnh vẫn giữ.]** Cỡ chữ chuẩn `10.5pt` (`line-height: 1.4`), tiêu đề phiếu `15pt bold`, chú thích `8.5pt`.
- **Tối ưu máy in laser đen trắng:** Đường kẻ mảnh `#333`/`#999`, nền tiêu đề bảng xám nhạt `#f3f4f6`, không dựa vào màu sắc để phân biệt nội dung.
- **Header chung (lấy động từ `clinic_config/schedule.clinicInfo`, không hard-code):**
  - Trái (75%): **Tên phòng khám** (in hoa đậm), Địa chỉ, SĐT, Giờ làm việc, Website (`pk.matcauvong.com`).
  - Phải (25%): **Mã QR SVG nội bộ** kích thước **`26mm × 26mm`** (mức sửa lỗi ECC `M`, viền trắng ≥ 2mm). Ngay bên dưới QR in 2 dòng `7.5pt` căn giữa: *"Quét mã xem hồ sơ"* và *"Hiệu lực đến DD/MM/YYYY"*.
  - Bên dưới header: đường kẻ ngang `1pt`.
- **Footer chữ ký chung (bọc trong `break-inside: avoid`):**
  - Trái: Hẹn tái khám (nếu có) + mã đối chiếu nhỏ (`encounterCode` / `patientCode`).
  - Phải: `Ngày DD tháng MM năm YYYY` → `clinicInfo.doctorTitle` (VD *Bác sĩ chuyên khoa Mắt*) → khoảng trống ký `22mm` → **`clinicInfo.doctorName`** (in đậm).
- **Quy tắc ngắt trang khi nội dung > 1 trang A4:**
  - Đặt `break-inside: avoid` cho từng khối nhỏ (khối hành chính, từng dòng `<tr>` thuốc, bảng khúc xạ, khối chữ ký) — **không** bọc toàn bộ bảng lớn bằng `break-inside: avoid`.
  - Tiêu đề các mục dùng `break-after: avoid`.
  - Bảng đơn thuốc dùng `thead { display: table-header-group; }` để lặp lại dòng tiêu đề nếu sang trang 2.
  - Khi bấm **"In trọn bộ"**, mỗi phiếu bọc trong wrapper có `break-before: page` (trừ phiếu đầu).

### 2.2. Thứ tự từng mục từ trên xuống cho 3 loại giấy A4

1. **Bệnh án khám mắt (`MedicalRecordPrint`):**
   1. Header PK + Khối QR (góc trên phải `26×26mm`).
   2. Tiêu đề: **PHIẾU KHÁM BỆNH CHUYÊN KHOA MẮT** + Ngày khám & `encounterCode`.
   3. **Hành chính BN (lưới 2 cột):** Họ tên (in hoa đậm), Ngày sinh & Tuổi (`XX tháng` nếu <72 tháng), Giới tính, `patientCode`, SĐT, Địa chỉ; dòng riêng nếu <72 tháng: **Người giám hộ** (Tên – Quan hệ – SĐT); dòng nổi bật (khung viền nếu có): **Dị ứng**, Tiền sử.
   4. **Lý do khám & Bệnh sử:** `chiefComplaint`, `hpi`.
   5. **Thị lực & Nhãn áp (bảng 2 mắt OD / OS):** VA Không kính (UC), Có kính cũ (CC), Kính lỗ (PH); Nhãn áp (mmHg + phương pháp đo).
   6. **Khám thực thể (bảng 3 cột: Bộ phận | OD | OS):** Chỉ in những bộ phận trong 9 mục có dữ liệu (ẩn dòng rỗng để gọn trang).
   7. **Chẩn đoán:** Danh sách chẩn đoán (in đậm, kèm mắt OD/OS/OU và mã ICD nếu có).
   8. **Tóm tắt xử trí:** Nếu có Final Rx → in 1 bảng rút gọn `OD/OS: SPH / CYL / AXIS / ADD / PD / Loại tròng`; nếu có đơn thuốc → ghi *"Xem Đơn thuốc đính kèm"* (hoặc liệt kê tên thuốc ngắn); `doctorNote`; **Hẹn tái khám**.
   9. **Lịch sử khám tóm tắt (theo Quyết định 4):** Bảng gọn tối đa **5 lần khám gần nhất** trước lượt này (ẩn nếu là lần khám đầu): `Ngày khám | Chẩn đoán chính | Final Rx rút gọn (OD / OS)`.
   10. Footer chữ ký bác sĩ.

2. **Đơn kính (`GlassesRxPrint`):**
   1. Header PK + Khối QR (góc trên phải `26×26mm`, hiển thị hạn 30 ngày hoặc 90 ngày nếu đã chọn kéo dài).
   2. Tiêu đề: **ĐƠN KÍNH** + Ngày khám & `encounterCode`.
   3. **Hành chính rút gọn:** Họ tên, Ngày sinh/Tuổi, Giới tính, SĐT, `patientCode` (và Giám hộ nếu <72 tháng).
   4. **Bảng Thông số Đơn kính chính (`Final Rx`, cỡ chữ `11pt`, kẻ ô đậm rõ):**
      - Cột: `Mắt | Cầu (SPH) | Trụ (CYL) | Trục (AXIS) | Cộng (ADD) | PD (mm) | Thị lực (VA)` (ẩn cột `ADD` với đơn tròng/Myopia_Control; ẩn `PD` và hiện hàng `BC / DIA / Hãng / Lịch đeo` với nhóm áp tròng/Ortho-K).
      - Hai hàng: `Mắt phải (OD)` và `Mắt trái (OS)`, số luôn có dấu `+`/`-` và 2 chữ số thập phân.
   5. **Loại tròng chỉ định** (`lensType` tiếng Việt + `lensTypeNote`) & **Hướng dẫn sử dụng kính** (`instructions`).
   6. **Thông tin khúc xạ bổ sung (tận dụng không gian A4):**
      - Bảng nhỏ so sánh **Kính cũ (Old Rx)** & **Thị lực không kính (VA UC)** (chỉ hiện nếu có).
      - **Lịch sử độ kính gần nhất (tối đa 5 lần có Final Rx trước đó):** `Ngày | OD (SPH/CYL/AXIS) | OS (SPH/CYL/AXIS) | Loại tròng`.
   7. Hẹn tái khám kiểm tra độ + Footer chữ ký bác sĩ.

3. **Đơn thuốc (`PrescriptionPrint`):**
   1. Header PK + Khối QR (góc trên phải `26×26mm`).
   2. Tiêu đề: **ĐƠN THUỐC** + Ngày kê & `encounterCode`.
   3. **Hành chính BN:** Họ tên, Ngày sinh/Tuổi (`XX tháng` nếu <72 tháng), Giới tính, Địa chỉ, SĐT, **Người giám hộ** (nếu <72 tháng), **Dị ứng** (đóng khung in đậm nếu có), **Chẩn đoán**.
   4. **Danh sách thuốc (đánh số 1, 2, 3...; mỗi thuốc bọc `break-inside: avoid`):**
      - Dòng 1: `STT. Tên thuốc (Hoạt chất)` — căn phải in đậm: `Số lượng + Đơn vị`.
      - Dòng 2 (thụt lề): `Mắt/Đường dùng` • `Liều` • `Tần suất` • `Số ngày` • `Hướng dẫn cụ thể`.
   5. **Lời dặn chung (`generalAdvice`)** & **Hẹn tái khám**.
   6. Footer chữ ký bác sĩ + ghi chú *"Mang theo đơn này khi tái khám"*. *(Không in lịch sử khám cũ trên Đơn thuốc để nhà thuốc đọc gọn; BN xem lịch sử qua QR).*

### 2.3. In offline & Xử lý in lại / in nhầm
> **LỖI THỜI từ 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám.** Mục “in khi offline / ẩn QR offline” dưới đây không còn áp dụng; mất mạng thì khóa nút In và báo lỗi.
- **In khi offline (CHỐT 1 CÁCH DUY NHẤT):** **Ẩn mã QR SVG**, thay bằng khung nét đứt `26×26mm` chứa chữ *"In ngoại tuyến — Không có mã QR tra cứu"*. Không in QR chứa token chưa sync để tránh tình huống BN quét ngay bằng 4G thấy báo lỗi. **[LỖI THỜI 6/12/2026 — không còn nhánh in offline.]**
- **In lại bình thường:** Nếu lượt khám đã có token đang active (`revoked == false && expiresAt > now`), **tái sử dụng token đó** và tự refresh `payload` (nếu dữ liệu vừa sửa), không tạo nhiều token trùng lặp.
- **In nhầm BN / lộ tờ đơn:** Bấm **"Thu hồi cũ & In mã QR mới"** → đặt `revoked: true, revokedAt: serverTimestamp()` trên token cũ, tạo `tokenId` mới hoàn toàn rồi in lại.

---

## 3. Cổng tra cứu tối thiểu (Patient Portal — `/#/lookup?t=<tokenId>`)

### 3.1. UI 5 trạng thái màn hình
1. **Token hợp lệ (Mobile-first, 1 cột, không yêu cầu đăng nhập):**
   - Header PK (Tên, địa chỉ, SĐT bấm gọi `tel:`).
   - Thẻ định danh tối thiểu: Họ tên, Ngày sinh, Giới tính, Ngày khám, badge **"Hiệu lực đến DD/MM/YYYY"**.
   - Nút hành động chính: **"In / Lưu PDF"** (mở khung in A4 sạch bằng `window.print()`).
   - Thứ tự các khối nội dung (ẩn khối nào rỗng):
     1. *Chẩn đoán, Ghi chú bác sĩ & Hẹn tái khám*.
     2. *Thị lực & Nhãn áp* (bảng OD/OS).
     3. *Đơn kính (Final Rx)* — bảng OD/OS + loại tròng + hướng dẫn đeo.
     4. *Đơn thuốc* — từng dòng thuốc rõ ràng + lời dặn.
     5. *Tóm tắt khám thực thể* (các mục có ghi nhận).
     6. *Lịch sử khám tóm tắt* — tối đa 10 lần khám trước (ngày, chẩn đoán chính, Final Rx rút gọn).
   - Footer: nhắc liên kết tự hết hạn và SĐT liên hệ nếu cần khóa sớm.
2. **Link sai định dạng / thiếu `?t=`:** Validate phía client (`!/^[A-Za-z0-9_-]{32,64}$/.test(t)`) → không gọi Firestore, hiện màn hình **"Liên kết tra cứu không hợp lệ"** + hướng dẫn quét lại mã QR.
3. **Token hết hạn / Đã bị thu hồi / Không tồn tại:**
   - *Ràng buộc bảo mật bắt buộc:* Firestore Rules chỉ cho `get` khi `revoked == false && expiresAt > request.time`, nên cả 3 trường hợp này đều bị server trả về `permission-denied` (hoặc `!exists`) để không bao giờ truyền `payload` PII xuống trình duyệt và không lộ trạng thái token cho người ngoài.
   - Do đó hiển thị **1 màn hình thống nhất thân thiện**: **"Liên kết đã hết hạn, đã bị thu hồi hoặc không tồn tại"** kèm SĐT/Zalo phòng khám để liên hệ cấp lại link mới. *(Riêng khi bác sĩ mở link trên máy đã đăng nhập Staff, app đọc được đủ metadata và hiện rõ lý do chính xác: "Đã hết hạn ngày..." hay "Đã thu hồi lúc...").*
4. **Đang tải:** Skeleton loading (không màn hình trắng).
5. **Lỗi mạng / Ngoại tuyến:** Phát hiện `!navigator.onLine` hoặc mã lỗi `unavailable` → hiện **"Không có kết nối internet. Vui lòng kiểm tra Wi-Fi/4G"** + nút **"Thử lại"**.

### 3.2. Luồng sinh Token, Payload Snapshot & Đơn kính 90 ngày
- **Thời điểm sinh token:** Sinh theo yêu cầu khi bác sĩ bấm **"In A4"** hoặc bấm **"Tạo link QR"** trong trạng thái online (không tự sinh hàng loạt khi chưa dùng).
- **Liên kết:** 1 doc `share_tokens/{tokenId}` gắn 1 `encounterId` + 1 `patientId`. `tokenId` sinh bằng `crypto.getRandomValues` 32 bytes → base64url 43 ký tự (256-bit entropy).
- **Đơn kính kéo dài 90 ngày (Quyết định 4):** **Dùng CÙNG 1 token** của lượt khám đó, nâng `expiresAt = now + 90 ngày` (`ttlDays: 90`) khi bác sĩ chọn nhanh tùy chọn **90 ngày** (mặc định là **30 ngày**; có các nút chọn nhanh `7 / 30 / 90 ngày`). Không tạo 2 token song song cho cùng 1 lượt khám.
- **Cấu trúc chính xác `share_tokens/{tokenId}`:**
  - Metadata: `patientId`, `encounterId`, `ttlDays` (`7 | 30 | 90`), `expiresAt` (`Timestamp`), `revoked` (`boolean`), `revokedAt` (`Timestamp | null`), `createdAt`, `createdBy`, `updatedAt`.
  - `payload` (snapshot chỉ-đọc, **tối thiểu hóa PII — KHÔNG đưa SĐT, CCCD, địa chỉ, SĐT giám hộ vào payload**):
    - `clinic`: `{ name, address, phone, doctorName, doctorTitle }`
    - `patient`: `{ fullName, dob, gender, patientCode }`
    - `visit`: `{ encounterCode, visitDate, chiefComplaint, va, iop, examSummary, diagnoses, doctorNote, followUpDate, followUpNote }`
    - `refraction`: `null` hoặc `{ lensType, lensTypeNote, finalRx, oldRxSummary, instructions }`
    - `prescription`: `null` hoặc `{ items, generalAdvice }`
    - `history`: mảng tối đa **10 lần khám gần nhất** trước lượt này (`visitDate < current`), mỗi phần tử gồm đúng 5 trường: `{ visitDate, diagnosesSummary, finalRxOd, finalRxOs, lensType }`.

### 3.3. Thu hồi & Quy trình cấp lại khi BN mất giấy QR
- **Màn hình thu hồi:**
  1. Ngay trong tab **In & QR** của từng lượt khám (`/#/clinic/visit/:encounterId`): hiển thị token hiện tại, ngày hết hạn, nút **Copy link**, **Hiện QR**, **Thu hồi**.
  2. Trang quản lý tập trung **`/#/clinic/tokens`**: liệt kê các token đang active (`revoked == false && expiresAt > now`), có ô tìm theo tên/mã lượt khám và nút **Thu hồi** 1 chạm.
- **Ai thu hồi được:** chỉ `isStaff()`. Sau khi thu hồi, BN mở/tải lại link sẽ bị chặn ngay lập tức.
- **Quy trình BN làm mất giấy QR:**
  1. BN nhắn Zalo hoặc gọi điện tới PK.
  2. Bác sĩ xác minh nhanh tối thiểu 2 thông tin (Họ tên + Ngày sinh/SĐT + ngày khám gần nhất).
  3. Bác sĩ mở lượt khám của BN → bấm **"Thu hồi cũ & Cấp link mới"** (luôn thu hồi token cũ vì giấy cũ đã thất lạc) → chọn hạn `7 / 30 / 90 ngày` → bấm **Copy link** gửi Zalo cho BN.

---

## 4. Tạo Firestore DB + Web App + Subdomain `pk.matcauvong.com` + Deploy GitHub Pages

**CHỐT 1 PHƯƠNG ÁN HOSTING DUY NHẤT:** Subdomain `pk.matcauvong.com` trỏ về **GitHub Pages** (qua Cloudflare DNS) + đồng bộ cùng bản build tĩnh về **`dell5468`** (qua Tailscale HTTPS). **KHÔNG dùng Firebase Hosting.**

### Bước 1 — Tạo Firestore DB & bật Auth trên `pk-matcauvong-emr` `[Muse - trình duyệt, tài khoản matcauvongcom@gmail.com]`
1. **Tạo Firestore Database:** Console `pk-matcauvong-emr` → Build → Firestore Database → Create database → chọn Location **`asia-southeast1` (Singapore)** → chọn **Start in production mode** (deny-all mặc định).
2. **Bật Firebase Auth:** Build → Authentication → Get started → bật **Anonymous** (cho khách đặt lịch) và **Email/Password** (tắt Email link). **KHÔNG bật Google Sign-In** — user chốt 6/12/2026: Email/Password thuần + mật khẩu ≥16 ký tự + App Lock Overlay 30 phút (xem §8.2 mục 1).
3. **Khai báo Authorized Domains** (Authentication → Settings → Authorized domains):
   - `pk.matcauvong.com`
   - `<github-user>.github.io`
   - `localhost` (đã có sẵn)
   - `<dell5468-hostname>.<tailnet>.ts.net` (domain Tailscale HTTPS của `dell5468`)
4. **Chống Self-signup trên Spark:** UI không có trang đăng ký; mọi quyền EMR đều bắt buộc Custom Claim `staff == true` ở Firestore Rules — nên dù ai gọi REST API tạo user mới cũng có **0 quyền** đọc/ghi bất kỳ collection nào.

### Bước 2 — Tạo Web App & khóa API Key `[Muse - trình duyệt]`
1. Project Settings → Your apps → Add app → Web (`</>`), đặt tên `pk-mat-web`, **không** tick Firebase Hosting.
2. Lấy 6 tham số config (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
3. Vào Google Cloud Console → APIs & Services → Credentials → mở Browser API key của `pk-matcauvong-emr` → **Application restrictions → Websites (HTTP referrers)**, chỉ cho phép:
   - `https://pk.matcauvong.com/*`
   - `https://<github-user>.github.io/*`
   - `https://<dell5468-hostname>.<tailnet>.ts.net/*`
   - `http://localhost:*/*`
4. Cấu hình **App Check (reCAPTCHA v3)** theo chi tiết ở §8.2, lấy `VITE_RECAPTCHA_SITE_KEY`.

### Bước 3 — Nạp Config, Áp Rules & Indexes `[OpenCode - repo] + [Muse - GitHub/CLI]`
1. `[OpenCode]` Đảm bảo repo có `.env.example` (đủ 7 biến `VITE_FIREBASE_*` + `VITE_RECAPTCHA_SITE_KEY`), `.gitignore` chặn `.env.local` và `*.json` service account, `firebase.json` trỏ `firestore.rules` và `firestore.indexes.json`, `.firebaserc` trỏ `pk-matcauvong-emr`.
2. `[Muse]` Nạp 7 biến trên vào **GitHub Repository Secrets/Variables** (không commit giá trị thật vào repo).
3. `[Muse / OpenCode]` Thứ tự áp Rules & Indexes:
   - Bước 3a: Chạy toàn bộ bộ test Firestore Rules trên Emulator (trong GitHub Actions CI hoặc máy có Java) đạt **100% pass**.
   - Bước 3b: Chạy `firebase use pk-matcauvong-emr` → `firebase deploy --only firestore:rules,firestore:indexes`.
   - Kiểm chứng: Mở Firebase Console → tab **Rules** kiểm tra thời gian publish mới nhất; tab **Indexes** chờ mọi composite index chuyển sang trạng thái **`Enabled`**.

### Bước 4 — Cấu hình Subdomain `pk.matcauvong.com` & Deploy GitHub Pages `[OpenCode] + [Bác sĩ] + [Muse]`
1. `[OpenCode]` Tạo file `public/CNAME` chứa đúng 1 dòng `pk.matcauvong.com`; giữ `vite.config.ts` với `base: './'` và **HashRouter** để build 1 lần chạy mọi nơi không lỗi 404.
2. `[OpenCode]` Thiết lập `.github/workflows/deploy.yml` chạy khi push `main`:
   - `lint` → `typecheck` → **Firestore Rules Emulator tests** → `vite build` (nạp 7 biến môi trường) → deploy `dist/` lên **GitHub Pages** (`actions/deploy-pages`) → đồng thời đóng gói `dist.tar.gz` + `SHA256SUMS` đẩy lên GitHub Release `latest-build` (hoặc workflow artifact).
3. `[Bác sĩ - Cloudflare DNS]` Vào Cloudflare quản trị miền `matcauvong.com`:
   - Tạo bản ghi **`CNAME`**: Name = `pk`, Target = `<github-username>.github.io`, Proxy status = **DNS only (đám mây xám)** để GitHub tự cấp và gia hạn SSL Let's Encrypt sạch, không lỗi redirect.
4. `[Bác sĩ / Muse - GitHub Settings]` Repo → Settings → Pages → Source = **GitHub Actions** → Custom domain = `pk.matcauvong.com` → chờ DNS check xanh → bật **Enforce HTTPS**.
5. `[Muse - dell5468]` Đồng bộ bản build tĩnh về `dell5468`:
   - Cài cron/systemd timer trên `dell5468` (mỗi 15 phút hoặc gọi tay sau release) kéo `dist.tar.gz` từ GitHub Release (chỉ pull ra ngoài, không mở port SSH từ internet), kiểm tra SHA256, giải nén atomic và đổi symlink `/var/www/pk-mat/current`.
   - Serve tĩnh bằng Nginx/Caddy cục bộ sau **Tailscale Serve HTTPS** (`https://<dell5468>.<tailnet>.ts.net`), đặt header `no-cache` cho `index.html` & `sw.js`, `max-age=31536000, immutable` cho `assets/*`.
6. `[Muse]` Kiểm chứng sau deploy:
   - Mở `https://pk.matcauvong.com/#/book` và `https://<dell5468>.<tailnet>.ts.net/#/book`: kiểm tra chứng chỉ HTTPS hợp lệ, 0 lỗi Console, tải được khung giờ mở cửa, đặt/hủy thử 1 lịch test thành công, đăng nhập `/#/login` hoạt động ở cả 2 URL.

### Bước 5 — Tạo tài khoản Staff đầu tiên, Custom Claim & 2FA `[Muse + Bác sĩ]`
1. `[Muse - trình duyệt]` Firebase Console → Authentication → Users → **Add user** (Email/Password; không dùng Google Sign-In) → nhập email bác sĩ + mật khẩu ≥16 ký tự → lấy `UID` vừa tạo. Nếu đã có user Email/Password thì bỏ qua bước tạo.
2. `[Muse - CLI trên dell5468]` Tải tạm 1 Service Account key (`chmod 600`, để ngoài thư mục repo), chạy script `[OpenCode]` chuẩn bị sẵn (`scripts/seed-initial.mjs`):
   - Gắn Custom Claim: `auth.setCustomUserClaims(uid, { staff: true, role: 'owner' })`.
   - Tạo `staff_users/{uid}` (`{ email, displayName, role: 'owner', active: true, createdAt, updatedAt }`).
   - Seed document `clinic_config/schedule` (khung giờ chuẩn T2–T6 & T7–CN, `clinicInfo`).
   - Xóa/thu hồi Service Account key cấp quyền ghi này sau khi hoàn tất cutover (chỉ giữ key chỉ-đọc cho cron backup).
3. **Bảo vệ tài khoản trên gói Spark ($0):** user chốt 6/12/2026 dùng **Email/Password thuần, KHÔNG Google Sign-In**. Bảo vệ bằng mật khẩu ≥16 ký tự + khóa màn hình HĐH + **App Lock Overlay 30 phút** (giữ phiên Auth, mở khóa bằng `reauthenticateWithCredential`, chỉ khi online). Không dựa vào 2FA TOTP/SMS vì cần nâng cấp Identity Platform (Blaze).

---

## 5. Vá hẹp hệ cũ (Quyết định 2 — nửa buổi, trước khi cắt qua)

### Phạm vi & Rủi ro chấp nhận có ý thức
- **CHỈ vá 3 lỗi chức năng rẻ nhất (2–3 giờ)** để PK chạy không vỡ trong lúc build hệ mới.
- **KHÔNG chạm tới 3 lỗi bảo mật P0 còn lại** (`ANYONE_ANONYMOUS` không auth trên 2 endpoint GAS, `Phone_Hash` plaintext & tra cứu vét được, PDF `ANYONE_WITH_LINK` vĩnh viễn + `api.qrserver.com`). Chấp nhận rủi ro có ý thức nếu **cắt qua hệ mới trong ≤ 2 tuần**.
- **Ngưỡng quá 2 tuần → kích hoạt gói vá token dự phòng (~0.5 ngày):** thêm biến `CLINIC_TOKEN` trong GAS `Script Properties`; yêu cầu mọi action EMR nội bộ (trừ `lookupRecords`) kèm token nhập 1 lần vào `sessionStorage` máy phòng khám (không hard-code trong Blogger HTML); đồng thời thêm trigger GAS hằng ngày gỡ quyền `ANYONE_WITH_LINK` cho PDF cũ quá 30 ngày.

### Ai làm & Bước chuẩn bị Rollback (làm trước tiên)
- **Người thực hiện:** GAS và Blogger không nằm trong git, nên **Bác sĩ mở trực tiếp GAS Editor & Blogger Editor thao tác theo hướng dẫn từng dòng của Muse** (Muse kiểm tra diff trước khi bấm Save/Deploy). **OpenCode không chạm hệ cũ.**
- **Chuẩn bị rollback (10 phút):**
  1. Mở Google Sheet `1ULazswLYHpntL7DEvRCxIHTvtyMwKM_yVO7I8po-GLQ` → File → Make a copy + Download `.xlsx`.
  2. Sao lưu code 2 project GAS và HTML của `kham.html`, `tra-cuu.html` ra file cục bộ.

### Thứ tự vá 3 lỗi chi tiết

1. **Lỗi 1 — Link `mcauvong` sai chính tả (10 phút, Audit P0-6):**
   - **Vị trí:** Trang Blogger `kham.html`, trong hàm `saveEncounter(..., redirectToRefraction)`.
   - **Nội dung sửa:** Đổi `"https://mcauvong.blogspot.com/p/khuc-xa.html"` → `"https://matcauvong.blogspot.com/p/khuc-xa.html"`.
   - **Kiểm chứng tay:** Mở `kham.html` với 1 ca test → bấm nút *"Cắt Kính (Refraction)"* → chuyển đúng sang `matcauvong.blogspot.com/p/khuc-xa.html`.
   - **Rollback:** Dán lại HTML backup của `kham.html` trên Blogger.

2. **Lỗi 2 — `isClosed` đọc sai cột ngày nghỉ (30–45 phút, Audit Phụ lục):**
   - **Vị trí:** GAS đặt lịch (`AKfycbxvhHS9ICuSqoV6FzyWvg32fUQXxJ1ZX6XaxS8EifQADJSfrbyuSU1g-TYqoSosKi6_`), hàm `checkSlotAvailability` (đọc sheet `Lịch bs khám`, gid `116919464`).
   - **Nội dung sửa:** Hiện code chỉ kiểm tra `scheduleData[i][2]` (cột C — tên BS) trong khi dòng nghỉ ghi `"Phòng khám nghỉ"` ở **cột B (`scheduleData[i][1]`)**. Sửa điều kiện `isClosed` thành kiểm tra chuỗi (đã `toString().trim().toLowerCase()`) chứa `"nghỉ"` ở **CẢ cột B (`[1]`) HOẶC cột C (`[2]`)**. Deploy bằng **Manage deployments → Edit → New version** (giữ nguyên URL deployment).
   - **Kiểm chứng tay:** Thêm tạm 1 ngày nghỉ thử (VD +5 ngày tới) ghi `"Phòng khám nghỉ"` ở cột B → mở `dat-lich.html` chọn ngày đó → xác nhận hiện trạng thái nghỉ và không đặt được → xóa dòng nghỉ thử.
   - **Rollback:** Manage deployments → Edit → quay lại version cũ trước đó.

3. **Lỗi 3 — Modal trùng SĐT bị gãy trong tra cứu (45–60 phút, Audit P0-5):**
   - **Vị trí:**
     - Backend: GAS EMR (`AKfycbwLuQWtv0kFO4f7rTiZRXQTRKQgO20ZxLA1u85pJdF6mQz3Cme80yN_mjUh_6xRaZ1E`), hàm `lookupRecords`.
     - Frontend: Trang Blogger `tra-cuu.html`, hàm `showPatientModal` và `lookupData`.
   - **Nội dung sửa:**
     - Frontend `tra-cuu.html`: khi người dùng chọn 1 thành viên trong modal trùng SĐT, **giữ nguyên SĐT + năm sinh gốc** và gửi thêm tham số `patientId` trong payload gọi `lookupRecords` (không ghi đè `Patient_ID` vào ô SĐT).
     - Backend `lookupRecords`: nhận thêm tham số tùy chọn `patientId`; khi có `patientId`, lọc đúng dòng BN thỏa **đồng thời** `Phone_Hash == SĐT gốc` VÀ `Patient_ID == patientId` (không cho tra bằng mình `patientId` đơn lẻ để tránh hạ thêm bảo mật) rồi trả về hồ sơ tương ứng. Deploy **New version** trên cùng deployment ID EMR.
   - **Kiểm chứng tay:** Tra cứu 1 SĐT có ≥ 2 người (hoặc tạo 2 dòng test tạm chung SĐT rồi xóa sau khi test) trên `tra-cuu.html` → hiện modal → chọn từng người → mở đúng hồ sơ từng người, không còn báo `"Thông tin không khớp"`.
   - **Rollback:** Quay lại GAS deployment version cũ + dán lại HTML backup của `tra-cuu.html`.

---

## 6. Tiêu chí nghiệm thu từng module (Go/No-Go chi tiết)

### 6.1. Checklist kiểm thử định lượng theo module

| Module | Ca kiểm thử bắt buộc & Tiêu chí đạt |
|---|---|
| **1. Đặt lịch (`book`)** | • Bắn đồng thời **10 yêu cầu** vào cùng 1 slot trống → **đúng 3 thành công, 7 bị từ chối** (`slot_counters.count == 3`).<br>• Đặt vào ngày có `schedule_overrides.isClosed == true` hoặc slot trong `closedSlots` → bị từ chối ở cả UI và Rules.<br>• Đặt quá `+7 ngày` hoặc slot đã qua giờ → bị Rules chặn.<br>• Khách tự hủy lịch **trước giờ hẹn** → `appointments.status == 'cancelled'`, `slot_counters.count` giảm đúng `1`.<br>• Khách tự hủy **sau giờ hẹn** hoặc hủy lịch của UID khác → bị Rules từ chối.<br>• Anonymous thử `list` bảng `appointments` hoặc `get` lịch người khác → 100% bị từ chối. |
| **2. Tiếp nhận & Dashboard (`clinic`)** | • Check-in lịch hẹn có 2 BN trùng SĐT → hiện modal chọn đúng người, ghi đồng bộ `appointments.patientId/encounterId/status='checked_in'` và tạo `encounters` `in_progress`.<br>• Tạo BN `< 72 tháng` bỏ trống giám hộ → bị chặn ở cả Zod UI lẫn Firestore Rules.<br>• Walk-in tạo encounter **khi ngắt mạng** → tạo thành công, không đụng `slot_counters`, tự sync khi có mạng lại. **[LỖI THỜI 6/12/2026: online-only — mất mạng là dừng, không tạo offline.]**<br>• Lịch `booked` quá giờ 30 phút hiện cảnh báo vàng; bấm `No-show` không hoàn counter.<br>• Mở 2 tab cùng lúc: tạo encounter ở tab 1 → hiện trên Dashboard tab 2 trong `< 2 giây`. |
| **3. Khám lâm sàng & Kê đơn (`clinic`)** | • Lưu VA `"10/10"`, `"5/10"`, `"ĐNT 2m"`, `"ST(+)"` → kiểm tra trực tiếp Firestore Console: **100% kiểu `string`**, 0 Date.<br>• Nhập IOP `-1` hoặc `95`, hoặc lưu đơn thuốc thiếu liều/số lượng `0` → bị chặn.<br>• Kê đơn 3 thuốc → sửa 1 dòng + xóa 1 dòng → lưu atomic, kiểm tra doc `prescriptions/{id}` khớp 100%.<br>• **Test offline trọn ca:** tắt Wi-Fi, nhập đủ khám + đơn thuốc + bấm Hoàn tất → badge vàng hiện đúng số chờ đồng bộ → bật mạng lại → tự sync lên Firestore đủ 100% trường. **[LỖI THỜI 6/12/2026: thay bằng “tắt mạng → mọi nút lưu/in khóa + banner đỏ”.]**<br>• Mở cùng 1 encounter trên 2 tab, sửa lệch nhau → hiện cảnh báo `version`, không ghi đè âm thầm. |
| **4. Khúc xạ (`refraction`)** | • Nút "Tải Old Rx từ lần trước" đổ đúng thông số Final Rx gần nhất.<br>• Nhập `cyl = -0.75` bỏ trống `axis` → bị chặn; nhập `sph = -1.10` (không chia hết `0.25`) → bị chặn.<br>• Kiểm tra đủ **8 giá trị `lensType`**: ẩn/hiện đúng `ADD`, `PD`, `contactLensSpec`, `lensTypeNote`.<br>• Lưu Final Rx khi chưa có Objective → hiện cảnh báo mềm và cho phép xác nhận lưu. |
| **5. In A4 (`print`)** | • In thật trên **máy in tại phòng khám** đủ 3 loại (Bệnh án, Đơn kính, Đơn thuốc) + 1 đơn thuốc dài **12 dòng (> 1 trang)**: đúng khổ A4, không cắt lề, 0 lỗi dấu tiếng Việt, không xé đôi dòng thuốc/khối chữ ký, lịch sử tóm tắt hiện đúng ≤ 5 lần.<br>• QR `26×26mm` in ra giấy sắc nét, quét được ngay.<br>• Ngắt mạng rồi bấm In → ẩn mã QR và hiện đúng khung thông báo ngoại tuyến. **[LỖI THỜI 6/12/2026: ngắt mạng → khóa nút In + báo mất kết nối.]** |
| **6. Cổng tra cứu (`lookup`)** | • Quét mã QR in giấy bằng **điện thoại thật iOS (Safari) + Android (Chrome)** qua mạng 4G: tải xong `< 3 giây`, hiển thị đúng hồ sơ + lịch sử ≤ 10 lần, **0 lộ SĐT/CCCD/địa chỉ**.<br>• Bấm "In / Lưu PDF" trên cả iOS & Android ra bản PDF rõ chữ.<br>• Đơn kính chọn gia hạn **90 ngày** hiển thị đúng hạn `+90 ngày`.<br>• Bác sĩ bấm **Thu hồi** → tải lại trên điện thoại bị chặn ngay lập tức.<br>• Token hết hạn / sai 1 ký tự → bị Rules chặn, hiện đúng màn hình thông báo; thử `list` trên `share_tokens` → 100% bị chặn. |
| **7. Migration (`migrate`)** | • Chạy trên dữ liệu thật (8 BN, 10 enc, 8 appt, 7 refr, 2 rx, 61 thuốc): khớp **100%** số lượng (giữ cả bản ghi test, ca `Examining` dở → `in_progress`).<br>• 0 bản ghi mồ côi; 0 trường VA dạng Date; đối chiếu mắt **100%** thông số khớp `.xlsx` backup.<br>• Mở & in A4 cho 1 hồ sơ cũ có 5 trường `null` không crash.<br>• Chạy lại script lần 2 (idempotent) → tổng số doc không tăng thêm 1 bản ghi nào. |
| **8. Quản trị thuốc & lịch nghỉ** | • Tìm kiếm không dấu trong 61 thuốc `< 100ms`; thêm/sửa/vô hiệu hóa 1 thuốc không hỏng đơn lịch sử.<br>• Bật `isClosed = true` cho ngày đã có lịch đặt → hiện danh sách SĐT khách bị ảnh hưởng và chặn đặt mới ngay lập tức trên `/#/book`. |
| **9. Hai môi trường deploy** | • Chạy trọn luồng Đặt lịch → Tiếp nhận → Khám → In A4 → Quét QR trên **CẢ 2 nơi**: `https://pk.matcauvong.com` (GitHub Pages) và `https://<dell5468>.<tailnet>.ts.net` (LAN/Tailscale HTTPS). |

### 6.2. Tiêu chí NO-GO (dính bất kỳ mục nào = KHÔNG được cắt qua)
1. Bất kỳ test nào trong bộ **Firestore Security Rules** thất bại hoặc chưa chạy kiểm chứng độc lập trên GitHub Actions CI.
2. Xảy ra double-booking (> 3 BN/slot) hoặc đặt lọt vào ngày nghỉ.
3. Lộ bất kỳ PII/PHI nào ra public (đọc được collection EMR không login, `list` được `share_tokens`, hoặc token hết hạn/thu hồi vẫn xem được nội dung).
4. In A4 trên máy in thật bị vỡ trang, lỗi font tiếng Việt, hoặc mã QR in giấy không quét được trên iOS/Android.
5. Dữ liệu migration sai lệch dù chỉ 1 bản ghi so với file `.xlsx` backup.
6. Cron backup Firestore đêm về `dell5468` + `restic` chưa chạy thành công và chưa test đọc lại được file JSON backup.

---

## 7. Hòa giải mâu thuẫn trong plan cũ (Chốt 1 đáp án duy nhất)

| # | Mâu thuẫn trong `design-neon-2026-12-06.md` | ĐÁP ÁN CHỐT DUY NHẤT | Đoạn cũ bị thay thế (để Muse cập nhật) |
|---|---|---|---|
| **(a)** | `slotAvailability/{date}` (Phần A §3/§5) vs `slot_counters/{date_HHmm}` (Phần B §3) vs quyết định bỏ `slotAvailability`. | **Bỏ hẳn `slotAvailability`.** Chỉ dùng 3 bảng: `clinic_config/schedule` (lịch chuẩn), `schedule_overrides/{YYYY-MM-DD}` (`isClosed`, `closedSlots`, `customSlots`, `maxPatientsPerSlot`, `reason`), và `slot_counters/{YYYY-MM-DD_HHmm}` (`date`, `slotTime`, `count`, `lastApptId`, `cancelledApptId`, `updatedAt`). Transaction đặt/hủy đọc `schedule_overrides/{date}` + đọc/ghi đúng 1 doc `slot_counters/{date_HHmm}` + `appointments/{id}`. | Phần A §1(2,5), §2(1), §3(3), §5, §8, §9(3). |
| **(b)** | Trạng thái encounter: `waiting / examining / refracting / completed / cancelled` (Phần A) vs `in_progress / completed / cancelled` (Phần B §8). | **Chỉ dùng 3 trạng thái:** `in_progress`, `completed`, `cancelled`. Tiếp nhận (Check-in/Walk-in) tạo ngay ở `in_progress`. | Phần A §1(9), §2(2), §3(6), §7(Dashboard). |
| **(c)** | Phân quyền: `users/{uid}` + 3 vai `admin/doctor/staff` + helpers `isAdmin/isDoctor/isStaff/isActiveUser` (Phần A §3/§4) vs single-operator `staff_users/{uid}` + Custom Claim (Phần B §8). | **Bỏ `users/{uid}` và ma trận 3 vai.** Dùng collection **`staff_users/{uid}`** + Custom Claims **`{ staff: true, role: "owner" }`**. Firestore Rules chỉ giữ 2 helper: `isStaff()` (`request.auth != null && request.auth.token.staff == true`) và `hasRole(roles)` (chừa sẵn Phase 2). Bỏ `isAdmin()`, `isDoctor()`, `isActiveUser()`. | Phần A §3(1, Rules), §4(1). |
| **(d)** | Audit log: collection `auditLogs` append-only (Phần A §3) vs bỏ module Audit Log phức tạp (Phần B §8). | **BỎ hẳn collection `auditLogs`** ở Phase 1. Chỉ giữ 4 trường truy vết nhẹ (`createdAt`, `createdBy`, `updatedAt`, `updatedBy`) trên mỗi document nghiệp vụ. | Phần A §1(3), §2(3), §3(11, Rules). |
| **(e)** | Tên collection cấu hình & quy ước tên: `clinicConfig/schedule` (Phần A) vs `clinic_config/schedule` (Phần B). | **Thống nhất 100% `snake_case` cho collection nhiều từ:** `clinic_config` (doc `schedule`), `schedule_overrides`, `slot_counters`, `staff_users`, `share_tokens` (cùng 6 collection 1 từ: `appointments`, `patients`, `encounters`, `refractions`, `prescriptions`, `medicines`). *(OpenCode rà `firestore.rules` đã scaffold: nếu đang dùng `shareTokens` thì đổi đồng bộ sang `share_tokens` trong 1 commit trước khi làm `lookup`.)* | Phần A §3(2,10), §5, §6. |
| **(f1)** | Cấu trúc `refractions`: 1 doc/encounter `refractions/{encounterId}` (Phần A §3) vs nhiều doc có `recordType` (Phần B §4). | **Chốt 1 doc duy nhất `refractions/{encounterId}`** (1-1 với encounter), chứa `oldRx`, `objective`, `finalRx`. Khi migrate 7 dòng cũ thì gom theo `Encounter_ID`. | Phần B §4 (câu mô tả `recordType`). |
| **(f2)** | Enum `lensType`: 6 giá trị (Phần A §3) vs bổ sung thêm (Phần B §4) vs `SV_Glasses` (Sheet thật). | **Chốt 8 giá trị chuẩn:** `SV_Glasses`, `Bifocal`, `Progressive`, `Myopia_Control`, `SV_Contact`, `Progressive_Contact`, `Ortho_K`, `Other`. | Phần A §3(7); Phần B §4. |
| **(f3)** | Schema & status `appointments`: 4 status + `date/slotTime/patientName/phone` (Phần A §3) vs 5 status + `scheduledDate/scheduledSlot/guestName/guestPhone` (Phần B §1). | **Chốt theo Phần B (5 status):** `booked | checked_in | completed | cancelled | no_show` và bộ trường chuẩn: `scheduledDate`, `scheduledSlot`, `slotStartAt`, `guestName`, `guestPhone`, `guestDob` (nullable), `notes`, `status`, `bookedByUid`, `patientId`, `encounterId`, `cancelledAt`, `cancelledBy`, `createdAt`, `updatedAt`. | Phần A §3(4). |
| **(f4)** | Hosting `pk.matcauvong.com`: GitHub Pages + `dell5468` (Phần A) vs Firebase Hosting (Phần B §6/§7). | **Chốt GitHub Pages** (Cloudflare CNAME → `<user>.github.io`) + bản sao tĩnh trên `dell5468`. **Không dùng Firebase Hosting.** | Phần B §6(4), §7(Hosting). |
| **(f5)** | Routing URL: HashRouter tiếng Anh (Phần A) vs path History tiếng Việt (Phần B §5/§8). | **Chốt HashRouter** với bộ route cố định: `/#/book`, `/#/lookup?t=...`, `/#/login`, `/#/clinic`, `/#/clinic/visit/:encounterId`, `/#/clinic/patients`, `/#/clinic/patients/:patientId`, `/#/clinic/medicines`, `/#/clinic/schedule`, `/#/clinic/tokens`. | Phần B §5, §8. |
| **(f6)** | Khóa xung đột: `version` optimistic locking (Phần A §3/§7) vs bỏ pessimistic locking (Phần B §8). | **Bỏ pessimistic locking; GIỮ `version` (int)** kiểm tra mềm phía client qua `onSnapshot` (không chặn lưu offline). | Phần A §7(Xung đột) — làm rõ không dùng transaction cho `version`. |
| **(f7)** | QR khi in offline: ẩn QR (Phần A §7) vs tạo token chờ sync hoặc ẩn QR (Phần B §9). | **Chốt 1 cách duy nhất: Ẩn QR khi offline** + in khung thông báo ngoại tuyến. **[LỖI THỜI 6/12/2026: online-only — mất mạng là dừng khám, không in.]** | Phần B §9(In PDF offline). |
| **(f8)** | Bản ghi test khi migrate: lọc bỏ test (Phần B §2) vs giữ cả (Quyết định 8 ý #8). | **Giữ 100% toàn bộ 8 BN / 10 encounter**, không loại bản ghi nào; ca `Examining` dở map sang `in_progress`. | Phần B §2 (dòng "lọc bỏ bản ghi test"). |

---

## 8. Khoảng trống khác phát hiện thêm + Cần quyết

### 8.1. Các khoảng trống vận hành & kỹ thuật cần bổ sung vào kế hoạch
1. **Backup Firestore hàng đêm lên `dell5468` + `restic` & Kiểm chứng khôi phục:**
   - Tạo 1 Service Account riêng **chỉ có quyền đọc (`Cloud Datastore Viewer`)** lưu tại `/etc/pk-mat/backup-sa.json` (`chmod 600`) trên `dell5468`.
   - Cron/systemd timer chạy 02:00 mỗi đêm gọi `scripts/backup-firestore.mjs`: dump toàn bộ 11 collections ra file JSON + `manifest.json` (tổng số doc từng collection + SHA256) → đẩy vào repo `restic` hiện có (giữ 7 ngày / 4 tuần / 12 tháng).
   - Kèm script bảo trì chạy Chủ nhật hàng tuần (`scripts/cleanup-expired-tokens.mjs`) xóa các doc `share_tokens` đã hết hạn hoặc thu hồi quá **90 ngày** để giữ dung lượng Spark luôn thấp.
   - **Kiểm chứng khôi phục (1 lần/tháng):** giải nén snapshot `restic` mới nhất ra thư mục tạm, đối chiếu số lượng bản ghi với `manifest.json` và chạy thử nạp vào Firestore Emulator.
2. **Cấu hình App Check (reCAPTCHA v3) từng bước (tối ưu quota Spark 10.000/tháng):**
   - Tạo khóa reCAPTCHA v3 miễn phí tại Google reCAPTCHA Admin cho các domain: `pk.matcauvong.com`, `<github-user>.github.io`, `<dell5468>.<tailnet>.ts.net`, `localhost`.
   - Đăng ký Secret Key trong Firebase Console → App Check → `pk-mat-web`, **đặt Token TTL = 24 giờ** (thay vì mặc định 1 giờ) để giảm 10–20× số lần gọi reCAPTCHA assessment.
   - Trong `firebaseClient.ts` khởi tạo `initializeAppCheck` kèm hỗ trợ debug token khi chạy local.
   - Trong tuần UAT để chế độ **Monitor (Unenforced)** kiểm tra tỷ lệ hợp lệ > 98%, trước giờ cắt qua mới bật **Enforce** cho Firestore.
3. **Tìm kiếm bệnh nhân tiếng Việt hiệu quả trên Firestore:**
   - Firestore không hỗ trợ tìm chuỗi con (`LIKE %an%`), trong khi tên tiếng Việt thường tìm bằng tên riêng (từ cuối như `"An"` trong `"Nguyễn Văn An"`).
   - **Giải pháp:** trên `patients` lưu thêm mảng **`searchTokens: string[]`** gồm từng từ đơn đã bỏ dấu viết thường + 4 số cuối SĐT (VD `['nguyen', 'van', 'an', '5678']`). Khi gõ số 10 chữ số → query `phone == ...`; khi gõ tên/4 số cuối → query `array-contains` trên `searchTokens` (kết hợp lọc tức thì trên bộ đệm local khi danh sách BN < 2.000).
4. **Prefetch Offline đầu buổi & Xóa sạch IndexedDB khi Đăng xuất:** **[LỖI THỜI 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám — bỏ `prefetchClinicCache`, `pendingWrites`, `clearIndexedDbPersistence` khỏi phạm vi.]**
   - Ngay khi bác sĩ đăng nhập online đầu buổi, chạy ngầm `prefetchClinicCache()` nạp vào IndexedDB: `clinic_config/schedule`, 61 `medicines` (`active == true`), `appointments` hôm nay + ngày mai, `encounters` hôm nay, và `patients` của các lịch hẹn hôm nay (hoặc toàn bộ `patients` nếu tổng < 500 BN).
   - **Đăng xuất an toàn:** trước khi logout, kiểm tra trạng thái `hasPendingWrites`. Nếu còn dữ liệu chưa đồng bộ → **chặn đăng xuất**, hiện cảnh báo đỏ yêu cầu kết nối mạng để đồng bộ xong trước. Khi 0 pending writes mới chạy `signOut()` → `terminate(db)` → `clearIndexedDbPersistence(db)` để xóa sạch PII khỏi máy.
5. **Xử lý Đổi lịch & Kiểm chứng Rules Emulator khi `dell5468` thiếu Java:**
   - **Đổi lịch:** chỉ bác sĩ thực hiện khi online trong 1 Firestore Transaction (giảm `slot_counters` cũ, tăng `slot_counters` mới, cập nhật `appointments`); khách công khai muốn đổi thì tự hủy lịch cũ (trước giờ hẹn) rồi đặt slot mới.
   - **Kiểm chứng độc lập 25 test Rules:** Vì `dell5468` hiện chưa cài Java (không chạy được Emulator tại chỗ), chốt **GitHub Actions CI** (có sẵn JDK) là cổng kiểm chứng độc lập bắt buộc trước mọi merge/deploy; nếu muốn Muse chạy kiểm chứng ngay tại `dell5468` thì cài thêm gói nhẹ `openjdk-21-jre-headless`.

### 8.2. Cần bác sĩ chốt (4 mục cuối — chỉ những gì chưa từng chốt)
1. **Cách đăng nhập bác sĩ:** **USER CHỐT 6/12/2026: Email/Password thuần, KHÔNG bật Google Sign-In.** Mật khẩu staff ≥ 16 ký tự; khóa màn hình HĐH + **App Lock Overlay 30 phút** (giữ phiên Auth; mở khóa bằng `reauthenticateWithCredential` và chỉ khi online — Spark không có MFA). Tài khoản staff đầu tiên + Custom Claim `{staff: true, role: "owner"}` tạo theo runbook §4 Bước 5 bằng Add user Email/Password.
2. **Nội dung `clinicInfo` in trên đầu giấy A4:** Cung cấp văn bản chính thức 5 dòng: Tên phòng khám, Địa chỉ, SĐT hotline, Giờ làm việc, Chức danh & Họ tên bác sĩ ký đơn.
   - **USER CHỐT 6/12/2026: tên "Phòng khám Mắt Cầu Vồng", địa chỉ "Cụm Bông, Trang Liệt 3, Tổ dân phố Trang Hạ, Đồng Nguyên, Bắc Ninh", SĐT 0973792103, giờ làm việc T2–T6 18–21h / T7–CN 8–11h & 14–17h, chữ ký "BS CK1. Ngô Hữu Thế".** Dùng cho module in (pk-print-001); seed vào `clinic_config/schedule.clinicInfo`, không hard-code vào component in.
3. **Trường Ngày sinh khi khách đặt lịch công khai (`guestDob`):** Để **tùy chọn** (đặt nhanh, khớp form hệ cũ) hay **bắt buộc** (phân biệt sẵn thành viên trùng SĐT trước khi tới)?
   - **USER CHỐT 6/12/2026: tùy chọn / nullable** — khớp task book-001 hiện tại, không đổi gì.
4. **Ca `Examining` dở sáng 6/12 khi migrate:** Giữ trạng thái **`in_progress`** để bác sĩ mở hoàn tất trên hệ mới hay chốt thẳng sang **`completed`**?
   - **USER CHỐT 6/12/2026: giữ `in_progress`** — áp dụng vào task pk-migrate-001, không chốt thẳng sang `completed`.
AGY_EXIT:0

---

## 9. Cập nhật đồng bộ code vượt plan (Audit 27/12/2026)

Các hạng mục dưới đây **đã được triển khai thực tế vượt hoặc tinh chỉnh so với bản plan ngày 6/12/2026**:

- **Route thực tế (HashRouter):** `/#/`, `/#/book`, `/#/lookup?t=`, `/#/clinic` (đồng thời xử lý login inline qua `AuthGuard`), `/#/clinic/new`, `/#/clinic/:encounterId` (thay `/#/clinic/visit/:encounterId`), `/#/clinic/medicines`. Chưa triển khai các trang riêng `/#/login`, `/#/clinic/patients`, `/#/clinic/schedule`, `/#/clinic/tokens`.
- **Tra cứu chẩn đoán ICD-10 (TT 06/2026/TT-BYT):** bổ sung dataset `src/data/icd10*.json` (lazy-load 15.844 mã, 51 alias mắt), combobox tìm kiếm nhanh, cảnh báo mềm (`diagnosisWarnings`), metadata `source: 'icd10' | 'free-text'` và `icdVersion` (đã loại khỏi payload Portal).
- **Hệ thống phím tắt toàn app (`src/core/shortcuts/*`):** hơn 16 phím tắt trong màn Khám (`Ctrl+S`, `Ctrl+Enter`, `Ctrl+P`, `Alt+1..4`, `Alt+U`, `Ctrl+/`, `?`, `Esc`, khóa phím tắt khi mở modal/khóa màn hình).
- **Tầng khúc xạ thứ 4 (`Subjective`):** bổ sung `subjective` (`od`, `os`, `vaOd`, `vaOs`, `trialNote`) ngoài 3 tầng `oldRx`/`objective`/`finalRx`; mở rộng `OldRefraction` với `vaOd`/`vaOs`/`note`/`prism`/`pdNear`.
- **Canonize-on-write cho dữ liệu khúc xạ migrate:** đọc tương thích ngược nhiều doc `rx_*` theo `encounterId` qua `src/core/refraction/merge.ts`, chỉ hợp nhất thành doc chuẩn `refractions/{encounterId}` ở lần lưu đầu (giữ nguyên doc migrate gốc).
- **Danh mục thuốc mở rộng & hàng đợi rà soát:** thêm `defaultEye`, `defaultDurationDays`, `defaultQuantity`, `needsReview`, `legacyRawUsage`, `legacyMedicineId`, `searchKeywords`, hộp thoại `MedicineCatalogDialog`, và hàng đợi rà soát 61 thuốc (theo quyết định 7A).
- **Phân quyền vai bác sĩ sớm (Phase 2 preview):** `hasRole(['owner', 'doctor'])` và `requireDoctor()` đã áp dụng cho ghi `prescriptions` và `medicines`.
- **Cổng tra cứu (`share_tokens`):** nâng `history` lên tối đa **20 lần** (thay vì 10), bổ sung ô dán link/mã thủ công khi mở `/#/lookup` không có `?t=`, và ghi thêm trường truy vết `extendedAt`/`extendedBy`/`revokedAt`/`revokedBy`/`ttlDays`/`updatedBy`.
- **Cổng kiểm tra chất lượng dữ liệu migrate:** thêm `dataQualityFlags`, `legacyRawVa` (bị chặn khỏi `share_tokens.payload` ở Rules) và bộ script render PDF thử headless `scripts/print-test/`.
- **Kiểm tra định dạng `isValidClinicSlot`:** Rules đã đối chiếu đầy đủ `slotStartAt` theo UTC+7 (`+7h`), thứ trong tuần, `allowedSlotsByWeekday` và `customSlotTimes`; `booking.ts` đã đồng bộ gộp `customSlotTimes` khi trả slot trống trên `/#/book` (vá ở đợt audit 27/12/2026).
