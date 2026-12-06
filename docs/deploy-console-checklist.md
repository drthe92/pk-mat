# Deploy Console Checklist — pk.matcauvong.com

Project Firebase: **`pk-matcauvong-emr`** · Tài khoản: **matcauvongcom@gmail.com** · Gói **Spark $0**
Hosting duy nhất: **GitHub Pages** (repo `drthe92/pk-mat`) + đồng bộ tĩnh về dell5468. **KHÔNG dùng Firebase Hosting.**
Cập nhật: 2026-12-06 (pk-deploy-001/002).

> Trạng thái: OpenCode đã làm xong phần **repo** (`.firebaserc`, `public/CNAME`, `.github/workflows/deploy.yml`, `scripts/seed-staff.mjs`, docs). Các bước dưới đây cần **trình duyệt/credential Google** nên **chưa làm được trên máy OpenCode**. Không thử `firebase login`, không tạo key ở đây.
>
> Thứ tự bắt buộc: (a) → (b) → (c) → (d) → (e) → (f) → (g) → (h) → (i).
> Mẹo: làm (i) trước hoặc ngay sau (f) để lần deploy đầu không fail ở job `deploy` (job `build` vẫn chạy được trước đó).

---

## (a) Tạo Firestore Database — CHỜ CONSOLE

1. Mở <https://console.firebase.google.com/project/pk-matcauvong-emr/firestore>.
2. **Build → Firestore Database → Create database**.
3. Location: **`asia-southeast1` (Singapore)**.
4. Security rules: **Start in production mode** (deny-all; Rules thật sẽ deploy ở bước g).
5. Create. Chờ trạng thái database sẵn sàng.

## (b) Bật Authentication — CHỜ CONSOLE

1. **Build → Authentication → Get started**.
2. Tab **Sign-in method**:
   - Bật **Email/Password** (chỉ Email/Password, **KHÔNG** bật Email link / passwordless).
   - Bật **Anonymous** (khách đặt lịch).
   - **KHÔNG bật Google Sign-In** (chốt 6/12/2026: Email/Password thuần).
3. Không tạo user ở bước này (làm ở (h)).

## (c) Authorized domains — CHỜ CONSOLE

**Authentication → Settings → Authorized domains → Add domain**, thêm:

- `pk.matcauvong.com`
- `drthe92.github.io`

`localhost` đã có sẵn — giữ nguyên. (Domain Tailscale của dell5468 thêm sau nếu cần.)

## (d) Tạo Web App — CHỜ CONSOLE

1. ⚙️ **Project settings → Your apps → Add app → Web (`</>`)**.
2. App nickname: **`pk-mat-web`**.
3. **KHÔNG tick** “Also set up Firebase Hosting”.
4. Register app → copy **6 tham số** trong `firebaseConfig`:
   `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`.
5. Đối chiếu: `apiKey` dùng cho (e); 6 tham số dùng cho (f). Không dán vào repo.

## (e) Siết Browser API key — CHỜ CONSOLE

1. Mở <https://console.cloud.google.com/apis/credentials?project=pk-matcauvong-emr>.
2. Mở **Browser key** vừa sinh cho web app (`pk-mat-web`).
3. **Application restrictions → Websites (HTTP referrers)** — thêm đúng:
   - `https://pk.matcauvong.com/*`
   - `https://drthe92.github.io/*`
   - `http://localhost:*/*`
4. **Save**. (Tùy chọn: API restrictions chỉ `Identity Toolkit API`, `Cloud Firestore API`, `Token Service API` — chỉ làm khi chắc chắn, tránh khóa nhầm.)
5. Chờ 5–10 phút để restriction lan truyền trước khi test.

## (f) Nạp 7 secrets vào GitHub Actions — CHỜ CONSOLE

Repo `drthe92/pk-mat` → **Settings → Secrets and variables → Actions → New repository secret**. Tên phải khớp **chính xác** `.env.example`:

| Secret | Giá trị |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` ở (d) |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` ở (d) |
| `VITE_FIREBASE_PROJECT_ID` | `pk-matcauvong-emr` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` ở (d) |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` ở (d) |
| `VITE_FIREBASE_APP_ID` | `appId` ở (d) |
| `VITE_PUBLIC_ORIGIN` | `https://pk.matcauvong.com` |

