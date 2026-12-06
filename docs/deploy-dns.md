# DNS — trỏ `pk.matcauvong.com` về GitHub Pages (Cloudflare)

Miền `matcauvong.com` đã quản lý tại **Cloudflare**. Chỉ thêm **một bản ghi CNAME**; **không** dùng Firebase Hosting.

## Thông số bản ghi

| Trường | Giá trị |
|---|---|
| Type | `CNAME` |
| Name (host) | `pk` |
| Target (content) | `drthe92.github.io` |
| Proxy status | **DNS only** — đám mây **xám** (TẮT proxy) |
| TTL | Auto |

Kết quả đúng: `pk.matcauvong.com` → `drthe92.github.io`.

## Các bước trên Cloudflare

1. Đăng nhập <https://dash.cloudflare.com> → chọn miền **`matcauvong.com`**.
2. Menu trái → **DNS → Records**.
3. Kiểm tra bảng: nếu đã có bản ghi nào tên `pk` (A, AAAA, CNAME cũ), **xóa/ sửa** trước — mỗi tên chỉ nên có một bản ghi `pk`.
4. Bấm **Add record**:
   - **Type**: `CNAME`
   - **Name**: `pk`
   - **Target**: `drthe92.github.io` (không thêm `https://`, không thêm dấu `/`)
   - **Proxy status**: bấm biểu tượng đám mây để chuyển sang **DNS only** (xám). Đây là bước quan trọng.
   - **TTL**: `Auto`
5. **Save**.
6. Không bật “Always Use HTTPS”/Redirect Rules cho hostname `pk` trong lúc GitHub đang cấp chứng chỉ; chỉ bật sau khi GitHub Pages báo HTTPS xanh (xem dưới).

## Vì sao phải “DNS only” (đám mây xám)

- GitHub Pages tự xin và gia hạn chứng chỉ **Let's Encrypt** cho `pk.matcauvong.com`; việc này cần DNS trỏ thẳng, không đi qua proxy Cloudflare.
- Bật proxy cam (orange cloud) dễ gây vòng lặp redirect, lỗi “too many redirects”, hoặc GitHub không xác minh được domain → không bật được **Enforce HTTPS**.

## Kiểm chứng DNS

Chờ 5–30 phút (tối đa 24h), rồi chạy trên máy bất kỳ:

```bash
dig pk.matcauvong.com CNAME +short
# mong đợi: drthe92.github.io.
```

Hoặc <https://dnschecker.org/#CNAME/pk.matcauvong.com> — phải thấy `drthe92.github.io` ở phần lớn vị trí.

## Sau khi DNS đã trỏ đúng

Quay lại **GitHub → repo `drthe92/pk-mat` → Settings → Pages**:

1. **Source** = **GitHub Actions**.
2. **Custom domain** = `pk.matcauvong.com` → Save → chờ **DNS check** xanh.
3. Chứng chỉ Let's Encrypt cấp xong (có thể 15–60 phút) → bật **Enforce HTTPS**.
4. Mở `https://pk.matcauvong.com/#/book` — ổ khóa hợp lệ, không cảnh báo chứng chỉ.

## Lỗi thường gặp

- **“Domain does not resolve to the GitHub Pages server”**: còn bản ghi `pk` khác, CNAME sai target, hoặc proxy còn bật (cam). Sửa về đúng bảng trên.
- **“Not secure” / chứng chỉ sai**: đang bật proxy cam hoặc vừa đổi DNS; tắt proxy, chờ rồi bấm “Check again” ở GitHub Pages.
- **Redirect vòng**: tắt “Always Use HTTPS”/Page Rule cho `pk` tạm thời đến khi GitHub báo HTTPS xanh.
- **Không ảnh hưởng miền chính**: bản ghi apex `matcauvong.com` và `www` giữ nguyên; chỉ thêm `pk`.
