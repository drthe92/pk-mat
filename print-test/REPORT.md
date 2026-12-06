# print-test-001 — Kết quả in thử A4 (dữ liệu GIẢ)

- Ngày chạy: 2026-12-06 16:08 UTC
- Nguồn: `npx tsx scripts/print-test/render.ts` (gọi đúng builder của `src/core/printEngine`, không vẽ lại layout)
- Chromium: Chrome for Testing 156.0.8078.4 headless shell (Playwright cache).
  Máy này **không có** `/snap/bin/chromium`; script tự tìm Chromium và dùng
  thư viện/font đi kèm Playwright ở `/tmp/opencode/pw/libs`.
- Khổ giấy: A4 595,0 × 841,9 pt; `@page` của printEngine được áp đúng
  (kiểm toạ độ: lề trái 42,7 pt = 15,06 mm; lề trên 33,7 pt = 11,9 mm).
- Công cụ đếm trang/trích text: `pypdf 7.0.0` (máy không có `pdfinfo`/`pdftotext`).

| File | Dung lượng | Số trang | Ghi chú |
| --- | ---: | ---: | --- |
| ca1-benh-an.pdf | 98.577 B | 2 | Tràn trang 2 tại "Thị lực sau kính" + tóm tắt đơn thuốc; không xé dòng. |
| ca1-don-kinh.pdf | 63.725 B | 1 | Vừa 1 trang. |
| ca1-don-thuoc.pdf | 98.430 B | 2 | 10 dòng thuốc; trang 2 có dòng 9–10, `thead` lặp, chữ ký cùng trang 2. |
| ca2-benh-an.pdf | 101.323 B | 2 | Khúc xạ đầy đủ (Old/Objective/Subjective/Final) + 3 lần lịch sử; tràn trang 2 đúng chủ trương. |
| ca2-don-kinh.pdf | 74.399 B | 2 | **Lỗi**: trang 2 chỉ có khối chữ ký + dòng legal. |
| ca2-don-thuoc.pdf | 72.336 B | 1 | Vừa 1 trang. |
| ca3-benh-an.pdf | 85.427 B | 2 | Portal; trang 2 có tóm tắt đơn + hướng xử trí + chữ ký. |
| ca3-don-kinh.pdf | 65.682 B | 1 | Portal, vừa 1 trang. |
| ca3-don-thuoc.pdf | 64.553 B | 1 | Portal, vừa 1 trang. |

## Kiểm chứng nội dung

- Tiếng Việt có dấu trích đúng ở cả 9 PDF ("Nguyễn", "PHÒNG KHÁM MẮT CẦU VỒNG", "ĐƠN THUỐC", "ĐƠN KÍNH").
- Ca 1: "56 tháng", "16,5 kg", "Dị ứng: Sulfonamide", "24 mmHg (Cao)" ×2, "Mang theo đơn này khi tái khám", "Link hết hạn sau 30 ngày".
- Ca 2: "Link hết hạn sau 90 ngày"; AXIS "90°" (không "90.00"); PD chỉ 1 lần ("PD Xa 64 mm · Gần 60 mm"), không lặp 2 cột; có tên dòng tròng "Essilor Varilux Comfort 3.0 (TEST)".
- Ca 3 (portal): HTML + PDF **không** chứa SĐT/địa chỉ/CCCD người bệnh, khối giám hộ, hay `internalDoctorNote` ("GHI-CHU-NOI-BO-CA3…"); không vẽ `<svg>` QR, thay bằng dòng "Bản in từ Cổng tra cứu".

## Lỗi layout ghi nhận (KHÔNG sửa src trong task này)