> Khi chưa nạp, `.github/workflows/deploy.yml` vẫn **build pass** (client fallback `demo-api-key`) và deploy app shell; chỉ sau khi nạp đủ thì bản deploy mới nối được Firebase. Không cần sửa workflow.

## (g) Deploy Rules + Indexes — CHỜ CONSOLE/CLI

Trên máy có quyền (dell5468), trong thư mục repo:

```bash
firebase login                       # mở trình duyệt, đăng nhập matcauvongcom@gmail.com
firebase use pk-matcauvong-emr      # .firebaserc đã trỏ sẵn project này
firebase deploy --only firestore:rules,firestore:indexes
```

Kiểm chứng trên Console:

- **Firestore → Rules**: thời điểm publish mới nhất = vừa deploy.
- **Firestore → Indexes**: tất cả composite index chuyển **`Enabled`** (index mới có thể mất vài phút).

## (h) Tạo user staff + chạy seed — CHỜ CONSOLE + KEY TẠM

1. **Authentication → Users → Add user**: email staff thật + mật khẩu **≥16 ký tự** (user tự đặt, không ghi vào repo/docs).
2. Copy **UID** vừa tạo.
3. **Project settings → Service accounts → Generate new private key** → tải file JSON.
4. Đưa key ra **ngoài repo**, ví dụ `/tmp/opencode/pk-mat-service-account.json`, rồi `chmod 600`.
5. Chạy (một trong hai cách):

```bash
GOOGLE_APPLICATION_CREDENTIALS=/tmp/opencode/pk-mat-service-account.json \
  node scripts/seed-staff.mjs --uid "<UID>" --email "<email staff>" --name "<Họ tên>"
# hoặc:
node scripts/seed-staff.mjs --key /tmp/opencode/pk-mat-service-account.json \
  --uid "<UID>" --email "<email staff>" --name "<Họ tên>"
```

Script gắn claim `{staff:true, role:"owner"}`, ghi `staff_users/{uid}`, và chỉ seed `clinic_config/schedule` **khi doc chưa tồn tại** (không ghi đè). Chạy lại an toàn.

6. **XÓA KEY NGAY**:

```bash
rm -f /tmp/opencode/pk-mat-service-account.json
unset GOOGLE_APPLICATION_CREDENTIALS
```

7. Vào app: đăng nhập `/clinic` bằng email/password staff; nếu claim chưa nhận, đăng xuất → đăng nhập lại.

## (i) GitHub Pages + Custom domain — CHỜ GITHUB UI

Làm DNS trước theo `docs/deploy-dns.md`, sau đó:

1. Repo → **Settings → Pages → Build and deployment → Source = GitHub Actions**.
2. **Custom domain**: nhập `pk.matcauvong.com` → **Save**. (File `public/CNAME` đã có sẵn trong repo/build.)
3. Chờ **DNS check** chuyển xanh (thường 5–30 phút, tối đa 24h).
4. Bật **Enforce HTTPS** (chỉ bật khi DNS check xanh; chứng chỉ Let's Encrypt do GitHub cấp).
5. Kiểm tra: `https://pk.matcauvong.com/#/book` tải được, không lỗi chứng chỉ; Console 0 lỗi Firebase sau khi (f) xong.

---

## Tổng hợp trạng thái

| Bước | Nơi làm | Trạng thái |
|---|---|---|
| Repo: `.firebaserc`, `public/CNAME`, `deploy.yml`, `seed-staff.mjs`, docs | OpenCode | ✅ xong (commit deploy-001/002) |
| (a) Firestore DB | Firebase Console | ⏳ chờ console |
| (b) Auth Email/Password + Anonymous | Firebase Console | ⏳ chờ console |
| (c) Authorized domains | Firebase Console | ⏳ chờ console |
| (d) Web app `pk-mat-web` | Firebase Console | ⏳ chờ console |
| (e) HTTP referrers cho API key | Google Cloud Console | ⏳ chờ console |
| (f) 7 GitHub Secrets | GitHub Settings | ⏳ chờ console |
| (g) Deploy Rules + Indexes | CLI có credential | ⏳ chờ CLI |
| (h) User staff + seed script | Console + key tạm | ⏳ chờ console/key |
| (i) Pages source + custom domain | GitHub Settings + DNS | ⏳ chờ GitHub/DNS |

Vì sao chưa làm: máy OpenCode **không có credential Google**, không được phép `firebase login`/tạo service account key; các bước trên chỉ làm được từ trình duyệt hoặc máy của bác sĩ/Muse.
