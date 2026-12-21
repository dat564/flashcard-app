# TOEIC Recall — React Flashcards

Ứng dụng flashcard từ vựng TOEIC bằng React + Vite, dùng lặp lại ngắt quãng bằng thuật toán **FSRS** và active recall. Cài được như một PWA; đăng nhập để lưu tiến độ theo tài khoản (Supabase).

## Chạy ứng dụng
Yêu cầu Node.js 20+.

```bash
npm install
npm run dev
```
Tạo file `.env` (lấy ở Supabase → Project Settings → API; chỉ dùng khóa anon/public, **không** dùng service_role):
```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```
Lần đầu dựng Supabase: chạy trong SQL Editor theo đúng thứ tự `supabase/schema.sql` → `single-device.sql` → `cloud-storage.sql`.
Chạy lại hai file đầu thì phải chạy lại `cloud-storage.sql`, nếu không policy kiểm tra "đã được admin duyệt" sẽ bị mất.
Không cần tài khoản: đặt `VITE_AUTH_ENABLED=false`, tiến độ lưu trong `localStorage`.

Mở URL Vite in ra (thường là http://localhost:5173).

Build production:
```bash
npm run build
npm run preview
```

## Triển khai (GitHub Pages hoặc hosting tĩnh)
`vite.config.js` đặt `base: "./"` nên bản build chạy được ở mọi đường dẫn
(`user.github.io/ten-repo/`, thư mục con, tên miền riêng) mà không cần sửa cấu hình.

```bash
npm run deploy   # kiểm tra dữ liệu → chạy test → build → đẩy dist/ lên nhánh gh-pages
```

> Service worker chỉ hoạt động trên HTTPS (hoặc localhost) và chỉ đăng ký ở bản build.
> Khi sửa code mà muốn người dùng nhận bản mới ngay, đổi `VERSION` trong `public/sw.js`.

## Tính năng
- **Ưu tiên TOEIC**: mỗi từ có mức ưu tiên `p` (1 hay gặp trong đề · 2 hữu ích chung · 3 ít giá trị cho TOEIC như horse, spider) và chủ đề `t` (Văn phòng, Nhân sự, Tài chính, Marketing, Sản xuất, Du lịch, Dịch vụ, Pháp lý, Công nghệ, Cơ sở vật chất, Sự kiện, Từ vựng chung). Thứ tự học từ mới mặc định là **Ưu tiên TOEIC** (xen kẽ chủ đề). Gắn lại nhãn: `python scripts/tag_toeic.py`; thêm từ TOEIC: sửa `scripts/toeic-core.txt` rồi `python scripts/build_toeic_core.py && python scripts/tag_toeic.py`.
- **Từ mới học 2 bước**: lần đầu chỉ xem & nghe (không chấm), sau 5 thẻ tự kiểm tra lại, lúc đó mới tính vào lịch FSRS. Tắt được ở Thống kê → Kế hoạch thi TOEIC.
- **Kế hoạch thi TOEIC**: nhập ngày thi, app tính cần học bao nhiêu từ mới/ngày (chừa 7 ngày cuối để ôn) và hiện ở màn hình bắt đầu; một chạm để áp dụng.
- **Chế độ \"Điền câu\"** (cạnh Anh→Việt và Việt→Anh): hiện câu ví dụ với chỗ trống, bạn nhớ từ trong ngữ cảnh như Part 5.
- **Chế độ "Nghe → nghĩa"**: mặt trước chỉ phát âm thanh, không hiện chữ; lật thẻ mới thấy từ và nghĩa. Luôn phát tiếng kể cả khi tắt "tự đọc".
- **Gõ từ** (Việt→Anh và Điền câu): gõ đáp án, app chấm (bỏ qua hoa/thường, dấu câu, gạch nối; chấp nhận lỗi chính tả nhẹ nhưng không chấp nhận nhầm sang từ khác có trong kho) và đặt sẵn nút "Đã nhớ" / "Chưa nhớ" để Enter xác nhận; vẫn chọn lại được. Vuốt/lật thẻ như cũ vẫn dùng được, tắt bằng "Tắt gõ từ" dưới thẻ. Logic ở `src/lib/typing.js`.
- **Quiz Part 5**: câu sai kéo từ đó vào lịch ôn (giống Luyện thi); ưu tiên từ sắp quên / hay sai; đáp án nhiễu cùng họ từ (success/successful/successfully) để luyện đúng dạng từ.
- **Bản đồ chinh phục** (Thống kê): quả địa cầu xoay tự do bằng canvas (kéo theo mọi hướng, không bị khóa ở cực; tự xoay chậm; chạm vùng để xoay tới). 12 chủ đề TOEIC = 12 vùng đất, **diện tích tỉ lệ với số từ của chủ đề**, ngăn cách bằng biển, có đảo nhỏ và bờ biển tự nhiên. Phần đất đã chinh phục lan từ trung tâm ra bờ theo mức nhớ vững (stability FSRS ≥ 7 ngày = vững, ≥ 21 ngày = thuộc), 3 sao = đã chinh phục. Bản đồ dựng một lần từ số từ từng chủ đề (`src/lib/worldmap.js`), vẽ từng điểm ảnh (`src/lib/globeRender.js`). Test vẽ canvas thật (tùy chọn): `npm i --no-save @napi-rs/canvas`.
- Kho từ có bộ lọc theo chủ đề TOEIC.
- **Họ từ, cụm đi kèm, nhiều câu ví dụ**: mặt sau thẻ hiện họ từ (tự dựng từ kho: success / successful / successfully / succeed) và cụm hay đi kèm; câu ví dụ xoay vòng theo số lần đã nhớ (cũng dùng cho chế độ Điền câu). Dữ liệu bổ sung ở `src/data/enrich/*.json` (khóa theo từ: `{ "col": [...], "ex": [...] }`), hiện có ~90 từ TOEIC cốt lõi; bổ sung thêm bằng `python scripts/enrich_words.py --limit 100` (cần `pip install anthropic` và `ANTHROPIC_API_KEY`, đọc lướt kết quả trước khi commit).
- **Từ khó** (≥ 3 lần "Chưa nhớ"): mặt sau thẻ hiện thêm khung trợ giúp: các câu ví dụ khác, họ từ, cụm đi kèm và gợi ý cách nhớ.
- **Luyện thi → thẻ từ**: câu Part 5/6 làm sai thì các từ trong đáp án (đúng và đã chọn) được kéo vào lịch ôn: từ đã học được hẹn ôn từ hôm nay, từ chưa học lên đầu hàng từ mới (`settings.boostIds`). Logic ở `src/lib/examWords.js`.
- Bộ flashcard ~4.150 từ lấy từ `src/data/words/*.json` (có thể thêm nhiều file): ~3.500 từ phổ thông + ~650 **từ và cụm từ TOEIC cốt lõi** (`words-toeic-core.json`: invoice, refund, reimburse, itinerary, warranty, cụm động từ, từ vựng nghe Part 1–4, từ vựng đọc Part 7...).
- Học từ đến hạn + giới hạn từ mới mỗi ngày; chế độ luyện tập không đổi lịch ôn.
- Hai mức đánh giá: **Chưa nhớ / Đã nhớ** (vuốt trái/phải, phím ←/→ hoặc 1/2).
- Lịch ôn bằng **FSRS** (thư viện `ts-fsrs`, tham số mặc định): mỗi thẻ có độ bền (stability) và độ khó (difficulty); khoảng ôn tính theo ngày, tối đa 365 ngày.
  Chỉnh được **mức nhớ mục tiêu** 80–97% (mặc định 90%) ở Thống kê.
- **Tối ưu tham số FSRS theo từng người** (Thống kê → "Tối ưu FSRS theo bạn"): app ghi nhật ký từng lượt ôn thật, khi đủ dữ liệu (≥ 1000 lượt và ≥ 30 lần "Chưa nhớ" ở lượt ôn lại) có thể tinh chỉnh 21 tham số FSRS cho sát trí nhớ của bạn. Chạy trong Web Worker, có kiểm tra trên 20% thẻ chưa dùng để huấn luyện: chỉ đề nghị áp dụng khi dự đoán tốt hơn rõ rệt, và luôn quay về được tham số mặc định.
- **Chưa nhớ** → thẻ luôn quay lại vào ngày mai, và được **hỏi lại đúng 1 lần** sau 3 thẻ trong cùng phiên. Lượt hỏi lại không đổi lịch và không tính thêm vào thống kê.
- Thẻ đến hạn xếp theo xác suất nhớ thấp nhất trước. Thẻ cũ (lịch SM-2 của bản trước) tự chuyển sang FSRS khi ôn, không mất tiến độ.
- Thống kê có "độ nhớ ước tính" (trung bình xác suất nhớ của các từ đã học).
- Từ mới của kho chung học theo **mức độ phổ biến**: mặc định "Phổ biến trước" (Cơ bản → Trung cấp → Nâng cao, chia nhóm 0,5 Zipf; trong mỗi nhóm trộn ổn định để `abandon`/`abandoned` không đứng liền nhau). Đổi sang "Ngẫu nhiên" ở Thống kê. Danh sách riêng giữ thứ tự người dùng nhập.
- Mỗi từ có độ phổ biến `z` (Zipf, từ `wordfreq`, tiếng Anh nói chung, không riêng TOEIC) và mức Cơ bản (z ≥ 5,0), Trung cấp (4,4–5,0), Nâng cao (< 4,4). Hiện nhãn mức trong Kho từ (có bộ lọc), tiến độ theo mức trong Thống kê và số từ mới theo mức trên màn hình bắt đầu. Phổ biến không có nghĩa là dễ (ví dụ `piano`, `spider` ít gặp nhưng dễ hiểu).
- Phím tắt: Space lật thẻ, P phát âm, Z hoàn tác.
- Quiz điền từ vào câu (kiểu TOEIC Part 5).
- Âm thanh: file mp3 giọng người dựng sẵn (`public/audio`), dự phòng từ điển online rồi giọng trình duyệt. Mỗi lần đọc dùng phần tử `Audio` mới; file lỗi hoặc không phát được trong ~1,5 giây thì tự chuyển sang giọng trình duyệt. Mỗi lần bấm chỉ nghe **một** nguồn (mp3 hoặc giọng trình duyệt, không bao giờ cả hai); mp3 đến muộn sau khi đã chuyển giọng sẽ bị dừng.
- Danh sách từ riêng: nhập từ file `.docx`, `.csv`, `.tsv`, `.txt`.
- Thống kê, chuỗi ngày, heatmap, dự báo ôn tập; xuất/nhập tiến độ JSON (kèm nhật ký ôn) và nhắc sao lưu khi quá 7 ngày.
- Lưu trữ **theo tài khoản** trên Supabase (mỗi lần chấm chỉ ghi thẻ thay đổi); mất mạng giữa chừng thì tự gửi lại. Phần chưa gửi được (thẻ đổi, cài đặt/thống kê, lượt ôn mới, lượt hoàn tác) được giữ tạm trong IndexedDB trên máy (`src/lib/outbox.js`) và xóa ngay khi gửi xong; nếu đóng tab lúc mất mạng thì lần đăng nhập sau trên máy đó gộp lại với dữ liệu máy chủ (bản nào mới hơn thắng) rồi gửi tiếp. Mỗi tài khoản dùng trên một thiết bị tại một thời điểm, tài khoản mới cần admin duyệt.
- PWA: cài lên màn hình chính; giao diện, kho từ và audio đã nghe được lưu sẵn. **Mở app không chờ mạng**: từ lần thứ hai trên cùng máy, app dựng ngay từ bản tiến độ lưu trên máy rồi mới kiểm tra phiên, quyền duyệt, thiết bị và tải bản mới từ máy chủ ở nền (bản mới hơn thắng). Trong lúc chưa xác minh được, mọi thay đổi chỉ giữ trên máy, không ghi lên máy chủ. Lần đăng nhập đầu tiên trên một máy vẫn cần mạng.
- **Tổng kết sau mỗi phiên**: số thẻ nhớ, tách từ mới / thẻ ôn lại (kèm tỉ lệ nhớ lại), thời gian học thực (khoảng nghỉ trên 60 giây chỉ tính 60 giây), danh sách từ cần chú ý (bấm để nghe), kết quả của lượt hỏi lại, số thẻ đến hạn hôm nay/ngày mai, chuỗi ngày và tuần. Hiện cả khi kết thúc sớm (nếu đã chấm ít nhất một thẻ) và ở chế độ luyện tập (có ghi rõ không đổi lịch ôn).
- **Tỉ lệ nhớ thực tế** (Thống kê): trong các lượt ôn lại thẻ đã học, bạn nhớ được bao nhiêu % (7 ngày / 30 ngày / tất cả + biểu đồ 8 tuần), so với mức nhớ mục tiêu bằng khoảng tin cậy Wilson 95%; chỉ kết luận "thấp hơn / cao hơn" khi cả khoảng nằm hẳn một phía, và đề xuất mức mục tiêu mới (nút áp dụng) nếu thấp hơn. Nhật ký ôn có trường `n` (1 = học mới, 0 = ôn lại).
- **Nhắc học & mục tiêu tuần** (Thống kê → "Nhắc học & mục tiêu tuần"):
  - Thông báo nhắc mỗi ngày vào giờ bạn chọn, chỉ khi hôm nay **chưa học**; mỗi ngày nhắc tối đa một lần và chỉ trong 4 giờ sau giờ đã chọn (không qua nửa đêm).
  - Hoạt động khi app đang mở hoặc ở nền; ở trình duyệt có Periodic Background Sync (Chrome/Edge, app đã cài) service worker còn nhắc được cả khi đóng app, dựa trên một bản tóm tắt nhỏ lưu trên máy (giờ nhắc, ngày học gần nhất, số thẻ đến hạn theo ngày; tự xóa khi tắt nhắc hoặc đăng xuất) (giờ do trình duyệt quyết định nên có thể lệch). Không có máy chủ đẩy tin nên **không thể bảo đảm nhắc đúng giờ tuyệt đối khi app đã đóng**; iPhone/Safari không hỗ trợ cơ chế này.
  - **Lời nhắc qua lịch (.ics)**: sự kiện lặp mỗi ngày có chuông, chạy đúng giờ trên mọi thiết bị (kể cả iPhone). Đây là cách chắc nhất để nhắc khi đóng app.
  - Huy hiệu số thẻ đến hạn trên biểu tượng app (Badging API, nơi trình duyệt hỗ trợ).
  - **Mục tiêu tuần**: chọn học bao nhiêu ngày/tuần (1–7, mặc định 5; tuần tính từ thứ Hai). Dải 7 ngày hiện ở màn hình học và ở Thống kê, có chúc mừng khi đạt.
  - iPhone chỉ cho thông báo khi app đã thêm vào Màn hình chính.
- Giao diện sáng/tối, responsive desktop và mobile.

## Dữ liệu và âm thanh
Mỗi từ có dạng:
```json
{ "id": 1, "word": "abandon", "pos": "v.", "ipa": "/ə'bændən/",
  "example": "The company abandoned its plan.", "meaning": "bỏ, từ bỏ", "z": 4.02 }
```

| Lệnh | Tác dụng |
| --- | --- |
| `npm test` | Chạy bộ test (vitest): SRS, tối ưu FSRS (đối chiếu từng bước với ts-fsrs), lưu trữ (tài khoản và trình duyệt), service worker (cache âm thanh, nhắc học), phát âm, nhắc học và mục tiêu tuần, tổng kết phiên, tỉ lệ nhớ thực tế, quiz, thống kê, nhập file, phiên học |
| `python scripts/add_frequency.py` | Gắn/cập nhật độ phổ biến `z` cho từng từ (cần `pip install wordfreq`) |
| `npm run check` | Kiểm tra dữ liệu: thiếu từ/nghĩa/ví dụ, trùng id (lỗi làm `deploy` dừng); thiếu phiên âm/từ loại (cảnh báo) |
| `npm run check-audio` | Liệt kê từ chưa có file mp3 |
| `python gen_audio.py` | Tạo mp3 còn thiếu bằng `edge-tts` (`pip install edge-tts`) |
| `npm run prune-audio` | Xóa mp3 không còn từ nào dùng (thêm `-- --dry` để chỉ xem) |

`public_words_original.json` là bản dữ liệu gốc ban đầu, không được app sử dụng.

## Lưu ý về tiến độ học
Tiến độ lưu theo tài khoản trên Supabase (bảng `cards`, `reviews`, `user_kv`); trên máy (IndexedDB `toeic-outbox`) giữ bản đã được máy chủ xác nhận để mở app nhanh, cùng hàng chờ phần chưa gửi được. Bản trên máy bị xóa khi đăng xuất, bị thiết bị khác chiếm, bị hủy duyệt hoặc phiên hết hạn; hàng chờ chưa gửi thì vẫn giữ để lần đăng nhập sau gửi tiếp.
Nên dùng **Thống kê → Xuất tiến độ** để có file JSON dự phòng (chứa cả nhật ký ôn và tham số FSRS cá nhân). App nhắc khi quá 7 ngày chưa sao lưu.
Test không bao giờ gọi Supabase thật: `vite.config.js` xóa cấu hình trong `.env` khi chạy `npm test`.

## Hiệu năng
- Dữ liệu từ vựng được nạp lazy thành chunk riêng (`assets/words-*.js`), tách khỏi mã giao diện nên mỗi lần cập nhật code không bắt tải lại cả kho từ.
- Âm thanh chỉ tải khi nghe và được service worker lưu dần.

## Tài liệu
`PHUONG-PHAP-HOC.txt`: giải thích phương pháp học, thuật toán FSRS và cách dùng ứng dụng mỗi ngày.

## Việc có thể làm tiếp
- Tạo audio còn thiếu: `npm run check-audio` rồi `python gen_audio.py`.

## Luyện thi TOEIC (tab "Luyện thi")

Bộ máy câu hỏi dùng chung cho Part 1–7:

- **Luyện tập**: xem đáp án + giải thích ngay sau mỗi câu. **Thi thử**: chỉ chấm ở cuối. **Thi thử mini**: trộn các Part như đề thật.
- **Ôn câu sai**: câu sai được nhớ lại; làm đúng thì tự bỏ khỏi danh sách.
- **Bấm vào từ bất kỳ** trong đề để tra nghĩa (kho từ của app) và lưu vào danh sách "Từ trong đề thi" (tab Từ của tôi) kèm câu chứa từ làm ví dụ.
- **Phần nghe** (Part 1–4) đọc `transcript` bằng giọng của trình duyệt (hội thoại dùng 2 giọng khác nhau); đề có `audio` (URL file mp3) thì phát file.

### Thêm đề
- Đề dựng sẵn: thêm file `src/data/exam/<tên>.json` (tự được nạp).
- Đề của người dùng: tab Luyện thi → "Nhập đề của bạn" (.json hoặc .csv). Có nút tải file mẫu JSON/CSV. Đề nhập lưu theo tài khoản (bảng `user_kv`), có nút sao lưu/khôi phục.
- Định dạng JSON và quy tắc kiểm tra nằm ở đầu `src/lib/examSchema.js`. Mỗi "unit" = một đoạn văn / đoạn nghe / tranh kèm 1 hay nhiều câu; `answer` là `"A"`–`"F"` hoặc số tính từ 1. Part 6 dùng `[1]`, `[2]`… trong đoạn văn và `blank` trong câu hỏi.
- Lưu ý bản quyền: không đưa đề thi thật của ETS vào repo công khai.

Mã nguồn: `src/lib/exam*.js` (định dạng, lưu trữ, chấm điểm, âm thanh), `src/hooks/useExamData.js`, `src/components/exam/*`, `src/styles/exam.css`. Test: `tests/exam*.test.*`.
