# PK Mắt Cầu Vồng — Brief thiết kế hệ thống mới
Ngày: 2026-12-06 | Goal: goal_79913683e754 | Audit hệ cũ: `workspace/pk-mat/audit-2026-12-06.md`

## Mục tiêu
Thiết kế lại phần mềm PK mắt tương tự hệ cũ, nhưng kiến trúc khác — **dễ bảo trì, dễ thêm tính năng mới**.
Không viết lại big-bang trong lúc PK đang chạy. Hệ cũ Sheets+GAS+Blogger vẫn chạy cho tới khi hệ mới sẵn sàng cắt qua.

## Module phải có (giữ nguyên nghiệp vụ hệ cũ)
1. Đặt lịch — slot 30 phút, tối đa 3 BN/slot, T2–T6 18–21h, T7–CN 8–11h & 14–17h, đặt trước ≤7 ngày, lịch nghỉ.
2. Tiếp nhận — upsert bệnh nhân + tạo Encounter `in_progress`, giám hộ bắt buộc nếu <72 tháng tuổi.
3. Khám lâm sàng — CC, HPI, tiền sử, VA UC/CC, IOP, khám thực thể, chẩn đoán, kê đơn thuốc.
4. Khúc xạ — Old Rx / Objective / Final Rx, Lens_Type (`SV_Glasses`, `Bifocal`, `Progressive`, `Myopia_Control`, `SV_Contact`, `Progressive_Contact`, `Ortho_K`, `Other`), ADD, PD, Instructions.
5. Tra cứu — bệnh nhân tự xem lịch sử + PDF bệnh án / đơn kính qua `share_tokens`. Không dùng SĐT + năm sinh vĩnh viễn nữa.
6. Dashboard / hàng đợi — `in_progress` / `completed`, polling hoặc realtime.
7. In PDF — bệnh án, đơn kính, đơn thuốc, QR tra cứu có hạn.

## Ràng buộc kiến trúc (user chốt 6/12/2026)
- **Firebase làm cơ sở dữ liệu:** Firestore (+ Auth). Không dùng Sheets làm DB nữa.
- **Project Firebase: tạo mới riêng cho PK (user chốt 6/12/2026, chọn qua options).** Không dùng chung project của app.matcauvong.com — tách billing, tách quyền, tách dữ liệu bệnh nhân khỏi app vision-therapy.
- **Người dùng: 1 người làm 3 vai (user chốt 6/12/2026) — tiếp đón + bác sĩ + chuyên viên khúc xạ, thực tế bác sĩ chạy một mình.** Không cần phân quyền phức tạp nhiều nhân viên. Thiết kế cho single-operator: 1 tài khoản staff duy nhất, luồng làm việc liền mạch 1 người (tiếp nhận → khám → khúc xạ không cần chuyển ca / bàn giao), nhưng vẫn tách rõ quyền staff vs bệnh nhân tra cứu. Có thể thêm người sau này thì mới cần roles.
- **Offline: offline-tolerant, KHÔNG local-first (user nhất trí 6/12/2026).** Khám / kê đơn / khúc xạ offline được qua Firestore persistence + PWA, in PDF client-side; đặt lịch và tra cứu bệnh nhân chỉ chốt khi online (transaction slot chỉ chạy trên server, tránh double-booking); ghi offline có thể bị server reject khi sync nên cần UI chờ đồng bộ + retry; không đăng nhập mới được khi offline (token hết hạn).
- **Code chạy được ở 2 nơi, không cần backend server riêng:**
  - Máy Vostro nhà (dell5468) — serve file tĩnh (nginx / python http / docker static).
  - GitHub Pages — deploy file tĩnh từ repo.
  - Nghĩa là: frontend là **static SPA, build 1 lần, deploy mọi nơi**. Mọi logic server chỉ qua Firebase (Firestore Rules, Auth, Functions nếu thật cần cho PDF — ưu tiên in client-side / print-to-PDF trước, Functions chỉ khi không tránh được).
