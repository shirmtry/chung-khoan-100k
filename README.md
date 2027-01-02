# góp. — 100.000đ mỗi ngày

Dashboard theo dõi cổ phiếu bằng tiếng Việt, có bảng danh mục, biểu đồ tỷ trọng, so sánh vốn với giá trị hiện tại và sổ mua cộng dồn. Chỉ thêm một dòng cho mỗi lần mua.

Đầu trang hiển thị **tổng số cổ phiếu, số mã và số cổ từng mã đang giữ**, kể cả khi chưa nhập tiền mua. Mỗi ô bảng giá cũng ghi số cổ đang giữ. Dùng **Ghi lần mua** sau khi lệnh đã khớp để cộng số lượng vào danh mục; trên bản công khai, liên kết mở sổ giao dịch trên GitHub. Số cổ được cộng từ sổ giao dịch đã ghi, chưa kết nối lịch sử mua tại công ty chứng khoán.

**Mở bản web:** https://shirmtry.github.io/chung-khoan-100k/

## Tính sức mua và chuyển tiền dư

Ngày **02/01/2027**, lưu **dự định mua thêm 100.000đ MBB** cho phiên dự kiến **04/01/2027**. Ngày ghi dự định và ngày phiên lưu trong `buyingPreview` của `data/cai-dat.json`, hiển thị ngay trên bảng sức mua. Đây là dự định để chủ danh mục tự đặt lệnh, chưa ghi thêm giao dịch; số MBB trong sổ vẫn là **5 CP**. Khoản 100.000đ không cộng thêm vốn nộp hoặc trừ ngân sách. Bảng bán tham khảo vẫn có thời điểm lấy **01/01/2027**, chưa phải giá lúc 09:00 của phiên 04/01/2027. Khi lệnh khớp, dùng **Ghi lần mua MBB** để nhập số cổ và tổng tiền thực trả.

Trang mặc định chọn **MBB** với **100.000đ** tính thử, phí mua giả định **0,08%**. Tra cứu lúc 09:55:19 ngày **01/01/2027** (giờ Việt Nam): VNDIRECT và VPS cùng trả giá khớp lô chẵn **17.000đ/CP**, VNDIRECT xác nhận phiên **31/12/2026**. Bảng bán lô lẻ VPS trả 105 CP ở **17.150đ/CP**: dự tính **5 MBB**, tiền cổ phiếu **85.750đ**, phí làm tròn **69đ**, tổng **85.819đ**, còn **14.181đ**. Dữ liệu và URL nguồn nằm trong [`data/mbb-2027-01-01.json`](data/mbb-2027-01-01.json).

