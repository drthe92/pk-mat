# Đối chiếu note trợ lý app cũ với plan PK Mắt — Neon (lượt 4, vòng review 2)

> Nguồn: Neon (agy, gemini-4-neon-high, --mode plan, text thuần), chạy trên dell5468 ngày 6/12/2026, exit 0. Log gốc: `pk-mat-design-neon-reconcile.log`. File này là nội dung trả lời của Neon, chỉ thêm tiêu đề này — không sửa nội dung.
> Tài khoản agy: medtodate@gmail.com (duy nhất). Không viết code, không sửa repo.

Dưới đây là bản đối chiếu thiết kế (lượt 4 — vòng review 2) giữa ghi chú hiệu chỉnh của trợ lý hệ cũ ([old-assistant-note-2026-12-06.md](file:///home/thebom/pk-mat/old-assistant-note-2026-12-06.md)), plan Neon hiện tại ([design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md), [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md)), dữ liệu kiểm toán ([audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md)) và code đã scaffold trong workspace `/home/thebom/openchamber/workspace/pk-mat`.

---

## 0. Bảng đối chiếu tổng

| Mục | Nội dung tóm tắt | Plan Neon hiện tại nói gì | Đối chiếu với dữ liệu thật / code đã scaffold | Kết luận | Ghi chú |
|---|---|---|---|---|---|
| **A1a** | Thêm BCVA (`va.bcOd`, `va.bcOs`) vào Khối B, đồng bộ từ `finalRx.vaOd/vaOs` nhưng cho nhập tay độc lập | `plan-neon-gap` §1.3 Khối B(4) chỉ có 6 trường `uc/cc/ph` cho OD/OS; chưa có BCVA | [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L182-L189), [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L64-L69), [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L106-L108) chỉ có 6 trường VA | **CHẤP NHẬN** | Bổ sung `bcOd/bcOs` + `bcVaSource` theo dõi nguồn đồng bộ (xem §1 & §3c). |
| **A1b** | Nới validation VA: chặn chuỗi dạng Date, ≤ 30 ký tự, gợi ý nhanh thay vì regex hard-block | `plan-neon-gap` §1.3 Khối B(4) hard-block bằng 6 regex whitelist, ≤ 20 ký tự | [clinical.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/clinical.ts#L19-L68) & [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L60-L62) **đang hard-block**: chặn `12/10`, `15/10`, `LogMAR`, `ĐNT 0,5m`, `AS (+)`, `CF/HM/LP/NLP` và giới hạn 20 ký tự | **CHẤP NHẬN** | Sửa ở `clinical.ts`, `refraction.ts`, `firestore.rules`, `ClinicPage.tsx` và unit/rules tests. |
| **A2** | Tách `treatmentPlan` (có in & lên Portal) và `internalDoctorNote` (không in, không vào `share_tokens.payload`) | `plan-neon-gap` §1.3 Khối B(8), §2.2(8), §3.2 chỉ có 1 trường `doctorNote` dùng chung cho cả nội bộ lẫn Portal | [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L240) & [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1490) đẩy thẳng `doctorNote` vào `share_tokens.payload` | **CHẤP NHẬN** | Bổ sung Rules chặn `internalDoctorNote` trong `share_tokens.payload`; hỏi BS mapping dữ liệu cũ (§7). |
| **A3a** | Thêm trường tùy chọn `prism` (độ Δ + đáy BI/BO/BU/BD cho OD/OS) trên `finalRx`, ẩn gọn khi không dùng | `plan-neon-gap` §1.3 Khối C chưa có `prism` | [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L284-L293) & [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/refraction.ts) chưa có `prism` | **CHẤP NHẬN** | Độc lập với SPH/CYL; chỉ hiện nút toggle ở nhóm kính gọng. |
| **A3b** | Thêm `pdNear` tùy chọn trên `oldRx` | `plan-neon-gap` §1.3 Khối C(1) chỉ có 1 trường `pd` trên `oldRx` | [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L261-L267) chỉ có `pd`; [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/refraction.ts#L44-L45) dùng chung `40..80` | **CHẤP NHẬN** | Giữ `pd` (PD xa), thêm `pdNear` (`38..78` mm); cập nhật nút tải Old Rx. |
| **A3c** | Migrate cột `ADD` cũ (1 giá trị) → map sang cả `addOd` và `addOs` | `plan-neon-gap` §7(f1) mới nói gom 7 dòng `Refractions` theo `Encounter_ID`, chưa ghi quy tắc map `ADD` | [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L132): có 7 dòng `Refractions` (3 `Final_Rx`, 2 `Old_Rx`, 2 `Objective`, toàn bộ `SV_Glasses`); audit chưa trích giá trị ô `ADD` | **CHẤP NHẬN** | Map số đơn sang cả 2 mắt; giá trị chuỗi lạ/lệch 2 mắt đẩy ra `migration_exceptions.csv`, không đoán mù. |
| **A4a** | Nút "Đồng bộ OD → OS" cho khám thực thể 9 bộ phận | `plan-neon-gap` §1.3 Khối B(6) mới có nút "Bình thường" từng dòng & "Tất cả bình thường" | [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L66-L76) chưa có nút đồng bộ; **phát hiện lệch 9 bộ phận** (`clinic-001` tách `iris`/`pupil`, thiếu `motilityOrbit` và thiếu `otherFindings`) | **CHẤP NHẬN** | Có hộp thoại bảo vệ chống ghi đè OS đã nhập; hỏi BS chốt chuẩn 9 mục (§7). |
| **A4b** | Migrate `Physical_Examination` cũ → `exam.otherFindings` | `plan-neon-gap` §1.3 Khối B(6) đã có `exam.otherFindings` (≤ 500 ký tự); `design-neon` §8 chưa ghi mapping này | [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L131): 10 encounter khớp 21 cột (chưa trích nội dung/độ dài ô). [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L209-L212) **chưa có `otherFindings`** | **CHẤP NHẬN** | Thêm `otherFindings` vào `EncounterExam`, nới giới hạn lên ≤ 2000 ký tự để không cắt dữ liệu cũ. |
| **A4c** | Layout in A4: khi tất cả mục khám thực thể đều "Bình thường", cho gộp gọn tránh tràn trang | `plan-neon-gap` §2.2(6) in bảng 3 cột cho mọi mục có dữ liệu (9 dòng "Bình thường" chiếm ~1/3 trang) | Chưa implement `MedicalRecordPrint` | **CHẤP NHẬN** | Gộp thành 1 đoạn 2 dòng nhưng **vẫn liệt kê đủ tên các bộ phận đã khám bình thường** để đảm bảo đối chiếu pháp lý. |
| **A5a** | Thêm `weightKg` tùy chọn & in trên Đơn thuốc trẻ < 72 tháng (Thông tư 52/2017/TT-BYT) | `plan-neon-gap` §1.3 & §2.2 có tuổi tháng, địa chỉ, giám hộ nhưng thiếu `weightKg` và CCCD giám hộ | [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L337) chưa có `weightKg`, thiếu `address` trên form tiếp nhận, và `PrescriptionItem.eye` thiếu `'PO' \| 'OTHER'` | **CHẤP NHẬN** | Lưu `weightKg` ở `encounters`; bổ sung đủ mục TT 52/2017 (`guardian.nationalId`, `address`, đường dùng `PO/OTHER`). Hỏi BS mức chặn với thuốc nhỏ mắt (§7). |
| **A5b** | Cho phép kê cùng 1 `medicineId` thành 2 dòng riêng trong `items[]` (khác mắt / khác liều) | `plan-neon-gap` §1.3 Khối B(10) lưu mảng `items[]`, chưa định nghĩa khóa dòng riêng | [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L86-L90) dùng `row.key` tạm ở UI; [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L333-L344) chưa có `lineId` | **CHẤP NHẬN** | Thêm `lineId: string` trên mỗi item + `medicineId: string \| null` + test Rules/unit xác nhận 2 dòng trùng `medicineId`. |
| **A5c** | Script migrate 61 thuốc phải có bước tách/map `Default_Usage` → `defaultDosage`/`defaultFrequency`/`defaultInstruction` | `plan-neon-gap` §1.5 đã có 3 trường default; `design-neon` §8 chưa ghi quy trình tách `Default_Usage` | [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L135): 61 thuốc (chưa trích mẫu `Default_Usage`). **Bug code thật:** [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L361-L370) & [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1204-L1214) **thiếu `defaultFrequency`** | **CHẤP NHẬN** | Sửa ngay `Medicine.defaultFrequency` trong code + chạy migrate 2 pha (dry-run tách luật → CSV duyệt tay 100% 61 thuốc). |
| **B6a** | Đổi Staff sang `browserLocalPersistence` để không mất phiên khi đóng tab lúc offline có `pendingWrites` | `design-neon` Phần A §4(1) chọn `browserSessionPersistence` — mâu thuẫn ngầm với Phần B §9 (offline-tolerant) | [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L73) & L168 đang ép `browserSessionPersistence` | **CHẤP NHẬN** | Phù hợp single-operator trên thiết bị cá nhân có mật khẩu HĐH + App Lock Overlay. |
| **B6b** | Auto-lock 30 phút dạng App Lock Overlay, không `signOut()` khi còn `pendingWrites`; chỉ `signOut()` + `clearIndexedDbPersistence()` khi Đăng xuất chủ động và sync 100% | `plan-neon-gap` §8.1(4) đã chốt chặn logout khi còn pendingWrites + xóa IndexedDB, nhưng chưa đổi idle auto-lock sang Overlay | [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L116) đang gọi `signOut()` khi idle 30p; `handleSignOut()` (L178) chưa check `pendingWrites` và chưa `clearIndexedDbPersistence` | **CHẤP NHẬN** | Chi tiết ở §4; hỏi BS chốt mở khóa Overlay khi đang offline (§7). |
| **B7a** | Cho phép public `list` trên `slot_counters` với `request.query.limit <= 20` | `firestore.rules` khóa `allow list: if isStaff()`; chỉ mở `get` | [booking.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/booking.ts#L266-L288) chỉ tải **1 ngày đang chọn = 6–12 `getDoc()`** (KHÔNG phải 42–84); ước tính chỉ ~3,6% quota Spark | **TỪ CHỐI** | Giữ nguyên `getDoc()` từng slot ở Phase 1 để không mở bề mặt query/quét lịch sử và không phải sửa lại `book-001` đã CI xanh (xem §2 & §3a). |
| **B7b** | Siết Rules kiểm tra `slotTime` thuộc danh sách khung giờ mở cửa hợp lệ | `plan-neon-gap` §6.1 chỉ nhắc chặn ngày nghỉ/+7 ngày, chưa yêu cầu check giờ mở cửa trong Rules | [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L39-L41) chỉ kiểm tra regex `HH:mm` — **lọt thật** các giờ như `02:13` hoặc `08:00` ngày Thứ Hai | **CHẤP NHẬN** | Đọc `allowedSlotsByWeekday` từ `clinic_config/schedule` (có fallback) + đối chiếu `slotStartAt` UTC+7 (xem §5). |
| **B7c** | Dùng `browserLocalPersistence` cho `/#/book` (hoặc cấp cancel link/token) | Chưa ghi tường minh persistence cho `/#/book`; khách hủy bằng Anonymous UID (`bookedByUid`) | [firebaseClient/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/firebaseClient/index.ts#L86) mặc định local persistence nhưng trước đó bị `AuthGuard` đè xuống session nếu mở `/#/clinic` cùng trình duyệt; [booking.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/booking.ts#L565-L606) dùng `localStorage` | **CHẤP NHẬN** (`browserLocalPersistence`) / **TỪ CHỐI** (cancel token ở Phase 1) | Chốt 1 phương án duy nhất: `browserLocalPersistence` + che mờ SĐT + hotline hủy dự phòng (xem §2, §3b, §5). |
| **B8a** | Commit đồng bộ tên collection `snake_case` trước khi code `lookup` | `plan-neon-gap` §7(e) & Quyết định 6/12 13:21 | Đã áp dụng toàn bộ trong [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules), [firestore.indexes.json](file:///home/thebom/openchamber/workspace/pk-mat/firestore.indexes.json), [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts) | **ĐÃ ÁP DỤNG (TỪ CHỐI LÀM LẠI)** | Đã hoàn tất ở commit `4f0a782` (`rename-001`, CI xanh). |
| **B8b** | Xóa sạch tham chiếu "Google Sign-In" còn sót ở §4 Bước 5 và toàn plan | User chốt Email/Password thuần; vẫn còn sót ở `plan-neon-gap` §4 Bước 1, Bước 5, §8.2 và `design-neon` Phần A §2, §4, Phần B §8 | [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L288) đã tuân thủ Email/Password thuần | **CHẤP NHẬN** | Dọn sạch 7 vị trí liệt kê chi tiết ở §6. |
| **B8c** | Component in A4 hỗ trợ `mode: 'clinic' \| 'portal'` ẩn sạch PII khi in từ Portal | `plan-neon-gap` §3.1 nhắc nút "In / Lưu PDF" ở Portal nhưng chưa quy định tách `mode` trên component in | [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts#L183-L188) hiện luôn in dòng `SĐT`, chưa có prop `mode` | **CHẤP NHẬN** | Bắt buộc có `mode: 'clinic' \| 'portal'` ở cả 3 mẫu in + unit test chứng minh không lộ PII (§6). |
| **B8d** | Nút "Tạo / Copy link QR" riêng (độc lập nút In) + gia hạn 90 ngày cập nhật `expiresAt` trên cùng token hiện có | `plan-neon-gap` §3.2 & §3.3 đã nêu ý nhưng chưa tách rõ luồng cấp bù offline và điều kiện chống hồi sinh token cũ | [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1496-L1573) gắn cứng tạo QR trong `handlePrintRx()`; [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/refraction.ts#L348-L356) **có bug** reuse cả token đã hết hạn và chỉ sinh 192-bit (24 byte) | **CHẤP NHẬN** | Sửa bug chỉ gia hạn token **đang còn hạn**, nâng lên 256-bit (32 byte), tách nút độc lập (§3e & §6). |

---

## 1. Từng mục CHẤP NHẬN — plan sửa đổi chi tiết

*(Ghi chú: B6, B7b–c, B8b–d được trình bày chi tiết đầy đủ ở Mục 4, 5, 6 dưới đây để tránh lặp lại.)*

### A1. Thị lực (VA) — gộp vào `plan-neon-gap` §1.3 Khối B(4) & Khối C

1. **Bổ sung BCVA vào Khối B (`encounters/{encounterId}`):**
   - Mở rộng `VisualAcuity` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L182-L189)) từ 6 trường lên 8 trường: `ucOd, ucOs, ccOd, ccOs, phOd, phOs, bcOd, bcOs` (đều là `string`, mặc định `""`).
   - Thêm trường metadata tùy chọn ngay trong `va` (hoặc trên `encounter`): `bcVaSource?: { od: 'finalRx' | 'manual'; os: 'finalRx' | 'manual' }` (mặc định `{ od: 'finalRx', os: 'finalRx' }`).
   - **Cơ chế đồng bộ & nhập tay:**
     - Khi lưu `refractions/{encounterId}` có `finalRx.vaOd` (hoặc `vaOs`) khác rỗng: nếu `va.bcOd` đang rỗng HOẶC `bcVaSource.od === 'finalRx'` → tự ghi `va.bcOd = finalRx.vaOd` và giữ `bcVaSource.od = 'finalRx'`.
     - Nếu bác sĩ sửa tay ô `va.bcOd` ở Khối B → đặt `bcVaSource.od = 'manual'`. Nếu xóa trống ô → đặt lại `'finalRx'`.
     - Khi `bcVaSource.od === 'manual'` mà `finalRx.vaOd` mới khác `va.bcOd` → **không ghi đè âm thầm**; hiển thị badge mềm dưới ô BCVA: *"Khác đơn kính cuối (`<finalRx.vaOd>`) — [Đồng bộ]"* để bác sĩ chủ động bấm nếu muốn (xem thêm quy tắc ưu tiên ở §3c).
2. **Nới lỏng validation VA (xóa regex hard-block):**
   - **Tình trạng code `clinic-001` hiện tại:** [clinical.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/clinical.ts#L19-L68) đang dùng 6 regex whitelist cứng + `VA_MAX_LENGTH = 20`, và [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L60-L62) giới hạn `value.size() <= 20` — đang **chặn cứng** `12/10`, `15/10`, `LogMAR 0.0`, `ĐNT 0,5m`, `AS (+)`, `CF`, `HM`, `LP`, `NLP`.
   - **Vị trí sửa:**
     - [clinical.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/clinical.ts): đổi `VA_MAX_LENGTH = 30`. Thay logic whitelist trong `isValidVaValue(value)` bằng **denylist chống Date + kiểm soát sạch chuỗi**:
       - Phải là `string`, sau `trim()` có độ dài `<= 30` (chuỗi rỗng `""` hợp lệ).
       - Chặn ký tự điều khiển/xuống dòng (`[\r\n\t]`).
       - Chặn chuỗi dạng ngày ISO: `/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[T\s].*)?$/`.
       - Chặn chuỗi dạng ngày 3 phần (VN/US, năm 2 hoặc 4 chữ số): `/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/`.
       - Chặn tên tháng tiếng Anh rò rỉ từ JS/Sheets Date: `/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i`.
     - [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/refraction.ts): gọi `isValidVaValue` để kiểm tra `finalRx.vaOd`, `finalRx.vaOs` (hiện đang bỏ sót).
     - [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L59-L69): sửa `isVaValue(value)` thành `value is string && value.size() <= 30 && !value.matches('^[0-9]{4}[-/.][0-9]{1,2}[-/.][0-9]{1,2}.*$') && !value.matches('^[0-9]{1,2}[-/.][0-9]{1,2}[-/.][0-9]{2,4}$')`; mở rộng `validVa(va)` kiểm tra thêm `isVaValue(va.bcOd) && isVaValue(va.bcOs)`.
     - [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx): đổi `maxLength={30}` cho mọi ô VA (Khối B + Khối C), thêm hàng BCVA, gắn `<datalist>` / nút gợi ý nhanh (`10/10`, `12/10`, `8/10`, `5/10`, `1/10`, `ĐNT 0,5m`, `ĐNT 2m`, `BBT`, `AS (+)`, `AS (-)`, `CF`, `HM`, `LP`, `NLP`, `KHT`).
     - **Test:** cập nhật [clinical.test.ts](file:///home/thebom/openchamber/workspace/pk-mat/test/unit/clinical.test.ts#L46-L74) (pass `12/10`, `15/10`, `LogMAR 0.1`, `ĐNT 0,5m`, `AS (+)`, `CF 1m`, `HM`, `LP`, `NLP`, chuỗi 30 ký tự; fail số `10`, `2026-12-06`, `06/12/2026`, `10/10/10`, `Oct 10 2026`, chuỗi 31 ký tự; sửa ca `ucOs: 'abc'` ở L183 sang `'2026-12-06'`) và bổ sung test Rules tương ứng trong [firestore.rules.test.ts](file:///home/thebom/openchamber/workspace/pk-mat/test/rules/firestore.rules.test.ts).

### A2. Tách `treatmentPlan` và `internalDoctorNote` — gộp vào `plan-neon-gap` §1.3 Khối B(8), §2.2, §3.2

- **Định nghĩa trường (lưu trực tiếp trên `encounters/{encounterId}` — không tách collection riêng vì toàn bộ `encounters` đã khóa `isStaff()`, giữ 1 doc giúp ghi atomic và offline đơn giản):**
  - `treatmentPlan: string` — tùy chọn, mặc định `""`, tối đa `2000` ký tự. Nội dung: hướng xử trí, tư vấn không dùng thuốc, theo dõi dấu hiệu cảnh báo. **CÓ in** trên Bệnh án A4 và **CÓ đưa** vào `share_tokens.payload.encounter.treatmentPlan`.
  - `internalDoctorNote: string` — tùy chọn, mặc định `""`, tối đa `2000` ký tự. Nội dung: ghi chú riêng của bác sĩ (nhận định nghi ngờ, lưu ý tuân thủ, ghi nhớ nội bộ). **KHÔNG in** trên cả 3 loại giấy A4 và **KHÔNG đưa** vào `share_tokens.payload`.
  - Bỏ trường `doctorNote` mơ hồ hiện có trong [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L240) và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L909) (production DB chưa tạo nên đổi sạch ngay không nợ kỹ thuật). Trên UI Khối B, đặt `internalDoctorNote` trong khối viền nét đứt màu hổ phách kèm nhãn *"Ghi chú nội bộ — không in, không hiện trên Cổng tra cứu"*.
- **Vị trí hiển thị:**
  - `MedicalRecordPrint` (mục 8 — *Tóm tắt xử trí*): in ngay mục **Hướng xử trí & Tư vấn** (`treatmentPlan`, ẩn nếu rỗng), ngay sau tóm tắt Đơn kính/Đơn thuốc và trước **Hẹn tái khám**.
  - Patient Portal (`/#/lookup`, Khối 1): hiển thị trong thẻ **"Chẩn đoán, Hướng xử trí & Hẹn tái khám"** (đọc `payload.encounter.treatmentPlan`).
- **Firestore Rules & Test chứng minh:**
  - Trong [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L350-L367) (`match /share_tokens/{tokenId}`, cả `create` và `update`): bổ sung hàm `validSharePayload(payload)` chặn tường minh:
    - `!('internalDoctorNote' in payload) && !('internalDoctorNote' in payload.encounter)`
    - `!('phone' in payload.patient) && !('address' in payload.patient) && !('nationalId' in payload.patient) && !('guardian' in payload.patient)`
  - Test Rules ([firestore.rules.test.ts](file:///home/thebom/openchamber/workspace/pk-mat/test/rules/firestore.rules.test.ts)): tạo/sửa `share_tokens` có `payload.encounter.internalDoctorNote` (hoặc `payload.patient.phone`) → `assertFails`.
  - Unit test: kiểm tra `buildSharePayload()` với encounter chứa cả `treatmentPlan` và `internalDoctorNote` → payload chỉ chứa `treatmentPlan`, không chứa key/giá trị `internalDoctorNote`.

### A3. Khúc xạ (Khối C) — gộp vào `plan-neon-gap` §1.3 Khối C & `design-neon` §8

1. **Lăng kính (`prism`) tùy chọn trên `finalRx`:**
   - Schema trong `FinalRefraction` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L284-L293)): thêm `prism?: { od: PrismSpec | null; os: PrismSpec | null } | null`, trong đó `PrismSpec = { power: number; base: 'BI' | 'BO' | 'BU' | 'BD' }`. Mặc định `null`.
   - **Validation (`refraction.ts` + `firestore.rules`):**
     - `power`: `number`, dải **`[0.25, 20.00]` Δ**, bội số **`0.25`** (UI hiện cảnh báo mềm nếu `> 10 Δ`).
     - `base`: enum chặt `'BI' | 'BO' | 'BU' | 'BD'`.
     - Bắt buộc nhập đủ cặp (`power` và `base`) cho mắt có dùng lăng kính; bỏ trống cả hai → `null`.
     - **Không cộng dồn với SPH/CYL:** Độ lăng kính (Δ) hoàn toàn độc lập với cầu/trụ (D), không cộng trừ vào `sph`/`cyl` và không liên quan `cylRequiresAxis`.
   - **UI & In ấn:** Ẩn mặc định trong 1 khối thu gọn (*"+ Thêm lăng kính (Prism)"*) — chỉ bật cho nhóm kính gọng (`SV_Glasses`, `Bifocal`, `Progressive`, `Myopia_Control`, `Other`), ẩn hoàn toàn với áp tròng/Ortho-K. Trên `GlassesRxPrint` & Portal chỉ in hàng/cột `Lăng kính` (VD `2.00Δ BI`) khi `prism?.od || prism?.os` khác `null`.
2. **`pdNear` tùy chọn trên `oldRx`:**
   - Thêm `pdNear?: number | null` vào `OldRefraction` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L261-L267)), giữ `pd` (hiển thị "PD xa").
   - Chỉnh [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/validators/refraction.ts#L44-L45) tách `PD_FAR` `[40, 80]` mm và `PD_NEAR` `[38, 78]` mm (bước `0.5`); kiểm tra `pdNear <= pdFar` (và `oldRx.pdNear <= oldRx.pd`) nếu có cả hai.
   - Cập nhật `formFromOldFinalRx` trong [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L241-L250) map luôn `oldPdNear` từ `finalRx.pdNear`.
3. **Migrate cột `ADD` cũ → `addOd` và `addOs`:**
   - **Đối chiếu dữ liệu thật:** [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L132) chỉ ghi metadata của 7 dòng `Refractions` (3 `Final_Rx`, 2 `Old_Rx`, 2 `Objective`, `Lens_Type`: chỉ `SV_Glasses`), **chưa trích giá trị ô `ADD`** nên không thể kết luận mù là không có ca lệch 2 mắt.
   - **Quy tắc migration bắt buộc (không đoán mù):**
     - Nếu cột `ADD` đơn lẻ chứa 1 giá trị số hợp lệ trong `[0.50, 4.00]` → map sang **cả `addOd = val` và `addOs = val`**. Nếu rỗng hoặc `0` → `null` cả hai.
     - Nếu cột `ADD` chứa chuỗi có 2 số hoặc ký tự bất thường (VD `+1.50/+2.00`, `OD +1.5 OS +1.75`) → **không tự suy đoán**, xuất ngay vào `migration_exceptions.csv` kèm raw string để bác sĩ tách tay `addOd`/`addOs` trước cutover.
     - Nếu file `.xlsx` backup thực tế có sẵn 2 cột `ADD_OD` / `ADD_OS` → map 1-1.
     - Pha dry-run in bảng đối chiếu đủ 100% (7/7 dòng) để bác sĩ kiểm tra mắt trước khi ghi lên Firestore.

### A4. Khám thực thể — gộp vào `plan-neon-gap` §1.3 Khối B(6), §2.2(6) & `design-neon` §8

1. **Độ lệch code `clinic-001` cần đồng bộ:**
   - `plan-neon-gap` §1.3 Khối B(6) quy định 9 bộ phận (`eyelidLacrimal`, `conjunctiva`, `cornea`, `anteriorChamber`, `irisPupil`, `lens`, `vitreous`, `fundus`, `motilityOrbit`) + `exam.otherFindings`.
   - Code [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L197-L212) và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L66-L76) hiện tách `iris` và `pupil`, **thiếu `motilityOrbit`**, **thiếu `otherFindings`**, và chưa có nút "Bình thường" / "Tất cả bình thường". Cần thống nhất 1 bộ 9 khóa theo chốt của bác sĩ (§7).
2. **Nút "Đồng bộ OD → OS":**
   - Đặt 1 nút tổng **"Chép OD → OS"** trên thanh tiêu đề bảng Khám thực thể (cạnh nút **"Tất cả bình thường"**) + 1 nút mũi tên nhỏ `→` trên từng dòng bộ phận.
   - **Hành vi từng dòng (`→`):** Copy giá trị OD của đúng bộ phận đó sang OS. Nếu OS của dòng đó đang có chữ khác rỗng và khác OD → hiện confirm ngắn *"Ghi đè OS của [Tên bộ phận]?"*; nếu OS rỗng → copy ngay không hỏi.
   - **Hành vi nút tổng ("Chép OD → OS"):**
     - Chỉ xét các bộ phận mà OD khác rỗng.
     - Nếu mọi ô OS tương ứng đều rỗng (hoặc giống OD) → copy thẳng 1 chạm + hiện toast *"Đã chép OD → OS"* kèm nút **"Hoàn tác"** tạm trong phiên.
     - Nếu có `≥ 1` ô OS đã nhập nội dung khác OD → mở hộp thoại xác nhận 2 lựa chọn: **"Chỉ điền vào ô OS còn trống"** (nút mặc định) hoặc **"Ghi đè toàn bộ OS bằng OD"** (nút phụ) + **Hủy**. Tuyệt đối không ghi đè âm thầm dữ liệu OS.
3. **Migrate `Physical_Examination` cũ → `exam.otherFindings`:**
   - **Đối chiếu dữ liệu thật:** [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L131) ghi `Encounters` có 10 dòng khớp 21 cột, chưa trích nội dung/độ dài ô `Physical_Examination`.
   - **Sửa schema & migration:** Bổ sung `otherFindings: string` vào `EncounterExam` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L209-L212)), nới giới hạn từ 500 lên **`≤ 2000` ký tự** (tránh cắt văn bản free-text cũ). Script migration đổ nguyên văn `Physical_Examination.trim()` vào `exam.otherFindings` (giữ 9 bộ phận cấu trúc là `""`, không cố tách bằng regex); pha dry-run báo ngay độ dài max và xuất ngoại lệ nếu dòng nào > 2000 ký tự.
4. **Layout in A4 gộp gọn khi "Bình thường" (đảm bảo đối chiếu pháp lý):**
   - Chuẩn hóa nhận diện giá trị bình thường: `["bình thường", "bt"]` (không phân biệt hoa/thường, sau trim).
   - **Trường hợp 1 — Mọi bộ phận đã nhập đều "Bình thường" ở cả OD & OS (và `otherFindings` rỗng):** Không vẽ bảng 9 hàng; in 1 đoạn gọn (2 dòng) nhưng **liệt kê tường minh tên đúng những bộ phận đã được ghi "Bình thường"** (nếu đủ 9/9 thì liệt kê đủ 9 bộ phận):
     > **Khám thực thể (OD & OS):** Bình thường (Mi mắt & Lệ bộ, Kết mạc, Giác mạc, Tiền phòng, Mống mắt & Đồng tử, Thể thủy tinh, Dịch kính, Đáy mắt, Vận nhãn & Hốc mắt).
   - **Trường hợp 2 — Có `≥ 1` bộ phận ghi nhận bất thường (hoặc 1 mắt bất thường, 1 mắt bình thường):** In bảng 3 cột (`Bộ phận | OD | OS`) **chỉ cho các bộ phận có ghi nhận khác bình thường**; ngay dưới bảng in 1 dòng gọn liệt kê tên các bộ phận còn lại đã ghi "Bình thường" cả 2 mắt; dưới cùng in `otherFindings` (nếu có).
   - **Nguyên tắc pháp lý:** Bộ phận nào bác sĩ **để trống** (chưa khám) thì **KHÔNG được tự gộp vào câu "Bình thường"**.

### A5. Đơn thuốc & Migrate 61 thuốc — gộp vào `plan-neon-gap` §1.3 Khối B(10), §1.5, §2.2(3) & `design-neon` §8

1. **Cân nặng (`weightKg`) & rà soát đủ Thông tư 52/2017/TT-BYT (sửa đổi TT 18/2018 & TT 27/2021):**
   - **Lưu trữ:** Lưu `weightKg: number | null` trên **`encounters/{encounterId}`** (không lấy `patients` làm nguồn sự thật vì cân nặng trẻ thay đổi nhanh theo từng lần khám; có thể hiển thị tham khảo *"Cân nặng lần khám trước: X kg"* bằng cách đọc encounter gần nhất, không tự copy âm thầm). Validate: `number | null`, `> 0` và `<= 250` kg (tối đa 1 chữ số thập phân).
   - **Quy tắc in trên `PrescriptionPrint`:** Xem chi tiết ở §3d — bắt buộc có dòng `Cân nặng` khi trẻ `< 72 tháng`; người `≥ 72 tháng` chỉ in khi có nhập `weightKg`.
   - **Các trường Thông tư 52/2017/TT-BYT mà plan/code còn thiếu cần bổ sung đồng bộ:**
     - `guardian.nationalId?: string | null` (9 hoặc 12 chữ số — số CMND/CCCD/định danh của bố/mẹ/người giám hộ trẻ `< 72 tháng`, tùy chọn khi tiếp nhận, có chỗ nhập trong Khối A để in lên Đơn thuốc khi cần).
     - Ô nhập `address` (địa chỉ nơi cư trú) ngay trong form tạo/sửa `patients` (hiện [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L467-L475) chưa render input `address`!) và truyền `patient.address` vào `PrescriptionPrint` (`mode: 'clinic'`).
     - Mở rộng kiểu đường dùng trên `PrescriptionItem` từ `Eye` (`'OD' | 'OS' | 'OU'`) sang **`PrescriptionRoute = 'OD' | 'OS' | 'OU' | 'PO' | 'OTHER'`** (hiện [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L337) và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L78-L82) đang thiếu `'PO'` Uống và `'OTHER'` Khác so với `plan-neon-gap` §1.3).
2. **Cho phép kê cùng 1 `medicineId` thành 2 dòng riêng trong `items[]`:**
   - Thêm trường **`lineId: string`** (chuỗi định danh duy nhất trong đơn, sinh bằng `crypto.randomUUID().slice(0, 8)`) vào `PrescriptionItem` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L333-L344)); đổi `medicineId` thành `string | null` (khớp thuốc ngoài danh mục).
   - UI dùng `lineId` làm React `key` và khóa xóa/sửa dòng; không gộp/chặn trùng `medicineId`.
   - **Rules & Test:** [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L329-L338) giữ `items is list && items.size() <= 30` (không đặt ràng buộc unique `medicineId`). Thêm 1 test Rules trong [firestore.rules.test.ts](file:///home/thebom/openchamber/workspace/pk-mat/test/rules/firestore.rules.test.ts) ghi đơn có 2 item cùng `medicineId: 'med-1'` (khác `lineId`, `eye: 'OD'` vs `'OS'`, khác `dosage`/`frequency`) → `assertSucceeds`, và 1 unit test xác nhận xóa 1 dòng không làm mất dòng cùng `medicineId` còn lại.
3. **Migrate 61 thuốc cũ — tách `Default_Usage` & vá bug autocomplete:**
   - **Phát hiện bug trong `clinic-001`:** [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L361-L370) và [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1204-L1214) **đang thiếu `defaultFrequency`** trên `Medicine`, nên chọn thuốc autocomplete để trống `frequency` và bị chính validator `handleSavePrescription()` chặn!
   - **Sửa code `clinic-001`:** Bổ sung `defaultFrequency: string` (và `defaultEye?: PrescriptionRoute`) vào `Medicine`; trong `handleRxNameChange`, khi khớp thuốc trong danh mục thì điền đủ `medicineId`, `activeIngredient`, `unit`, `dosage`, **`frequency`**, `instruction` (và `eye` nếu có).
   - **Quy trình migrate 61 thuốc (vì [audit-2026-12-06.md](file:///home/thebom/pk-mat/audit-2026-12-06.md#L135) chưa trích nội dung ô `Default_Usage` nên không đoán mù số mẫu):**
     - **Pha 1 (Dry-run & Rule-based Pre-split):** Script đọc 61 dòng từ `.xlsx`, thống kê tất cả giá trị `Default_Usage` duy nhất, thử tách bằng bộ luật nhận diện (lượng dùng `1–2 giọt / 1 viên / 1 gói / tra mỏng` → `defaultDosage`; tần suất `X lần/ngày / sáng-tối / tối trước ngủ / mỗi X giờ` → `defaultFrequency`; phần dư như `sau ăn / lắc đều / cách 5 phút` → `defaultInstruction`), gắn cờ `NEEDS_REVIEW = true` với mọi dòng thiếu `defaultDosage` hoặc `defaultFrequency`, xuất ra `medicines_mapping_review.csv`.
     - **Pha 2 (Duyệt tay 100% trước cutover):** Quy mô chỉ 61 thuốc (~10 phút rà tay) — bác sĩ rà soát toàn bộ `medicines_mapping_review.csv`, bổ sung các dòng gắn cờ, chốt thành `medicines_approved.csv`. Script import chính thức chỉ nạp từ file đã duyệt và **từ chối chạy** nếu còn thuốc nào `active == true` bị trống `unit`, `defaultDosage` hoặc `defaultFrequency`.

---

## 2. Từng mục TỪ CHỐI — lý do cụ thể

1. **B7a — Mở public `list` trên `slot_counters` với `request.query.limit <= 20`: TỪ CHỐI ở Phase 1.**
   - **Giả định bị sai khi đối chiếu code thật:** Note lo ngại phải gọi `42–84 getDoc()` lẻ (tải 7 ngày cùng lúc). Thực tế kiểm tra [BookPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/BookPage.tsx#L182) và [booking.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/booking.ts#L266-L288) cho thấy `book-001` chỉ tải **1 ngày đang chọn = 6 `getDoc()` (T2–T6) hoặc 12 `getDoc()` (T7–CN)**. Với ~100 lượt khách/ngày xem trung bình 2 ngày (~1.800 reads/ngày), mới chỉ dùng **~3,6% hạn mức Spark 50.000 reads/ngày**.
   - **Rủi ro bảo mật / lạm dụng quota:** Chỉ đặt `request.query.limit <= 20` (không khóa cửa sổ thời gian) cho phép attacker phân trang (`startAfter`) quét toàn bộ lịch sử nhiều năm và đốt quota reads Spark (không có rate-limit server-side theo IP trên Spark). Muốn siết theo thời gian trong Rules lại phải đổi schema `slot_counters` (thêm `slotStartAt`), thêm composite index và viết lại `book-001` đang CI xanh — đánh đổi không xứng đáng ở Phase 1.
   - **Quyết định:** Giữ `allow list: if isStaff()` và giữ `getDoc()` theo từng ngày đang chọn như `book-001`. Chỉ mở lại đề xuất này nếu lưu lượng đặt lịch vượt > 1.000 lượt/ngày.
2. **B7c (nhánh dự phòng) — Cấp Cancel Link/Token riêng để tự hủy lịch không cần Auth: TỪ CHỐI ở Phase 1.**
   - Lý do: Tăng độ phức tạp kiến trúc không tương xứng với single-operator trên Spark (phải thêm cơ chế `cancelToken` / collection riêng + Rules liên kết 3 document `cancel_tokens ↔ appointments ↔ slot_counters` trong 1 transaction; đồng thời URL chứa cancel token dễ bị lưu lại trong lịch sử trình duyệt/proxy). Phương án `browserLocalPersistence` đã đủ đáp ứng nhu cầu thực tế trong cửa sổ 7 ngày (xem §5).
3. **B8a — Làm 1 commit đồng bộ tên collection `snake_case` trước khi code `lookup`: ĐÃ ÁP DỤNG, KHÔNG LÀM LẠI.**
   - Đối chiếu repo xác nhận commit `4f0a782` (`rename-001`, CI xanh) đã đổi sạch sang `share_tokens`, `staff_users`, `clinic_config`, `schedule_overrides`, `slot_counters`, bỏ `users` và `auditLogs` trên toàn bộ Rules, Indexes, types và test.

---

## 3. Kiểm tra riêng

### (a) Public `list` trên `slot_counters` với `request.query.limit <= 20`
- **Attacker suy ra được gì?** Dù không có PII, attacker vẫn trích xuất được mật độ khách thực tế theo từng khung giờ/ngày/tháng (business intelligence), biết được lịch phòng khám vắng/nghỉ và có thể gom toàn bộ lịch sử bằng phân trang `startAfter` với `limit(20)` liên tiếp. *(Các field `lastApptId`/`cancelledApptId` là auto-ID ngẫu nhiên và `appointments` khóa `get` theo `bookedByUid`, nên không đọc chéo được PII.)*
- **Rules + App Check hiện tại có đủ chặn abuse không?** **Chưa đủ** nếu chỉ kiểm tra `limit <= 20`: App Check (reCAPTCHA v3) chặn bot script cơ bản nhưng vẫn qua mặt được bởi headless browser tinh vi hoặc DevTools trên trình duyệt thật, và Spark không có rate-limit IP server-side. Nếu bắt buộc mở `list` sau này, phải thêm `slotStartAt: Timestamp` vào `slot_counters` và khóa cứng trong Rules `request.query.limit <= 15 && resource.data.slotStartAt >= request.time - duration.value(1, 'd') && resource.data.slotStartAt <= request.time + duration.value(8, 'd')`.
- **Đối chiếu `book-001` & chốt:** `book-001` ([booking.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/booking.ts#L284-L288)) thực tế chỉ gọi **6–12 `getDoc()` cho 1 ngày đang chọn**, không phải 42–84. **Chốt: GIỮ NGUYÊN `getDoc()` từng slot, KHÔNG mở public `list` ở Phase 1.**

### (b) `browserLocalPersistence` cho Staff và cho `/#/book`
- **Có xung đột với offline-tolerant không?** **Không — ngược lại còn giải quyết xung đột ẩn hiện có.** Trong `clinic-001`, [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L73) dùng `browserSessionPersistence` khiến lỡ đóng tab khi offline làm mất phiên Auth và kẹt `pendingWrites` trong IndexedDB. Đổi sang `browserLocalPersistence` giữ phiên sống qua đóng/mở tab để Firestore đồng bộ nốt `pendingWrites` khi có mạng lại.
- **Mở lại tab sau auto-lock 30 phút xử lý thế nào?** App kiểm tra `Date.now() - lastActivityAt >= 30 phút` (lưu trong `localStorage`) → hiện **App Lock Overlay** ngay lập tức (không dùng phiên cũ vào thẳng dữ liệu BN). Khi online, mở khóa bằng nhập lại mật khẩu Email/Password qua `reauthenticateWithCredential()`; khi offline, xử lý theo chốt ở §4 & §7.
- **Trang `/#/book` dùng `browserLocalPersistence`:**
  - *Anonymous UID sống bao lâu?* Firebase không tự hết hạn Refresh Token Anonymous theo mốc 7 ngày — trên Chrome Android/Desktop có thể sống nhiều tháng nếu không xóa dữ liệu web. Tuy nhiên **Safari iOS (ITP)** tự xóa `localStorage`/`IndexedDB` sau **7 ngày không truy cập lại trang**, và **in-app browser (Zalo/Facebook WebView)** có thể xóa storage ngay khi đóng cửa sổ. Vì cửa sổ đặt lịch tối đa là 7 ngày, khách đặt trực tiếp trên Chrome/Safari cá nhân quay lại trong 7 ngày vẫn tự hủy được bình thường.
  - *Rủi ro máy dùng chung:* Người sau mở `/#/book` thấy mục *"Lịch của tôi"* của người trước và có thể bấm hủy nhầm. **Giảm thiểu:** che mờ SĐT (`0912***678`) trong *"Lịch của tôi"*, bỏ hiển thị `guestDob`/ghi chú ở danh sách này, và thêm nút *"Xóa danh sách trên máy này"*.

### (c) BCVA đồng bộ từ `finalRx` nhưng nhập tay độc lập — quy tắc ưu tiên
- **Có cần trường truy vết nguồn không?** **CÓ — cần 1 object gọn `bcVaSource: { od: 'finalRx' | 'manual'; os: 'finalRx' | 'manual' }`** trong `encounters.va` (không cần timestamp riêng vì đã có `encounter.updatedAt` và `refraction.updatedAt`).
- **Quy tắc sự thật cuối cùng khi 2 nguồn lệch nhau** (VD `finalRx.vaOd = "8/10"` do hạ độ cho dễ đeo, nhưng `va.bcOd = "10/10"` khi thử tối ưu):
  - **In Bệnh án (`MedicalRecordPrint`) & Khối Thị lực trên Portal:** Lấy **`encounters.va.bcOd / bcOs`** làm sự thật cuối cùng (phản ánh BCVA lâm sàng).
  - **In Đơn kính (`GlassesRxPrint`) & Khối Đơn kính trên Portal:** Lấy **`refractions.finalRx.vaOd / vaOs`** làm sự thật cuối cùng (phản ánh thị lực đạt được với đúng số kính kê).
  - **Khi migrate từ hệ cũ:** Nếu `Encounters` cũ không có cột BCVA riêng mà `Refractions (Final_Rx)` có `VA_OD/VA_OS` → chép sang `va.bcOd/bcOs` với `bcVaSource = { od: 'finalRx', os: 'finalRx' }`; nếu không có `Final_Rx` → để `""`.

### (d) `weightKg` + Thông tư 52/2017/TT-BYT
- **Lưu ở `patient` hay `encounter`?** **Lưu ở `encounters/{encounterId}` (`weightKg: number | null`).** Cân nặng trẻ `< 72 tháng` tăng liên tục theo tháng — lưu trên `patients` sẽ ghi đè lịch sử cân nặng của các đơn thuốc cũ (sai hồ sơ pháp lý khi đối chiếu lại liều đã kê). Nếu muốn tiện cho bác sĩ, UI chỉ hiển thị dòng tham khảo *"Lần khám trước: X kg (DD/MM/YYYY)"* lấy từ encounter gần nhất, không tự điền âm thầm.
- **In khi nào?**
  - Trẻ **`< 72 tháng tuổi`:** Luôn hiển thị mục **`Cân nặng:`** trên `PrescriptionPrint` (có số thì in `14,5 kg`, chưa có thì in `......... kg`).
  - Bệnh nhân `≥ 72 tháng tuổi`: chỉ in khi bác sĩ có nhập `weightKg != null` (ẩn nếu `null`).
- **Các mục Thông tư 52/2017/TT-BYT (và sửa đổi TT 18/2018, TT 27/2021) cho đơn thuốc trẻ `< 72 tháng` mà plan/code còn thiếu:**
  1. `weightKg` (cân nặng) — thiếu cả plan lẫn code.
  2. `guardian.nationalId` (số CMND/CCCD/số định danh cá nhân của bố/mẹ/người giám hộ, tùy chọn) — thiếu cả plan lẫn code.
  3. `patients.address` (địa chỉ nơi cư trú) — có trong schema nhưng thiếu ô nhập ở form tiếp nhận/khám trong [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L467-L475) và chưa truyền ra `PrescriptionPrint`.
  4. Đường dùng thuốc toàn thân (`'PO'` Uống, `'OTHER'` Khác) — có trong `plan-neon-gap` §1.3 nhưng thiếu trong [firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L337) & [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L78-L82).
  *(Số tháng tuổi `XX tháng`, họ tên bố/mẹ/giám hộ, chẩn đoán, ngày kê đơn, tên/địa chỉ/SĐT cơ sở và chữ ký bác sĩ đã đầy đủ.)*

### (e) Nút "Tạo / Copy link QR" riêng + gia hạn 90 ngày trên cùng token
- **Có làm lộ thêm / brute-force được không?** Khi nâng `TOKEN_BYTES` từ 24 lên **32 bytes (256-bit base64url, 43 ký tự)**, không gian khóa ~$10^{77}$ là bất khả thi để brute-force. Gửi link qua Zalo có rủi ro tương đương trao tờ đơn giấy (người nhận có thể chuyển tiếp), được kiểm soát bằng: không có PII nhạy cảm (SĐT/địa chỉ/CCCD/giám hộ/`internalDoctorNote`) trong `payload`, tự hết hạn phía server (`request.time`), và thu hồi tức thì (`revoked: true`).
- **Gia hạn 90 ngày trên cùng token vs tạo token mới:**
  - **Token còn hạn (`revoked == false && expiresAt > now`) và không thất lạc giấy:** Cập nhật `expiresAt` trên **cùng token hiện có** an toàn tương đương và tránh làm hỏng mã QR đã in trên tờ đơn giấy của BN.
  - **Token đã hết hạn (`expiresAt <= now`) hoặc BN báo mất giấy / nghi lộ link:** **BẮT BUỘC thu hồi & tạo `tokenId` mới hoàn toàn**, tuyệt đối không gia hạn lại token cũ. *(Cần sửa bug ở [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/refraction.ts#L348-L356) hiện không lọc `expiresAt > now`.)*
- **Quy tắc & log:** Chỉ `isStaff()` bấm được khi `online`; tùy chọn 90 ngày chỉ bật khi lượt khám có Đơn kính (`hasRefraction == true` hoặc `finalRx != null`); Firestore Rules ép cứng `request.resource.data.expiresAt <= request.time + duration.value(90, 'd')` (không cho gia hạn vượt quá 90 ngày từ hiện tại); ghi truy vết ngay trên doc `share_tokens/{tokenId}` qua `ttlDays`, `updatedAt`, `updatedBy`, `extendedAt`, `extendedBy`, `revokedAt`, `revokedBy`.

---

## 4. Mục B6 — Auth Persistence vs Offline (plan sửa đổi đầy đủ)

> **LỖI THỜI từ 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám.** Toàn bộ đoạn `pendingWrites`, mở khóa offline PBKDF2, sync hàng đợi và xóa IndexedDB dưới đây chỉ còn giá trị lịch sử; code hiện tại khóa thao tác khi mất mạng và chỉ mở khóa App Lock khi online.

1. **Đổi Staff sang `browserLocalPersistence`:**
   - **[firebaseClient/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/firebaseClient/index.ts):** Khởi tạo `auth` bằng `initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })` (hoặc giữ `getAuth(app)` + gọi tường minh `setPersistence(auth, browserLocalPersistence)` một lần lúc init). Cung cấp thêm 2 helper tập trung:
     - `hasPendingWritesNow(timeoutMs = 1500): Promise<boolean>` — chạy `Promise.race([waitForPendingWrites(db).then(() => false), delay(timeoutMs).then(() => true)])` (nếu `!navigator.onLine` trả về `true` ngay nếu có local mutation chưa được xác nhận).
     - `signOutAndPurgeLocalCache(): Promise<void>` — chạy tuần tự: `signOut(auth)` → xóa các key `pk-mat.*` trong `localStorage`/`sessionStorage` → `terminate(db)` → `clearIndexedDbPersistence(db)` → `window.location.reload()` (bắt buộc reload vì instance `Firestore` sau `terminate()` không thể tái sử dụng).
   - **[AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx):**
     - Xóa import `browserSessionPersistence` và xóa 2 lệnh `setPersistence(auth, browserSessionPersistence)` ở L73 và L168.
     - Ảnh hưởng code `clinic-001` đã commit: Không làm gãy `DashboardPage` hay `ClinicPage`; khắc phục triệt để lỗi mất phiên khi bác sĩ lỡ đóng tab lúc đang offline.
2. **Auto-lock 30 phút dạng App Lock Overlay (KHÔNG `signOut()`):**
   - **Đếm idle đa tab:** Lưu timestamp `pk-mat.staff.lastActivityAt` trong `localStorage`, cập nhật tối đa 1 lần mỗi 5 giây khi có sự kiện `mousemove | mousedown | keydown | touchstart | scroll` (lắng nghe thêm sự kiện `storage` để đồng bộ giữa các tab). Kiểm tra mỗi 15 giây (và ngay khi mount / `visibilitychange` từ ẩn sang hiện): nếu `Date.now() - lastActivityAt >= 30 * 60 * 1000`, bật state `locked = true` và ghi `pk-mat.staff.locked = '1'` vào `localStorage`.
   - **Giao diện Overlay:** Phủ kín màn hình (`fixed inset-0 z-50 bg-slate-900/95`), đồng thời **không render (hoặc ẩn hoàn toàn) `{children}` chứa dữ liệu BN bên dưới trong lúc `locked == true`** (nhưng vẫn giữ phiên Auth và kết nối Firestore chạy ngầm để đẩy nốt `pendingWrites` khi có mạng lại). Trên Overlay hiển thị: email đang đăng nhập, ô nhập mật khẩu, badge trạng thái đồng bộ (`Đã đồng bộ` / `Còn thay đổi chờ đồng bộ`), nút **"Mở khóa"** và nút **"Đăng xuất"**.
   - **Cơ chế mở khóa:**
     - *Khi Online:* Gọi `reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(email, password))` → thành công thì xóa `locked`, cập nhật `lastActivityAt`, hiện lại workspace.
     - *Khi Offline:* Không gọi được Firebase Auth server (`auth/network-request-failed`). Hành vi phụ thuộc quyết định bác sĩ ở §7 (mục 3): hoặc đối chiếu cục bộ qua PBKDF2-SHA256 (300.000 vòng + salt ngẫu nhiên 16 byte lưu lúc đăng nhập thành công, xóa ngay khi Đăng xuất), hoặc yêu cầu kết nối Wi-Fi/4G để mở khóa online.
   - **Theo dõi & hiển thị `pendingWrites` trên UI:** Tạo `SyncStatusContext` bọc khu vực `/clinic/*`, tổng hợp từ `navigator.onLine`, `snapshot.metadata.hasPendingWrites` (của `getTodayQueue` và `onSnapshot` encounter đang mở — bật `{ includeMetadataChanges: true }`), và callback `waitForPendingWrites(db)` sau mỗi thao tác ghi. Hiển thị badge cố định trên thanh đầu của `AuthGuard`: xanh (*Đã đồng bộ*), xanh dương (*Đang đồng bộ…*), vàng cam (*Ngoại tuyến / Chờ đồng bộ*).
3. **Đăng xuất chủ động an toàn (`handleSignOut`):**
   - Khi bấm **"Đăng xuất"** (ở thanh top bar hoặc trên App Lock Overlay):
     1. Kiểm tra `syncState.hasPendingWrites` VÀ gọi kiểm chứng `await hasPendingWritesNow(1500)`.
     2. **Nếu còn `pendingWrites` (hoặc đang offline chưa xác nhận đồng bộ xong):** **CHẶN đăng xuất**, giữ nguyên phiên và hiện hộp cảnh báo đỏ: *"Còn dữ liệu khám chưa đồng bộ lên máy chủ. Vui lòng kết nối mạng và chờ trạng thái 'Đã đồng bộ' trước khi đăng xuất để tránh mất hồ sơ."* (Không cung cấp nút cưỡng bức đăng xuất làm mất dữ liệu y tế).
     3. **Khi đã xác nhận sync 100% (`waitForPendingWrites` resolve thành công):** Hủy mọi active `onSnapshot` listener (thông qua registry/unmount children trước) → gọi `signOutAndPurgeLocalCache()` (`signOut` → `terminate(db)` → `clearIndexedDbPersistence(db)` → reload).

---

## 5. Mục B7 — Đặt lịch công khai (plan sửa đổi đầy đủ)

1. **Siết Rules kiểm tra `slotTime` thuộc khung giờ mở cửa hợp lệ:**
   - **Hiện trạng [firestore.rules](file:///home/thebom/openchamber/workspace/pk-mat/firestore.rules#L39-L41):** `isSlotTime()` mới check regex `HH:mm` bất kỳ (kể cả `02:13` hoặc `08:00` ngày Thứ Hai) — cần vá ngay.
   - **Nguồn danh sách khung giờ hợp lệ:** Thêm trường bung sẵn **`allowedSlotsByWeekday`** vào `clinic_config/schedule` (cập nhật tự động từ `weeklyHours` khi seed và mỗi khi bác sĩ lưu lịch mở cửa ở màn hình quản trị):
     - Key `"1"`..`"5"` (T2–T6): `["18:00","18:30","19:00","19:30","20:00","20:30"]`
     - Key `"6"`, `"7"` (T7–CN): `["08:00","08:30","09:00","09:30","10:00","10:30","14:00","14:30","15:00","15:30","16:00","16:30"]`
     - Đồng thời nếu `schedule_overrides/{date}` có mở thêm slot đặc biệt, lưu mảng phẳng `customSlotTimes: string[]` để Rules kiểm tra không cần vòng lặp.
   - **Logic bổ sung vào `firestore.rules`:**
     - Định nghĩa helper `isValidClinicSlot(date, slot, slotStartAt)`:
       1. Kiểm tra bước 30 phút: `slot.matches('^([01][0-9]|2[0-3]):(00|30)$')`.
       2. Tính giờ địa phương Việt Nam từ Timestamp server-validated: `localTs = slotStartAt + duration.value(7, 'h')`, lấy thứ `dow = string(localTs.dayOfWeek())` (`"1"`=T2 .. `"7"`=CN).
       3. Xác thực `slotStartAt` khớp chính xác với `date` + `slot` (chặn truyền `slotStartAt` của T7 kèm `scheduledDate` của T2): so khớp năm/tháng/ngày/giờ/phút của `localTs` với `date` và `slot`.
       4. Kiểm tra `slot` nằm trong `clinic_config/schedule.allowedSlotsByWeekday[dow]` (nếu doc chưa tồn tại thì fallback về 2 mảng cố định T2–T6 và T7–CN nêu trên), HOẶC nằm trong `schedule_overrides/{date}.customSlotTimes`.
     - Gọi `isValidClinicSlot(scheduledDate, scheduledSlot, slotStartAt)` trong `appointments` (`allow create`) — và vì `slot_counters` (`allow create`) đã ràng buộc `newAppointmentMatches()` qua `getAfter(appointmentPath(lastApptId))`, cả 2 document đều được bảo vệ đồng thời trong transaction.
   - **5 test Rules bổ sung vào [firestore.rules.test.ts](file:///home/thebom/openchamber/workspace/pk-mat/test/rules/firestore.rules.test.ts):**
     1. Đặt slot `02:00` hoặc `18:15` (ngoài giờ / sai bước 30 phút) → `assertFails`.
     2. Đặt slot `08:00` vào ngày Thứ Hai → `assertFails`.
     3. Đặt slot `18:00` vào ngày Chủ nhật → `assertFails`.
     4. Giả mạo `slotStartAt` (Chủ nhật 08:00) nhưng điền `scheduledDate` là Thứ Hai → `assertFails`.
     5. Đặt hợp lệ Thứ Hai `18:00` và Thứ Bảy `08:30` (và slot mở thêm trong `customSlotTimes`) → `assertSucceeds`.
2. **Persistence cho `/#/book` — CHỐT 1 PHƯƠNG ÁN DUY NHẤT: `browserLocalPersistence` (KHÔNG làm cancel token ở Phase 1):**
   - Nhờ B6 bỏ `browserSessionPersistence` khỏi `AuthGuard`, toàn bộ ứng dụng dùng thống nhất `browserLocalPersistence` — khắc phục triệt để lỗi bị rớt persistence khi test chéo giữa `/#/clinic` và `/#/book`.
   - **Phân tích rủi ro trên di động & cách giảm thiểu:**
     - Khách dùng Chrome/Safari bình thường trên điện thoại cá nhân: Anonymous UID + `localStorage` (`pk-mat.my-appointments.${uid}`) sống xuyên suốt cửa sổ 7 ngày, khách tự hủy được.
     - Rủi ro mất Anonymous UID xảy ra khi: khách đặt qua Zalo/Facebook in-app WebView rồi đóng app, dùng chế độ Ẩn danh, hoặc đổi thiết bị. Giảm thiểu: ngay trên thẻ xác nhận đặt lịch thành công (`BookPage.tsx`) hiển thị rõ dòng hướng dẫn *"Nếu mở từ Zalo/Facebook hoặc đổi thiết bị không thấy nút hủy, vui lòng gọi/nhắn Zalo `0973792103` để phòng khám hỗ trợ hủy lịch"*.
     - Rủi ro máy dùng chung: che mờ SĐT (`0912***678`) trong khối *"Lịch của tôi"* + thêm nút *"Xóa danh sách trên máy này"* (chỉ xóa key `localStorage` local).
   - *(Ghi chú phân biệt để tham khảo nếu sau này Phase 2 cần làm cancel token: khác `share_tokens` chỉ-đọc không cần quyền ghi, `cancel_token` phải có quyền ghi hủy `appointments` + giảm `slot_counters`, bắt buộc lưu hash hoặc tách collection + Rules transaction 3 doc riêng — không tái dùng `share_tokens` vì khác hẳn phạm vi quyền.)*

---

## 6. Mục B8 — Dọn dẹp mâu thuẫn & Portal Print (plan sửa đổi đầy đủ)

### 6.1. Rà soát & xóa sạch tham chiếu "Google Sign-In" còn sót
Tổng cộng **7 vị trí** cần dọn trong 2 file thiết kế/plan (code [AuthGuard.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/components/AuthGuard.tsx#L288) đã sạch):
1. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L296) — §4 Bước 1 mục 2: xóa câu *"Khuyến nghị bật thêm Google Sign-In để dùng 2FA miễn phí..."*, giữ duy nhất **Email/Password** (tắt Email link) + **Anonymous**.
2. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L337) — §4 Bước 5 mục 1: xóa đoạn *"(hoặc để bác sĩ đăng nhập thử 1 lần bằng Google Sign-In...)"*.
3. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L343) — §4 Bước 5 mục 3: xóa đoạn khuyến nghị bật Google Sign-In cho 2FA; thay bằng chính sách đã chốt (Email/Password thuần, mật khẩu ≥ 16 ký tự, khóa HĐH + App Lock Overlay 30 phút).
4. [plan-neon-gap-2026-12-06.md](file:///home/thebom/pk-mat/plan-neon-gap-2026-12-06.md#L456) — §8.2 mục 1: đánh dấu đã chốt xong (đóng câu hỏi).
5. [design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L102) — Phần A §2 Sơ đồ: đổi `"Email/Pass hoặc Google"` → `"Email/Password thuần"`.
6. [design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L228) — Phần A §4 mục 1: xóa câu *"Có thể bật thêm Google Sign-In..."*.
7. [design-neon-2026-12-06.md](file:///home/thebom/pk-mat/design-neon-2026-12-06.md#L607) — Phần B §8 mục 1: xóa đoạn *"hoặc Google Sign-In khóa cứng 1 tài khoản"*.

- **Thay thế chính xác cho §4 Bước 5 (tạo staff đầu tiên trên Spark):**
  1. `[Muse - Firebase Console]` Authentication → Sign-in method: chỉ bật **Email/Password** (tắt Email link) và **Anonymous**; đảm bảo Google provider ở trạng thái Disabled.
  2. `[Muse / Bác sĩ - Firebase Console]` Authentication → Users → **Add user** → nhập email bác sĩ + mật khẩu `≥ 16` ký tự → copy `UID`.
  3. `[Muse - CLI dell5468]` Chạy `scripts/seed-initial.mjs --uid <UID>` gắn Custom Claim `{ staff: true, role: 'owner' }`, tạo `staff_users/{uid}`, và seed `clinic_config/schedule` (kèm `clinicInfo` 5 dòng đã chốt + `allowedSlotsByWeekday`).

### 6.2. Component in A4 hỗ trợ `mode: 'clinic' | 'portal'`
Áp dụng thống nhất cho cả 3 mẫu in (`MedicalRecordPrint`, `GlassesRxPrint`, `PrescriptionPrint`) trong [printEngine/index.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/printEngine/index.ts):
- Thêm tham số bắt buộc `mode: 'clinic' | 'portal'` vào input data của cả 3 hàm/component dựng bản in.
- **Danh sách chính xác các dòng BỊ ẨN hoàn toàn ở `mode: 'portal'` (ẩn cả nhãn lẫn giá trị, không in gạch ngang trống):**
  1. Số điện thoại bệnh nhân (`phone`, `secondaryPhone`).
  2. Địa chỉ cư trú (`address`).
  3. Số CCCD / Định danh cá nhân (`nationalId`).
  4. Toàn bộ khối Người giám hộ (`guardian.name`, `guardian.relation`, `guardian.phone`, `guardian.nationalId`).
  5. `internalDoctorNote` — **ẩn ở cả 2 mode** (`clinic` và `portal`).
  6. Mã QR tự lặp — ở `mode: 'portal'` không vẽ lại SVG QR, thay bằng 1 dòng chữ nhỏ *"Bản in từ Cổng tra cứu — Hiệu lực đến DD/MM/YYYY"*.
- **Đối chiếu `ShareTokenPayload` ([firestore.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/types/firestore.ts#L376-L403)):** Giữ `payload.patient` chỉ có `{ patientCode, fullName, dob, gender }` (0 PII liên hệ); mở rộng `payload` bổ sung `clinic` (5 dòng `clinicInfo`), `encounter` thêm `va`, `iop`, `examSummary`, `treatmentPlan` (thay `doctorNote`), `weightKg` (chỉ khi `< 72 tháng` hoặc có đơn thuốc), `followUpDate`, `followUpNote`, `lensType`, `lensTypeNote`, `prism`, `instructions`, `generalAdvice`.
- **Test chứng minh không lộ PII:**
  - `test/unit/printEngine.test.ts`: Truyền fixture đầy đủ PII (`phone`, `address`, `nationalId`, `guardian.*`, `internalDoctorNote`) vào cả 3 builder với `mode: 'portal'` → assert HTML đầu ra **không chứa** bất kỳ giá trị hay nhãn PII nào kể trên; chạy lại với `mode: 'clinic'` → assert CÓ SĐT/địa chỉ/giám hộ nhưng **vẫn không chứa** `internalDoctorNote`.

### 6.3. Nút "Tạo / Copy link QR" riêng & Gia hạn 90 ngày trên cùng token
> **LỖI THỜI từ 6/12/2026: hệ thống online-only, mất điện/mất mạng là dừng khám.** Đoạn “cấp bù link Zalo cho ca từng in khi mất mạng / in offline” dưới đây không còn áp dụng; mất mạng thì không in và không sinh token.
- **Vị trí & Quyền:** Đặt khối **"Link & Mã QR tra cứu"** độc lập ngay trên thanh thao tác của `VisitWorkspace` (`/#/clinic/:encounterId`) — tách hẳn nút **In A4** — và đặt nút nhanh tương ứng trên từng dòng lượt khám đã hoàn tất ở Dashboard. Chỉ `isStaff()` thấy/bấm được; tự disable khi `!online` kèm chú thích *"Cần kết nối mạng để tạo/gia hạn link QR"*.
- **Cấp bù link Zalo cho ca từng in khi mất mạng:**
  - Lúc in offline: **không sinh token** (ẩn QR, in khung thông báo ngoại tuyến theo chốt §7(f7)).
  - Khi có mạng lại: bác sĩ mở lượt khám → bấm **"Tạo / Copy link QR"** (chọn hạn `7 / 30 / 90 ngày` bằng nút chọn trực tiếp trên UI, bỏ `window.prompt` hiện có ở [ClinicPage.tsx](file:///home/thebom/openchamber/workspace/pk-mat/src/pages/ClinicPage.tsx#L1505)) → lúc này mới sinh doc `share_tokens/{tokenId}` (32 byte = 256-bit), lưu Firestore và copy ngay URL `https://pk.matcauvong.com/#/lookup?t=<tokenId>` vào clipboard để dán gửi Zalo.
- **Gia hạn 90 ngày trên cùng token hiện có:**
  - Chỉ hiển thị lựa chọn **90 ngày** khi lượt khám có Đơn kính (`hasRefraction == true` hoặc `finalRx != null`).
  - Sửa bug ở [refraction.ts](file:///home/thebom/openchamber/workspace/pk-mat/src/core/repositories/refraction.ts#L348-L356): chỉ tái sử dụng và cập nhật `expiresAt` + refresh `payload` trên **cùng `tokenId`** khi token hiện có thỏa **đồng thời** `revoked == false` VÀ **`expiresAt.toMillis() > Date.now()`**. Nếu token cũ đã hết hạn → sinh `tokenId` 256-bit mới.
  - Sửa `TOKEN_BYTES` từ `24` → **`32`** (256-bit entropy).
  - Ép trong `firestore.rules` (`share_tokens` create/update): `request.resource.data.expiresAt <= request.time + duration.value(90, 'd')`.
  - Truy vết trên doc `share_tokens/{tokenId}`: lưu `ttlDays` (`7 | 30 | 90`), `updatedAt`, `updatedBy`, `extendedAt`, `extendedBy` (ghi mỗi khi kéo dài `expiresAt`), `revokedAt`, `revokedBy`.

---

## 7. Cần bác sĩ chốt (4 mục)

1. **Cân nặng trẻ `< 72 tháng` khi kê đơn (`A5a`):** Khi kê đơn chỉ có thuốc nhỏ mắt tại chỗ (không có thuốc uống `PO`) cho trẻ `< 72 tháng` mà không cân được, chọn **chỉ cảnh báo mềm** (vẫn cho lưu/in với dòng trống `... kg`) hay **chặn cứng bắt buộc nhập**?
2. **Danh sách 9 bộ phận Khám thực thể (`A4`):** Đồng bộ code `clinic-001` về đúng chuẩn `plan-neon-gap` (gộp `Mống mắt & Đồng tử` + có `Vận nhãn & Hốc mắt`), hay giữ theo code `clinic-001` (tách `Mống mắt` / `Đồng tử`, ghi vận nhãn vào `otherFindings`)?
3. **Mở khóa App Lock Overlay khi đang mất mạng (`B6`):** Nếu app tự khóa sau 30 phút đúng lúc mất internet (không gọi được Firebase Auth), chọn **cho mở khóa offline bằng chính mật khẩu staff (đối chiếu qua PBKDF2 hash lưu cục bộ trên thiết bị)** hay **bắt buộc kết nối mạng/4G mới mở khóa được**?
4. **Migrate cột ghi chú bác sĩ ở 10 encounter cũ (`A2`):** Dữ liệu ghi chú cũ (nếu có) đổ mặc định vào **`internalDoctorNote`** (an toàn, không tự hiện lên QR Portal) hay **`treatmentPlan`** (hiện trên Bệnh án & Portal)?

---

## 8. Cập nhật đồng bộ code thực tế (Audit 27/12/2026)

- **A1b (VA regex trên Rules):** đã vá `firestore.rules` thêm ranh giới từ `([^A-Za-z])` để `"LogMAR 0.1"` không bị chặn nhầm, đồng thời chặn thêm ngày dạng `DD-MM-YYYY` / `DD.MM.YYYY`.
- **A3 / B8d (lăng kính, token, `share_tokens`):** đã bổ sung `validPrismPair` cho `finalRx.prism` trong Rules; khóa `share_tokens` `allow update` yêu cầu `resource.data.revoked == false && resource.data.expiresAt > request.time` (chặn bỏ thu hồi / hồi sinh token hết hạn ở server); chặn thêm `email` và `medicalHistory` trong `validSharePayload`; thống nhất `history` 20 lượt ở `handlePrintRx`.
- **A5b (đơn thuốc):** đã siết `items.size() <= 30` ở cả `savePrescription` và Rules; `savePrescription` ghi `prescriptions/{id}` và `encounters.hasPrescription` nguyên tử qua `writeBatch`; chặn sửa/kê đơn trên lượt khám đã `cancelled`.
- **A5c (migrate 61 thuốc):** triển khai theo quyết định 7A (`needsReview=true` cho cả 61 thuốc + giữ `legacyRawUsage`, rà trực tiếp trên `/#/clinic/medicines`) thay vì quy trình 2 file CSV tách rời.
- **Vượt plan:** bổ sung tầng `Subjective` (`trialNote`), `oldRx` mở rộng (`vaOd`/`vaOs`/`note`/`prism`), `merge.ts` canonize-on-write, `bcVaSource` tự đồng bộ BCVA, ICD-10 lookup, phím tắt toàn app, và `QuickShareButton` trên Dashboard.
- **Chính sách online-only (6/12/2026):** các mục `B6` (mở khóa offline PBKDF2, `pendingWrites`, `clearIndexedDbPersistence`) đã hết hiệu lực. Đã ẩn hướng dẫn `npm run seed:emulator` khỏi màn login production, hiện email trên `AppLockOverlay`, thêm cảnh báo `beforeunload` khi form khám chưa lưu, và bổ sung khóa offline cho `MedicinesPage` / nút điều hướng `DashboardPage`.
