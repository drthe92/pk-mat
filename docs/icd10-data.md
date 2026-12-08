# Dữ liệu ICD-10 Việt Nam (TT 06/2026/TT-BYT)

## Nguồn

- **Văn bản:** Thông tư 06/2026/TT-BYT, ban hành 02/04/2026, hiệu lực 01/07/2026.
  Phụ lục "Danh mục mã bệnh theo ICD-10", bảng 29 cột, 15.844 mã.
- **Trang văn bản:** https://vanban.chinhphu.vn/?docid=217536&pageid=27160
- **Excel dùng để trích:** https://cdn.thuvienphapluat.vn/uploads/tintuc/2026/04/03/danh-muc-ma-benh-tat-excel.xlsx
  (`sha256 245786ee429a711572636dc2392261f90e8fb5b9727a50d3164195710f281357`, tải 08/12/2026)
- **PDF gốc đối chiếu:** https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/4/06-byt-kem.pdf
  (1.271 trang, dùng để kiểm tay; không dùng làm nguồn trích chính).

Văn bản pháp luật không thuộc đối tượng bảo hộ quyền tác giả (Luật SHTT, Điều 15).
Dữ liệu được trích nguyên văn tên tiếng Việt theo Thông tư, ghi rõ nguồn.

## Build

```sh
node scripts/build-icd10.mjs --source /tmp/opencode/icd10/icd10.xlsx
```

File Excel nguồn không commit (`.gitignore` bỏ `*.xlsx`). Script sinh:

| File | Nội dung |
| --- | --- |
| `src/data/icd10.json` | `chapters[]`, `blocks[]`, `codes[]`; 1 mã / 1 dòng |
| `src/data/icd10.meta.json` | version, sourceCircular, codeCount, builtAt, URL/ngày tải, sha256, flagBits |
| `src/data/icd10-eye-aliases.json` | 51 cụm từ đồng nghĩa bệnh mắt → mã ICD-10 |

Mỗi mã: `[code, nameVi, chapterIdx, blockIdx, flagBits]`.
`chapterIdx` trỏ `chapters[]` (I–XXII); `blockIdx` trỏ `blocks[]`
(`[mã khối, tên khối, chapterIdx]`).

### flagBits

| Bit | Tên | Cách xác định |
| ---: | --- | --- |
| 1 | `needsMoreSpecific` | tự suy: mã 3 ký tự và tồn tại mã `code.x` |
| 2 | `dagger` | ký tự `†` gắn trên mã nguồn |
| 4 | `asterisk` | ký tự `*` gắn trên mã nguồn |
| 8 | `notMainDiagnosis` | cột 24, chỉ bật khi ô cờ khớp 100% mã |
| 16 | `causeOfDeathOnly` | cột 27, chỉ bật khi ô cờ khớp 100% mã |
| 32 | `sexFemaleOnly` | cột 28, chỉ bật khi ô cờ khớp 100% mã |
| 64 | `sexMaleOnly` | cột 29, chỉ bật khi ô cờ khớp 100% mã |

`sexSpecific = sexFemaleOnly || sexMaleOnly`. Cột 25 (không khuyến khích dùng là
bệnh chính) và cột 26 (có mã cụ thể hơn) không đưa vào flagBits; cột 26 được thay
bằng suy luận `needsMoreSpecific`.

### Chuẩn hóa đã áp dụng

- Toàn bộ chuỗi về **NFC** (nguồn Excel có chữ NFD, ví dụ "không").
- Bỏ ký tự điều khiển, gộp khoảng trắng, trim.
- Một lỗi ô nguồn: `U13/9` → `U13.9` (tên và cột mã không dấu đều là U13.9).
- Hai khối có 2 biến thể tên trong nguồn; lấy biến thể xuất hiện nhiều nhất:
  `D80-D89` và `O10-O16`.
- Mã giữ dạng không dấu `†/*`; hai cờ tương ứng nằm trong `flagBits`.

## Kiểm chứng

- 15.844 mã duy nhất, 22 chương, 211 khối; chương VII đủ 11 khối
  (H00–H06 → H55–H59), 307 mã mắt.
- 100% mã khớp `^[A-Z][0-9]{2}(\.[0-9A-Z]{1,3})?$`; 0 tên rỗng; 0 ký tự điều khiển.
- `icd10.json`: 1,34 MB raw / 177,2 KB gzip.
- Cờ: needsMoreSpecific 1.630; dagger 111; asterisk 807; notMainDiagnosis 2.427;
  causeOfDeathOnly 12; sexFemaleOnly 933; sexMaleOnly 144.

### Đối chiếu tay với PDF gốc (45 mã, 100% khớp)

Đầu / giữa / cuối, dagger/asterisk, mã có cờ, và 20+ mã nhãn khoa phổ biến.
Cột "trang" là trang PDF gốc nơi mã và tên cùng xuất hiện.

| Mã | Trang | Mã | Trang | Mã | Trang |
| --- | ---: | --- | ---: | --- | ---: |
| A00 | 1 | A00.0 | 1 | A09 | 4 |
| A17 | 8 | A17.0 | 8 | A06.4 | 3 |
| B99 | 57 | D63 | 209 | D63.0 | 209 |
| H06.2 | 371 | H42 | 381 | H40.9 | 381 |
| H52.1 | 384 | I10 | 398 | J45.9 | 442 |
| M54.5 | 620 | N74 | 747 | O95 | 792 |
| A34 | 13 | C60 | 134 | U13.9 | 1258 |
| Z00 | 1205 | Z99.9 | 1255 | H00.0 | 369 |
| H00.1 | 369 | H01.0 | 369 | H02.4 | 370 |
| H04.1 | 370 | H10.9 | 372 | H11.0 | 372 |
| H16.0 | 373 | H20.9 | 375 | H25.9 | 376 |
| H26.9 | 376 | H33.0 | 378 | H35.3 | 380 |
| H36.0 | 380 | H43.1 | 381 | H47.2 | 382 |
| H50.9 | 384 | H53.0 | 385 | H54.0 | 386 |
| H57.1 | 387 | H49.9 | 383 | H30.9 | 377 |

Mã có cờ đã kiểm thêm trên PDF: A00 (không dùng bệnh chính + chỉ tử vong),
A34 (nữ), C60 (nam), N74 (nữ + asterisk), O95 (chỉ tử vong).