1. **ca2-don-kinh.pdf — nghiêm trọng:** trang 2 chỉ còn khối chữ ký + dòng legal, mất cân đối. Nguyên nhân: `.footer` có `break-inside: avoid`, trang 1 đã chật vì bảng đơn + 3 dòng lịch sử nên cả footer bị đẩy sang trang 2.
2. **ca1-benh-an.pdf:** khối "Khúc xạ (tóm tắt)" bị tách giữa trang (tiêu đề + Final Rx ở trang 1, "Thị lực sau kính" sang trang 2). Đúng chủ trương cho tràn trang nhưng nên cân nhắc `break-inside: avoid` cho khối tóm tắt ngắn.
3. **QR header (ca1/ca2):** QR SVG 30 mm sắc nét, đúng góc trên phải; nhưng chú thích trong cột 34 mm xuống 2–3 dòng ("Quét mã để xem bệnh án/đơn kính" và dòng hạn). Không mờ, chỉ hơi nhiều dòng.
4. **ca1-don-thuoc.pdf:** bảng 10 dòng bị ngắt sau dòng 8; dòng 9–10 sang trang 2 nhưng **không** xé dòng, `thead` lặp đúng. Chấp nhận được.

Không phát hiện lỗi font tiếng Việt, lề sai, hay QR mờ.

---

## Kết quả sau sửa — print-fix-003 (2026-12-06 16:29 UTC)

- Chạy lại cùng lệnh `npx tsx scripts/print-test/render.ts`, cùng `seed.ts`
  (KHÔNG đổi dữ liệu ca mẫu), ghi đè 9 HTML + 9 PDF.
- Máy vẫn **không có** `pdfinfo`/`pdftotext`; đếm trang/trích text bằng
  `pypdf 7.0.0` (cùng công cụ với bảng gốc bên trên).
- Thay đổi trong `src/core/printEngine`:
  - `.footer` bỏ khỏi danh sách `break-inside: avoid`, thêm
    `break-before: avoid` để nếu buộc ngắt trang thì footer kéo theo nội dung
    ngay trước (không còn trang 2 chỉ có chữ ký).
  - Đơn kính (`.glasses-rx`) thu gọn đệm: footer 16→8 px,
    `instructions`/`section` sát hơn, bảng lịch sử padding 5→3 px + cỡ 11,5 px
    (giữ nguyên khoảng ký 22 mm).
  - Chỉ khối “Khúc xạ (tóm tắt)” NGẮN (không Old/Objective/Subjective/CL,
    không lịch sử) mới có `break-inside: avoid`; section dài vẫn ngắt tự nhiên.

| File | Dung lượng | Số trang | Ghi chú |
| --- | ---: | ---: | --- |
| ca1-benh-an.pdf | 98.549 B | 2 | Toàn bộ “Khúc xạ (tóm tắt)” nằm gọn trang 2, không còn tách tiêu đề/Final Rx khỏi “Thị lực sau kính”. |
| ca1-don-kinh.pdf | 63.725 B | 1 | Vẫn 1 trang. |
| ca1-don-thuoc.pdf | 98.430 B | 2 | Giữ nguyên: dòng 9–10 + `thead` lặp + chữ ký + legal cùng trang 2. |
| ca2-benh-an.pdf | 101.323 B | 2 | Không đổi; khúc xạ đầy đủ + lịch sử vẫn tràn trang 2 đúng chủ trương. |
| ca2-don-kinh.pdf | 73.827 B | **1** | **Đã sửa**: bảng + lịch sử + hẹn + chữ ký + dòng legal vừa 1 trang. |
| ca2-don-thuoc.pdf | 72.336 B | 1 | Vẫn 1 trang. |
| ca3-benh-an.pdf | 85.427 B | 2 | Không đổi (portal). |
| ca3-don-kinh.pdf | 65.685 B | 1 | Vẫn 1 trang (portal, không QR). |
| ca3-don-thuoc.pdf | 64.553 B | 1 | Vẫn 1 trang (portal). |

### Kiểm chứng sau sửa

- Khổ từng PDF: 595,0 × 841,9 pt (A4); tiếng Việt trích đúng ở cả 9 file.
- `ca2-don-kinh.pdf` còn đúng 1 trang; trang cuối (trang 1) chứa chữ ký
  “Ngày 06 tháng 12 năm 2026 / BS CK1 / Ngô Hữu Thế” và dòng legal.
- `ca1-benh-an.pdf`: trang 2 bắt đầu bằng “Khúc xạ (tóm tắt)” và có đủ
  Final Rx + “Thị lực sau kính” + loại tròng + hướng dẫn.