Ngày **01/01/2027** sàn nghỉ Tết Dương lịch theo [lịch HNX](https://www.hnx.vn/vi-vn/chi-tiet-lich-nghi-gd-60024060.html); phiên kế tiếp **04/01/2027**. Đây là phép tính tham khảo từ bảng bán được lấy trong ngày nghỉ, chưa xác nhận giá hoặc khối lượng có thể khớp ở phiên sau. Snapshot VPS không trả ngày phiên. Mức phí tùy tài khoản, có thể sửa ngay trên web. Dữ liệu `buyingPreview` chỉ đặt mặc định tính thử, không tạo giao dịch hay trừ ngân sách kế hoạch HDG. Nếu bảng lô lẻ mất kết nối, kết quả MBB dùng bản lưu có ghi ngày giờ và trạng thái chưa lấy được bảng mới.

Chọn **MBB**, **HDG**, **LPB**, **HPG**, **CTG** hoặc **CMG** ở đầu trang. Mỗi ô hiển thị giá khớp lô chẵn để định giá danh mục và mức chào bán lô lẻ tốt nhất kèm khối lượng. Bấm **Làm mới giá** để cập nhật ngay. Bảng giá công khai lấy từ VPS và không cần đăng nhập MBS.

- **Tính thử** dùng tối đa ba mức chào bán trên [bảng lô lẻ HOSE của VPS](https://banggia.vps.com.vn/chung-khoan/lo-le-HOSE), giới hạn 99 cổ phiếu mỗi lệnh. Nhập giá thử để tính ở một mức giá, xóa ô để quay lại bảng bán. Khi không có bên bán hoặc nguồn lỗi, web để trống kết quả tự động. Tỷ lệ phí mặc định 0,08% là giả định theo [biểu phí MBS cho khách hàng giao dịch chủ động](https://www.mbs.com.vn/bieu-phi-giao-dich-chung-khoan-co-so/). Có thể đổi khi tính thử. Giá, khối lượng và phí thực tế có thể khác.
- **Kế hoạch đã lưu** dùng ngân sách riêng 200.000đ ngày 31/12/2026, đã bao gồm phần góp trong ngày. Lúc 10:44:25 giờ Việt Nam, bảng bán có 49 HDG ở 15.200đ. Kế hoạch 13 CP hết 197.600đ cộng khoảng 158đ phí, còn 2.242đ. Bảng giá mới và các thao tác tính thử không làm đổi khoản dự tính đã lưu trong `data/cai-dat.json`.
- **Tiền dư** cộng với 100.000đ mỗi ngày lịch từ ngày kế tiếp, kể cả cuối tuần và ngày lễ. Nếu không chi thêm, ngày 01/01/2027 có 102.242đ và phiên 04/01/2027 có 402.242đ. Lịch phiên kế tiếp áp dụng cho [lịch nghỉ giao dịch năm 2027](https://www.hnx.vn/vi-vn/chi-tiet-lich-nghi-gd-60024060.html). Ngày trên web tính theo giờ Việt Nam.
- **Ghi số đã khớp** trên máy để nhập số lượng và tổng tiền thực trả. Khi sổ có HDG đúng ngày, web thay khoản tạm tính bằng chi phí trong sổ, kể cả khi khớp nhiều lần. Các khoản mua và vốn nộp thêm từ ngày lập kế hoạch cũng được tính. Nếu còn thiếu chi phí của giao dịch từ mốc đó, số dư chờ bổ sung. Kế hoạch không tạo giao dịch, không cộng vào vốn đã nộp và không đọc số dư MBS. CMG và MBB hiện dùng vốn ước tính có nhãn để tính đủ tổng; có thể thay bằng tiền thực trả khi có lịch sử khớp lệnh.
- **Không khớp** trên máy để giữ toàn bộ ngân sách chưa chi cho ngày tiếp theo. Bấm **Dùng lại dự tính** nếu muốn khôi phục kế hoạch. Sau khi thay đổi trên máy, bấm **Đồng bộ GitHub** để cập nhật bản web. Nếu mã theo dõi chưa có giá mới từ VNDIRECT, web trên máy thử lấy thêm giá VPS để hiển thị.

Trên web công khai, giá danh mục tự lấy từ **VPS** mỗi 60 giây khi trang đang hiện **trong giờ giao dịch HOSE: 09:00–11:30 và 13:00–14:45 giờ Việt Nam**, bao gồm phiên ATC 14:30–14:45. Tạm dừng trước giờ mở cửa, nghỉ trưa, sau phiên, cuối tuần và ngày lễ theo lịch đã lưu. Nếu trang đang mở qua giờ đóng cửa, lấy thêm một lần để chốt giá rồi dừng. Mở trang ngoài giờ chỉ đọc giá đang lưu. Bản trên máy và lịch lưu GitHub lấy từ **VNDIRECT**. Nút **Lấy giá tự động / Làm mới giá** vẫn cập nhật ngay khi bấm. Giá có thể trễ; thời điểm lấy xuất hiện dưới tiêu đề bảng. VNDIRECT có ngày phiên; snapshot VPS không có ngày phiên nên để trống ngày này, không tự suy ra từ ngày lấy. Nếu nguồn lỗi, giữ giá lưu gần nhất.

GitHub Actions lấy từ VNDIRECT và tự lưu bảng giá **một lần lúc 14:50 giờ Việt Nam, thứ Hai–thứ Sáu**, bỏ qua ngày lễ theo lịch đã lưu. Chỉ triển khai lại khi bảng giá thay đổi. Lịch GitHub có thể chạy trễ. Có thể chạy ngay workflow **Tự cập nhật giá cổ phiếu** trong tab Actions; chạy thủ công vẫn lấy giá ngoài giờ. Dữ liệu nguồn dùng nghìn đồng, được đổi sang đồng / cổ phiếu trước khi lưu.

![Dashboard Góp](assets/dashboard.png)

## Dùng trên máy để nhập và lưu dữ liệu

1. Mở thư mục `D:\CHUNG-KHOAN-100K`.
2. Chạy **`MO-DASHBOARD.bat`**. Trình duyệt mở tại `http://127.0.0.1:4173`.
3. Bấm **Thêm lần mua**, hoặc vào **Sổ giao dịch** và nhập dòng trống cuối bảng. Tổng tiền mua là số thực trả **đã gồm phí**. Có thể để trống tiền mua và giá chưa biết để bổ sung sau.
4. Bấm **Chỉnh sửa giá** ở bảng danh mục, sửa giá từng mã rồi **Lưu bảng giá**. Cũng có thể sửa ô **Giá mới nhất** ngay trong bảng, nhấn Enter hoặc bấm ra ngoài để lưu. Đơn vị giá là **đồng / cổ phiếu**: nhập `31550`, không nhập `31.55`. Lưu giá sẽ tính lại giá trị, lãi/lỗ và tỷ trọng.
5. Bấm **Đồng bộ GitHub**. Dashboard sẽ commit ba file dữ liệu và đẩy lên repo; GitHub Pages cập nhật sau khi triển khai xong.

Cần Node.js 20 trở lên để chạy bản nhập liệu trên máy; không cần `npm install`. Đồng bộ dùng Git và tài khoản GitHub đã đăng nhập trên máy. Để lưu được dữ liệu, giữ cửa sổ chạy dashboard mở.

**Bản web công khai chỉ đọc dữ liệu.** Không chứa token và không có quyền ghi vào GitHub. Nút **Thêm dòng trên GitHub** mở trình sửa CSV để chủ repo chỉnh và commit trực tiếp. Sau đó bấm **Đọc lại** trên dashboard.
Giá thị trường vẫn tự làm mới trên trang công khai; việc lưu bảng giá vào repo do workflow thực hiện. Bản trên máy có thể lưu giá lấy được bằng API nội bộ. Tắt **Tự lấy giá thị trường** trong Cài đặt nếu muốn dùng riêng giá tự nhập.
Nút **Chỉnh sửa giá** trên bản công khai có liên kết **Sửa giá trên GitHub**, mở đúng file `data/gia.csv`.

Ngân sách tự cộng **100.000đ mỗi ngày từ 30/12/2026**, tính cả hôm nay, cuối tuần và ngày không mua. Đổi ngày bắt đầu và mức tiền trong **Cài đặt danh mục**. Ngày 30/12 có 100.000đ ngân sách mới; ngày 31/12 có tổng 200.000đ, cộng với vốn đầu kỳ và vốn nộp thêm trong sổ. Mở lại hoặc mua nhiều lần cùng ngày sẽ không cộng trùng. Ứng dụng đang mở tự cập nhật ngân sách khi sang ngày mới. Đây là kế hoạch ngân sách, không phải giao dịch nạp tiền vào tài khoản chứng khoán.

Đã ghi nhận **30/12/2026 mua 5 cổ phiếu CMG**. Theo yêu cầu điền đủ giá trị, vốn được **ước tính 86.069đ** từ giá đóng cửa VNDIRECT phiên 30/12/2026 là 17.200đ × 5 CP + 69đ phí giả định (0,08%). Đây là vốn tham khảo, chưa xác nhận giá khớp và phí thực trả.

Đã ghi nhận **5 MBB** theo số lượng chủ danh mục xác nhận ngày **01/01/2027**. Vốn **ước tính 85.068đ** từ giá đóng cửa VNDIRECT phiên tham khảo 31/12/2026 là 17.000đ × 5 CP + 68đ phí giả định (0,08%). Ngày mua chưa được cung cấp nên vẫn để trống; ngày phiên tham khảo không được dùng thay ngày khớp. Dòng này không cộng thêm vốn nộp.

Tổng vốn sau khi bổ sung hai khoản ước tính là **444.437đ**. Bảng, tổng vốn, lãi/lỗ và số dư ngân sách đều thể hiện có sử dụng ước tính. Nguồn, thời điểm tra và cách tính lưu trong [`data/gia-von-uoc-tinh-2027-01-01.json`](data/gia-von-uoc-tinh-2027-01-01.json). Khi nhập tiền mua thực tế trong **Sổ giao dịch**, bỏ chọn **Giá vốn ước tính**. Số ước tính được giữ cố định khi giá thị trường cập nhật.

## Chỉ muốn thêm một dòng vào file

File **`data/giao-dich.csv`** có các cột:

```csv
ngay,ma,so_luong,tong_tien,von_nop,ghi_chu,uoc_tinh
```

Ví dụ cú pháp cho một lần mua mới (thay bằng dữ liệu thực tế):

```csv
2026-12-30,HPG,5,91500,0,Mua tích lũy
```

- `ngay`: ngày mua theo dạng `YYYY-MM-DD`; ngày trống được hiểu là số dư đầu kỳ.
- `ma`: mã cổ phiếu, viết hoa. Mã cũ tự cộng dồn số lượng và tiền mua.
- `so_luong`: số cổ phiếu thực mua, là số nguyên dương.
- `tong_tien`: tổng tiền đã trả, gồm phí mua; nhập số nguyên đồng, không phân cách nghìn. Để trống nếu chưa biết, bổ sung sau; không nhập 0 để thay cho giá chưa biết.
- `von_nop`: vốn nộp thêm ngoài ngân sách tự cộng. Từ ngày bắt đầu kế hoạch, mặc định 0đ khi để trống để tránh tính hai lần 100.000đ mỗi ngày. Vốn đầu kỳ và vốn trước ngày bắt đầu vẫn được cộng riêng. Nếu cài đặt chưa có ngày bắt đầu, giữ cách cũ: mặc định 100.000đ cho ngày mua mới, 0đ cho các dòng cùng ngày tiếp theo.
- `ghi_chu`: tùy chọn. Nếu có dấu phẩy, đặt cả ghi chú trong ngoặc kép.
- `uoc_tinh`: `true` khi tiền mua là số ước tính; trống hoặc `false` khi dùng số thực nhập. CSV cũ không có cột này vẫn đọc được. Cờ ước tính được giữ khi lưu, đồng bộ và xuất/nhập CSV.

Nếu thêm mã chưa có, bổ sung một dòng vào **`data/gia.csv`**:

```csv
ma,gia,cap_nhat,nguon,lay_luc
FPT,100000,2026-12-29,,
```

Giá trên chỉ minh họa cú pháp, không phải báo giá. Thêm mã bằng giao diện sẽ có ô nhập giá, không cần sửa hai file.
Chưa biết giá thì giữ dòng mã và để trống cột `gia`, ví dụ `CMG,,,,`. Giá chưa biết không được tính thành 0đ. Cột `nguon` và `lay_luc` lưu nguồn và thời điểm lấy tự động; CSV cũ chỉ có ba cột vẫn đọc được.

Sau khi sửa file trên máy: bấm **Đọc lại** trong dashboard rồi **Đồng bộ GitHub**, hoặc chạy **`DONG-BO-GITHUB.bat`**. Nếu sửa trực tiếp trên GitHub, commit file là đủ để bản web triển khai lại.

CSV xuất có UTF-8 BOM để Excel đọc tiếng Việt. Dùng **Xuất CSV** trong Sổ giao dịch để lấy file có thể nhập lại. CSV danh mục là bảng tổng hợp và không dùng để nhập thay sổ. Có thể sửa CSV bằng VS Code hoặc Notepad; trong Excel chọn cột `ngay` là Text để giữ dạng `YYYY-MM-DD`.

## Dữ liệu và cách tính

Ba khoản đầu kỳ giữ nguyên dữ liệu chủ danh mục cung cấp:

| Mã | Số lượng | Tổng tiền mua + phí | Giá nhập tay |
| --- | ---: | ---: | ---: |
| LPB | 3 | 96.600đ | 31.550đ |
| HPG | 5 | 91.500đ | 18.250đ |
| CTG | 3 | 85.200đ | 27.850đ |

Các dòng này chưa có ngày mua và các mức giá ban đầu chưa có ngày báo giá. **Vốn nộp đầu kỳ tạm tính 3 × 100.000đ = 300.000đ theo kế hoạch**, chỉnh được bằng cách sửa từng dòng trong Sổ giao dịch. Đây là giả định ngân sách, không phải lịch sử nạp tiền đã được xác minh.

Các số dưới đây minh họa riêng ba khoản đầu kỳ. Danh mục hiện có thêm CMG và MBB; hai khoản này dùng vốn ước tính có nhãn như mô tả ở trên.

- **Vốn thực mua** = tổng tiền mua đã gồm phí: 273.300đ cho ba khoản đầu kỳ.
- **Giá trị hiện tại** = tổng số lượng × giá nhập tay: 269.450đ cho ba khoản đầu kỳ.
- **Thực nhận dự tính** = giá trị hiện tại × (1 − tỷ lệ khấu trừ bán). Mặc định **0,20% để khớp bảng ban đầu**, có thể sửa trong Cài đặt; không tự khẳng định phí/thuế thực tế của tài khoản.
- **Lãi/lỗ ròng** = thực nhận dự tính − vốn thực mua: −4.389đ, tương đương −1,61%.
- **Tỷ trọng** = giá trị hiện tại từng mã / tổng giá trị hiện tại; không tính tiền còn theo ngân sách.
- **Vốn theo kế hoạch** = vốn đầu kỳ và vốn nộp thêm trong sổ + số ngày từ ngày bắt đầu đến hôm nay × ngân sách mỗi ngày. Ngày 30/12/2026: 300.000đ + 100.000đ = 400.000đ.
- **Còn theo ngân sách** = vốn theo kế hoạch − vốn theo sổ. Khi có vốn ước tính, số dư cũng là tạm tính. Chỉ để **—** khi còn giao dịch thiếu tiền mua. Đây là số dư theo kế hoạch, không đọc số dư công ty chứng khoán.

Tính từ số gốc rồi làm tròn đến đồng, trường hợp nửa đồng làm tròn ra xa số 0. Ví dụ lỗ HPG −432,5đ hiển thị −433đ. Tổng thực nhận hiển thị 268.911đ; cộng ba ô thực nhận đã làm tròn có thể chênh 1đ.

Giá mới nhất lấy từ VPS trên web công khai và VNDIRECT cho bản lưu GitHub/bản trên máy, có thể trễ so với giao dịch thực tế. Dashboard không tự mua cổ phiếu và không dùng giá mới nhất để suy ra tiền mua trong quá khứ. Biểu đồ cột so sánh vốn với định giá hiện tại; phần chưa có dữ liệu được đánh dấu. Chưa đủ giá của các mã thì biểu đồ tỷ trọng chờ bổ sung. Ngân sách cộng theo ngày lịch, độc lập với số lần mua; tính từ ngày bắt đầu đã chọn, không tạo thêm dòng giao dịch. Đổi mức tiền mỗi ngày hoặc ngày bắt đầu sẽ tính lại toàn bộ phần ngân sách tự cộng; vốn nộp từng dòng trong sổ giữ nguyên.

## File cần biết

| File | Mục đích |
| --- | --- |
| `data/giao-dich.csv` | Sổ mua; mỗi lần mua một dòng |
| `data/gia.csv` | Giá mới nhất, ngày phiên, nguồn và thời điểm lấy theo mã |
| `scripts-update-prices.mjs` | Lấy giá VNDIRECT, chỉ cập nhật file giá |
| `.github/workflows/prices.yml` | Lịch tự lấy và commit giá trên GitHub |
| `.github/workflows/deploy.yml` | Kiểm thử và triển khai GitHub Pages |
| `data/cai-dat.json` | Ngân sách, khấu trừ bán, tên và màu từng mã |
| `lib/buying-power.mjs` | Dự tính mua lô lẻ, chuyển dư và tính phiên tiếp theo |
| `MO-DASHBOARD.bat` | Mở bản trên máy có quyền lưu |
| `DONG-BO-GITHUB.bat` | Commit và đẩy ba file dữ liệu lên GitHub |
| `.local/backups/` | Bản sao trước mỗi lần lưu; chỉ có trên máy, được Git bỏ qua |

Server chỉ lắng nghe tại `127.0.0.1`, kiểm tra nguồn yêu cầu ghi và phát hiện phiên dữ liệu cũ để tránh ghi đè khi mở nhiều tab. Đồng bộ không gộp các file khác đang được staged. Nếu dữ liệu trên GitHub xung đột với bản trên máy, rebase được hủy và bản commit trên máy được giữ lại để xử lý.

## Chạy và kiểm tra bằng terminal

```powershell
cd D:\CHUNG-KHOAN-100K
node server.mjs --open
```

```powershell
node --test tests/*.test.mjs
```

Lấy và lưu bảng giá trên máy: `npm run prices`.

Kiểm thử bao gồm công thức theo bảng ban đầu, ngân sách theo ngày lịch và năm nhuận, tránh cộng trùng, giao dịch chờ bổ sung giá/tiền mua, CSV có dấu tiếng Việt, làm tròn số âm, lưu và sao lưu dữ liệu, xử lý hai lần lưu đồng thời và đồng bộ Git tới remote thử nghiệm. Số liệu kiểm thử cố định tách riêng khỏi sổ thật để thêm giao dịch không làm hỏng kiểm thử.