- **Miễn phí / mã nguồn mở, terminal-first.** Không phần mềm trả phí nếu có lựa chọn miễn phí.
- **Một codebase, một API client, một schema.** Không lặp lại `loadWaitingQueue / formatVA` ở 5 trang như hệ cũ. Không hard-code URL / secret trong HTML public.
- **Bảo mật theo thiết kế:** Auth + phân quyền (doctor/staff vs patient), Firestore Rules, token tra cứu có hạn, PDF không `ANYONE_WITH_LINK` vĩnh viễn, SĐT không lưu plaintext dưới tên `Phone_Hash`, VA `10/10` lưu dạng text an toàn (không để Sheets auto-format — Firestore không có lỗi này, nhưng vẫn validate kiểu string).
- **Concurrency:** đặt lịch phải transaction (Firestore transaction / distributed counter), không check-then-write như GAS cũ.
- **Dữ liệu cũ:** giữ Sheet cũ làm archive; migration 1 lần sang Firestore, giữ `Patient_ID` cũ làm khóa ngoài trong giai đoạn chuyển đổi. Quyết định migrate toàn bộ lịch sử hay chỉ bệnh nhân đang hoạt động — chờ user chốt ở bước thiết kế.

## Vai trò (đã chốt, theo AGENTS.md)
- **Muse = điều phối + cổng kiểm chứng.** Không sửa code/state trực tiếp.
- **agy (Antigravity CLI, dell5468, tài khoản duy nhất medtodate@gmail.com) = kiến trúc sư / reviewer khó tính.** Model: `claude-opus-5-5-high` hoặc Gemini Neon High. Chỉ review / plan, trả lời bằng text thuần, **không tạo artifact, không viết code**.
- **OpenCode (DeepSeek qua bridge) = người viết code duy nhất.** Chỉ viết sau khi user duyệt thiết kế. Không chạy song song với agy trên cùng repo (one-writer rule).
- Thứ tự: **Neon thiết kế → user duyệt → OpenCode implement → Muse kiểm chứng (build/test/live) → mới deploy.**

## Repo / deploy (đề xuất cho Neon phản biện, chưa chốt)
- Repo mới (tên đề xuất: `pk-mat-firebase` hoặc `cauvong-emr`), git, Vite + TypeScript + Firebase SDK modular. Hoặc vanilla TS nếu Neon chứng minh React là thừa cho quy mô này — cần lý do rõ ràng, không chọn framework theo thói quen.
- Deploy: GitHub Actions → GitHub Pages (public static) + đồng bộ cùng build lên dell5468 (rsync/scp, serve tĩnh). Firebase config qua env, không commit secret.
- Firestore collections (theo plan-neon-gap §7): `patients, appointments, encounters, refractions, prescriptions, medicines, share_tokens, staff_users, clinic_config/schedule, schedule_overrides, slot_counters`. Không có collection nhật ký thao tác riêng; truy vết bằng `createdAt/createdBy/updatedAt/updatedBy`.
- Chưa quyết, cần Neon trả lời: offline khi mất mạng làm tới đâu (Firestore offline persistence đủ không?), PDF làm client-side hay Function, tra cứu bệnh nhân dùng Anonymous Auth + custom token hay link ký hạn?

## Tiêu chí xong của bước thiết kế
- Tài liệu thiết kế 1 file: sơ đồ module, schema Firestore + Rules phác, luồng auth/phân quyền, luồng đặt lịch transaction, kế hoạch migration, kế hoạch cắt qua, rủi ro + phương án rollback.
- Không code, không sửa repo hệ cũ. Chỉ thiết kế để user duyệt.

## Quyết định chốt 8 ý (user chốt 6/12/2026, sau tư vấn tradeoff)
1. **Spark thuần** (100%, 0 Cloud Function, không gắn thẻ).
2. **Vá hẹp hệ cũ** (nửa buổi: sửa link `mcauvong`, modal trùng SĐT, `isClosed` sai cột; lỗi bảo mật chấp nhận rủi ro có ý thức nếu cắt qua trong 2 tuần, quá 2 tuần thì vá token).
3. **Migrate toàn bộ lịch sử** (trừ test đã loại — nhưng ý 8 chốt giữ cả, xem dưới).
4. **QR mặc định 30 ngày, xem lượt đó + lịch sử tóm tắt** (ngày, chẩn đoán, Final Rx các lần trước; đơn kính được chọn kéo dài tới 90 ngày khi in).
5. **Subdomain `pk.matcauvong.com`**.
6. **Khổ giấy A4 cho tất cả** (đỡ đảo giấy, đỡ mất thời gian; còn không gian bổ sung thông tin khám khúc xạ).
7. **Giữ cổng tra cứu ở Phase 1, bản tối thiểu** (chỉ đọc, không đăng nhập, token có hạn).
8. **Giữ cả khi migrate, kể cả bệnh nhân test** (8 BN / 10 encounter, gồm cả ca test trên bản thân và ca Examining dở — migrate hết, không loại).