- `ca1-don-thuoc.pdf`: trang 2 lặp `thead` (STT/Thuốc/…/Số lượng), có dòng
  9–10, lời dặn, hẹn tái khám, chữ ký và legal — chữ ký không bị xé khỏi bảng.
- QR: ca1/ca2 có 1 `<svg>` QR trong header; ca3 portal không có QR.
- Không phát sinh lỗi font tiếng Việt, lề, QR mờ hay chữ ký tách khỏi nội dung.

---

## Kết quả sau sửa — print-fix-004 (2026-12-06 16:51 UTC)

- Chạy lại đúng `npx tsx scripts/print-test/render.ts`, cùng `seed.ts` (KHÔNG
  đổi dữ liệu ca mẫu), ghi đè 9 HTML + 9 PDF.
- Thay đổi trong `src/core/printEngine`:
  - QR header clinic thu từ 30 mm → **22 mm** (`.head-qr svg`, `.qr svg`);
    đo lại trên PDF bằng PyMuPDF: **62,4 × 62,4 pt = 22,0 × 22,0 mm**.
  - Nhãn dưới QR đổi sang dạng ngắn **“QR hết hạn ngày DD/MM/YYYY”** bằng hàm
    riêng `formatPrintQrExpiryLabel`; `formatTokenExpiryText` (Dashboard/Portal)
    giữ nguyên. Portal không có QR SVG vẫn dùng dòng “Bản in từ Cổng tra cứu…”
    như cũ, không đổi.
  - Bệnh án (`MedicalRecordPrint`) co gọn: header/title/section/paragraph/table
    đệm và line-height; chữ chính **10,0 pt** (13,3 px); chẩn đoán gộp 1 dòng;
    tóm tắt đơn thuốc 2 cột + đường dùng ngắn (OD/OS/OU/PO); Hướng xử trí và
    Hẹn tái khám xếp 2 cột. **Không bỏ trường nào**, khoảng trống chữ ký giữ
    **22,1 mm**. Đơn kính/đơn thuốc không co layout (chỉ đổi QR/nhãn).

| File | Dung lượng | Số trang | Ghi chú |
| --- | ---: | ---: | --- |
| ca1-benh-an.pdf | 97.002 B | **1** | Từ 2 → 1 trang; đủ 10 dòng tóm tắt đơn thuốc + chữ ký. |
| ca1-don-kinh.pdf | 63.836 B | 1 | Vẫn 1 trang. |
| ca1-don-thuoc.pdf | 98.415 B | 2 | Giữ nguyên layout 10 dòng thuốc; trang 2 lặp `thead`, chữ ký + legal cùng trang. |
| ca2-benh-an.pdf | 98.912 B | **1** | Từ 2 → 1 trang; đủ 4 tầng khúc xạ + 3 lịch sử + lăng kính. |
| ca2-don-kinh.pdf | 73.793 B | 1 | Vẫn 1 trang. |
| ca2-don-thuoc.pdf | 72.427 B | 1 | Vẫn 1 trang. |
| ca3-benh-an.pdf | 83.501 B | **1** | Portal từ 2 → 1 trang; không QR/PII. |
| ca3-don-kinh.pdf | 65.685 B | 1 | Vẫn 1 trang. |
| ca3-don-thuoc.pdf | 64.553 B | 1 | Vẫn 1 trang. |

### Kiểm chứng sau sửa

- **QR decode** (PyMuPDF 2.2 render 300 dpi + zxing-cpp 3.2.1): cả **6 file có
  QR** decode được, đúng URL `https://pk.matcauvong.com/#/lookup?t=<token>`:
  ca1-benh-an, ca1-don-kinh, ca1-don-thuoc, ca2-benh-an, ca2-don-kinh,
  ca2-don-thuoc. Ba file ca3 portal không có QR (đúng thiết kế). **Chốt 22 mm**
  — không cần thử 24 mm.
- Nhãn mới có mặt trên cả 6 bản in clinic: “QR hết hạn ngày 05/01/2027”
  (ca1) / “QR hết hạn ngày 06/03/2027” (ca2); dạng dài “Link hết hạn sau N
  ngày…” **không còn dưới QR**. Ba bản portal ca3 giữ nguyên dòng
  “Bản in từ Cổng tra cứu — Link hết hạn sau 30 ngày (đến 05/01/2027)” theo
  yêu cầu không đổi Portal.
