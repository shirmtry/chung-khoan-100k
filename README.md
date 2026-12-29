# góp. — 100.000đ mỗi ngày

Dashboard theo dõi cổ phiếu bằng tiếng Việt, có bảng danh mục, biểu đồ tỷ trọng, so sánh vốn với giá trị hiện tại và sổ mua cộng dồn. Chỉ thêm một dòng cho mỗi lần mua.

**Mở bản web:** https://shirmtry.github.io/chung-khoan-100k/

![Dashboard Góp](assets/dashboard.png)

## Dùng trên máy để nhập và lưu dữ liệu

1. Mở thư mục `D:\CHUNG-KHOAN-100K`.
2. Chạy **`MO-DASHBOARD.bat`**. Trình duyệt mở tại `http://127.0.0.1:4173`.
3. Bấm **Thêm lần mua**, hoặc vào **Sổ giao dịch** và nhập dòng trống cuối bảng. Tổng tiền mua là số thực trả **đã gồm phí**. Ngân sách mặc định là 100.000đ cho một ngày mua mới; có thể sửa vốn nộp từng dòng.
4. Sửa ô **Giá mới nhất** trong bảng danh mục, nhấn Enter hoặc bấm ra ngoài để lưu. Đơn vị giá là **đồng / cổ phiếu**: nhập `31550`, không nhập `31.55`.
5. Bấm **Đồng bộ GitHub**. Dashboard sẽ commit ba file dữ liệu và đẩy lên repo; GitHub Pages cập nhật sau khi triển khai xong.

Cần Node.js 20 trở lên để chạy bản nhập liệu trên máy; không cần `npm install`. Đồng bộ dùng Git và tài khoản GitHub đã đăng nhập trên máy. Để lưu được dữ liệu, giữ cửa sổ chạy dashboard mở.

**Bản web công khai chỉ đọc dữ liệu.** Không chứa token và không có quyền ghi vào GitHub. Nút **Thêm dòng trên GitHub** mở trình sửa CSV để chủ repo chỉnh và commit trực tiếp. Sau đó bấm **Đọc lại** trên dashboard.

## Chỉ muốn thêm một dòng vào file

File **`data/giao-dich.csv`** có các cột:

```csv
ngay,ma,so_luong,tong_tien,von_nop,ghi_chu
```

Ví dụ cú pháp cho một lần mua mới (thay bằng dữ liệu thực tế):

```csv
2026-12-29,HPG,5,91500,100000,Mua tích lũy
```

- `ngay`: ngày mua theo dạng `YYYY-MM-DD`; ngày trống được hiểu là số dư đầu kỳ.
- `ma`: mã cổ phiếu, viết hoa. Mã cũ tự cộng dồn số lượng và tiền mua.
- `so_luong`: số cổ phiếu thực mua, là số nguyên dương.
- `tong_tien`: tổng tiền đã trả, gồm phí mua; nhập số nguyên đồng, không phân cách nghìn.
- `von_nop`: số vốn bổ sung cho lần này. Mặc định 100.000đ nếu để trống vào một ngày mua mới, 0đ nếu ngày đó đã có một dòng phía trên. Có thể chủ động nhập số khác hoặc 0.
- `ghi_chu`: tùy chọn. Nếu có dấu phẩy, đặt cả ghi chú trong ngoặc kép.

Nếu thêm mã chưa có, bổ sung một dòng vào **`data/gia.csv`**:

```csv
ma,gia,cap_nhat
FPT,100000,2026-12-29
```

Giá trên chỉ minh họa cú pháp, không phải báo giá. Thêm mã bằng giao diện sẽ có ô nhập giá, không cần sửa hai file.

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

- **Vốn thực mua** = tổng tiền mua đã gồm phí: 273.300đ.
- **Giá trị hiện tại** = tổng số lượng × giá nhập tay: 269.450đ.
- **Thực nhận dự tính** = giá trị hiện tại × (1 − tỷ lệ khấu trừ bán). Mặc định **0,20% để khớp bảng ban đầu**, có thể sửa trong Cài đặt; không tự khẳng định phí/thuế thực tế của tài khoản.
- **Lãi/lỗ ròng** = thực nhận dự tính − vốn thực mua: −4.389đ, tương đương −1,61%.
- **Tỷ trọng** = giá trị hiện tại từng mã / tổng giá trị hiện tại; không tính tiền còn theo ngân sách.
- **Còn theo ngân sách** = vốn nộp theo sổ − vốn thực mua: 26.700đ với giả định vốn đầu kỳ ở trên. Đây là số dư từ dữ liệu nhập, không đọc số dư công ty chứng khoán.

Tính từ số gốc rồi làm tròn đến đồng, trường hợp nửa đồng làm tròn ra xa số 0. Ví dụ lỗ HPG −432,5đ hiển thị −433đ. Tổng thực nhận hiển thị 268.911đ; cộng ba ô thực nhận đã làm tròn có thể chênh 1đ.

Giá do người dùng nhập; dashboard không lấy giá sàn, không tự mua cổ phiếu và không tạo lịch sử giá giả. Biểu đồ cột so sánh vốn với định giá hiện tại. Ngân sách 100.000đ áp dụng vào ngày có lần mua mới, không tự cộng vào những ngày chưa ghi giao dịch.

## File cần biết

| File | Mục đích |
| --- | --- |
| `data/giao-dich.csv` | Sổ mua; mỗi lần mua một dòng |
| `data/gia.csv` | Giá mới nhất nhập tay theo mã |
| `data/cai-dat.json` | Ngân sách, khấu trừ bán, tên và màu từng mã |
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

Kiểm thử bao gồm công thức theo bảng ban đầu, cộng dồn, CSV có dấu tiếng Việt, làm tròn số âm, lưu và sao lưu dữ liệu, xử lý hai lần lưu đồng thời và đồng bộ Git tới remote thử nghiệm. Số liệu kiểm thử cố định tách riêng khỏi sổ thật để thêm giao dịch không làm hỏng kiểm thử.