- 3 bệnh án: cả ba **1 trang**; chữ chính 10,0 pt; khoảng trống chữ ký 22,1 mm;
  đủ mục Lý do khám / Bệnh sử / Tiền sử / Thị lực / Nhãn áp / Khám lâm sàng /
  Chẩn đoán / Khúc xạ tóm tắt / Đơn thuốc tóm tắt / Hướng xử trí / Hẹn tái khám.
- Khổ A4 595,0 × 841,9 pt; tiếng Việt trích đúng; ca1-don-thuoc trang 2 vẫn
  lặp `thead`, chữ ký không tách khỏi bảng.
- Ca3 portal: không lộ SĐT/địa chỉ/CCCD/giám hộ/`internalDoctorNote`, không QR.

---

## Kết quả sau sửa — print-fix-005 (2026-12-06 17:11 UTC)

- Chạy lại đúng `npx tsx scripts/print-test/render.ts`, cùng `seed.ts` (KHÔNG
  đổi dữ liệu ca mẫu), ghi đè 9 HTML + 9 PDF.
- Máy vẫn **không có** `pdfinfo`/`pdftotext`; đếm trang/trích text bằng
  PyMuPDF 2.2 (cùng công cụ với các mục trước).
- Thay đổi trong `src/core/printEngine` (`qrBlock`, mode `portal`):
  dòng chân trang Portal từ “Bản in từ Cổng tra cứu — Link hết hạn sau N ngày
  (đến DD/MM/YYYY)” đổi sang dạng ngắn đồng nhất với nhãn dưới QR bản clinic:
  **“QR hết hạn ngày DD/MM/YYYY”**, ngày lấy động từ `expiresAt` của token
  (hàm `formatPrintQrExpiryLabel`). Không đổi logic hạn, Dashboard, bản clinic.
  Portal vẫn không vẽ QR.

| File | Dung lượng | Số trang | Ghi chú |
| --- | ---: | ---: | --- |
| ca1-benh-an.pdf | 97.002 B | 1 | Không đổi số trang (clinic). |
| ca1-don-kinh.pdf | 63.836 B | 1 | Không đổi số trang (clinic). |
| ca1-don-thuoc.pdf | 98.415 B | 2 | Giữ nguyên 2 trang (10 dòng thuốc). |
| ca2-benh-an.pdf | 98.912 B | 1 | Không đổi số trang (clinic). |
| ca2-don-kinh.pdf | 73.793 B | 1 | Không đổi số trang (clinic). |
| ca2-don-thuoc.pdf | 72.427 B | 1 | Không đổi số trang (clinic). |
| ca3-benh-an.pdf | 83.529 B | 1 | Portal; chân trang mới “QR hết hạn ngày 05/01/2027”. |
| ca3-don-kinh.pdf | 65.713 B | 1 | Portal; chân trang mới cùng ngày. |
| ca3-don-thuoc.pdf | 64.707 B | 1 | Portal; chân trang mới cùng ngày. |

### Kiểm chứng sau sửa

- Số trang **không đổi**: ca1 1/1/2, ca2 1/1/1, ca3 1/1/1 (PyMuPDF).
- Dạng dài cũ “Link hết hạn sau” = **0** trên cả 9 PDF và 9 HTML.
  “Bản in từ Cổng tra cứu” cũng = **0** trên 9 HTML.
- Wording mới có mặt ở **3 file ca3 (Portal)**: “QR hết hạn ngày 05/01/2027”
  (token ca3 TTL 30 ngày từ 06/12/2026). Ca1/ca2 giữ nhãn clinic như cũ
  (05/01/2027 và 06/03/2027).
- Ca3 portal vẫn không lộ SĐT/địa chỉ/CCCD/giám hộ/`internalDoctorNote`,
  không có `<svg>` QR.
- `npm run lint` 0 lỗi, `npm run typecheck` 0 lỗi, `npm run test:unit`
  **144/144 pass** (repo không có script `npm test`); Rules chờ CI.
