# APC Portal - Product Requirements Document

| Thuộc tính | Giá trị |
| --- | --- |
| Phiên bản | 1.7 |
| Trạng thái | Đã duyệt (22/12/2026) |
| Ngày cập nhật | 23/12/2026 |
| Sản phẩm | APC Portal |
| Đơn vị sở hữu | Câu lạc bộ Lập trình ứng dụng (APC) |
| Tài liệu nền tảng | [APC Portal - Project Charter](./00-project-charter.md) |

### Lịch sử phiên bản

| Phiên bản | Nội dung chính |
| --- | --- |
| 1.0 | Baseline PRD hoàn chỉnh gồm mục tiêu, 29 luồng, yêu cầu, dữ liệu, bảo mật, vận hành và tiêu chí nghiệm thu MVP |
| 1.1 | Liên kết baseline với giai đoạn local-first và tách cam kết production chưa được phê duyệt |
| 1.2 | Bỏ hạng mục Thành tích (PRT-02 và mục 7.7 đổi thành "Dự án và sản phẩm"); cập nhật PUB-05, ORG-04, BR-20, FLOW-18 và bảng thực thể |
| 1.3 | APC duyệt; cập nhật trạng thái triển khai |
| 1.4 | Chốt các điểm mâu thuẫn QĐ-1 đến QĐ-9 ([kế hoạch](./plan/README.md) mục 8): làm rõ MEM-02 đến MEM-04, MEM-11, ORG-04, NTF-01, SEC-05; `SiteSetting` lưu ngày kết thúc nhiệm kỳ; thêm mục 13.1 về phạm vi lần phát hành đầu |
| 1.5 | Trưởng dự án duyệt 22/12/2026: đăng nhập bằng email; Dự bị, chốt và báo kết quả tuyển; điểm danh bằng mã, khảo sát, giấy xác nhận; cuộc thi cỡ nhỏ; cựu thành viên; năm học, kế hoạch năm, đánh giá, bàn giao (mục 7.12); lấy lại trong 30 ngày; tự ẩn danh đơn quá 12 tháng; bản sao lưu cuối tháng giữ 3 tháng thay vì 12 |
| 1.6 | Ban Chủ nhiệm soạn và gửi thư cho từng nhóm (`NTF-08`); mục 14 sửa phạm vi email cho khớp |
| 1.7 | Thành tích trên trang cá nhân của thành viên (`MEM-18`): bạn ấy tự thêm, Ban Chủ nhiệm xác nhận |

> Trạng thái triển khai ngày 27/09/2026: đã có nền tảng local, trang chủ, router và database schema; các chức năng còn lại triển khai theo [docs/plan](./plan/README.md). Mọi yêu cầu VPS/staging/production là release gate, áp dụng khi dựng hạ tầng đã chốt tại [Kiến trúc mục 5](./06-architecture.md).

## 1. Mục đích tài liệu

Tài liệu này đặc tả yêu cầu sản phẩm cho phiên bản MVP của APC Portal. Đây là cơ sở để thiết kế user flow, wireframe, giao diện, kiến trúc hệ thống, Product Backlog, test case và tiêu chí phát hành production.

Mỗi yêu cầu chức năng có một mã định danh cố định. Mã này được sử dụng xuyên suốt trong thiết kế, issue, Pull Request và kiểm thử để bảo đảm khả năng truy vết.

## 2. Tổng quan sản phẩm

APC Portal là cổng thông tin chính thức và hệ thống vận hành nội bộ của APC. Sản phẩm gồm ba khu vực:

1. **Khu vực công khai:** giới thiệu APC, tin tức, sự kiện, dự án và tuyển thành viên.
2. **Khu vực thành viên:** hồ sơ cá nhân, thông báo, lịch hoạt động, đăng ký sự kiện và tài liệu nội bộ.
3. **Khu vực quản trị:** quản lý nội dung, tuyển thành viên, sự kiện, thành viên, phân quyền và nhật ký hoạt động.

Portal là nguồn dữ liệu chính thức của câu lạc bộ. Fanpage, email và các kênh khác được dùng để phân phối thông tin và dẫn người dùng về Portal.

## 3. Mục tiêu MVP

1. Tập trung thông tin công khai của APC tại một địa chỉ duy nhất.
2. Thực hiện trọn vẹn một đợt tuyển thành viên từ nhận đơn đến cấp tài khoản.
3. Quản lý danh sách thành viên, ban chuyên môn, vai trò và trạng thái hoạt động.
4. Tạo, công bố, đăng ký và điểm danh cho các hoạt động của câu lạc bộ.
5. Cung cấp tài liệu nội bộ theo đúng quyền truy cập.
6. Cho phép Ban Chủ nhiệm vận hành các nghiệp vụ thường xuyên mà không cần developer can thiệp.
7. Vận hành Portal trên VPS riêng, độc lập với hạ tầng UMTOJ.
8. Quản lý thông tin tổ chức, cơ cấu Ban chuyên môn và dữ liệu bàn giao qua các nhiệm kỳ.

## 4. Chỉ số thành công

| Mã | Chỉ số |
| --- | --- |
| KPI-01 | Ban Chủ nhiệm tạo và công bố một bài viết hoặc sự kiện trong không quá 10 phút |
| KPI-02 | Một đợt tuyển thành viên được thực hiện hoàn toàn trên Portal |
| KPI-03 | Ít nhất 80% thành viên đang hoạt động hoàn thiện hồ sơ trong tháng đầu áp dụng |
| KPI-04 | Ít nhất một hoạt động nội bộ được mở đăng ký và điểm danh trên Portal |
| KPI-05 | Thành viên truy cập được lịch, thông báo và tài liệu từ một tài khoản duy nhất |
| KPI-06 | Dữ liệu được khôi phục thành công từ bản backup trước lần phát hành production đầu tiên |

## 5. Nhóm người dùng

| Nhóm | Mô tả | Quyền chính |
| --- | --- | --- |
| Khách truy cập | Người chưa đăng nhập | Xem nội dung công khai |
| Sinh viên UMT | Người quan tâm đến APC | Xem hoạt động, sự kiện và gửi đơn ứng tuyển |
| Ứng viên | Người đã gửi đơn | Tra cứu trạng thái, trả lời kết quả hoặc rút đơn bằng email và mã hồ sơ |
| Thành viên | Thành viên APC được cấp tài khoản | Quản lý hồ sơ, đăng ký hoạt động và xem tài liệu được cấp quyền |
| Cựu thành viên | Thành viên đã ra trường, vẫn giữ tài khoản | Xem hồ sơ, hành trình, giấy, quyền riêng tư và bảo mật của chính mình |
| Ban chuyên môn | Thành viên quản lý một mảng hoạt động | Quản lý dữ liệu thuộc ban của mình; Trưởng ban Truyền thông đăng bài công khai và sửa website |
| Ban Chủ nhiệm | Đơn vị vận hành nghiệp vụ | Quản lý nội dung, tuyển thành viên, sự kiện, thành viên và quyền truy cập |
| Quản trị viên kỹ thuật | Người vận hành hệ thống | Quản lý cấu hình, phân quyền kỹ thuật, audit và triển khai |

Một người dùng có thể có nhiều vai trò nghiệp vụ, nhưng không được đồng thời mang `BOARD` và `TECH_ADMIN`. Quyền thực tế là tổng hợp các quyền hợp lệ được cấp cho tài khoản đang hoạt động.

## 6. Luồng nghiệp vụ

### 6.1. Danh mục luồng

| Mã | Nhóm | Luồng | Tác nhân chính | Kết quả |
| --- | --- | --- | --- | --- |
| FLOW-01 | Công khai | Truy cập trang chủ và điều hướng đến nội dung quan tâm | Khách truy cập | Người dùng đến đúng trang tin tức, sự kiện, dự án, tuyển thành viên hoặc UMTOJ |
| FLOW-02 | Công khai | Duyệt, tìm kiếm và xem chi tiết nội dung công khai | Khách truy cập | Nội dung đã công bố được tìm thấy và hiển thị đầy đủ |
| FLOW-03 | Tuyển thành viên | Xem đợt tuyển và điều kiện ứng tuyển | Sinh viên UMT | Sinh viên hiểu vị trí, thời hạn, yêu cầu và dữ liệu cần cung cấp |
| FLOW-04 | Tuyển thành viên | Gửi đơn ứng tuyển | Sinh viên UMT/Khách truy cập | Đơn hợp lệ được lưu, sinh mã hồ sơ, gửi xác nhận và người nộp trở thành ứng viên có thể tra cứu |
| FLOW-05 | Tuyển thành viên | Tra cứu trạng thái, trả lời kết quả hoặc rút đơn | Ứng viên | Ứng viên xem được trạng thái công khai, trả lời khi được nhận hoặc rút hồ sơ còn hiệu lực |
| FLOW-06 | Tuyển thành viên | Tạo, mở, đóng, mở lại và lưu trữ đợt tuyển | Ban Chủ nhiệm | Đợt tuyển thay đổi đúng trạng thái và thời gian nhận đơn |
| FLOW-07 | Tuyển thành viên | Sàng lọc, phỏng vấn, chốt và báo kết quả hồ sơ | Ban chuyên môn/Ban Chủ nhiệm | Hồ sơ có trạng thái, phiếu phỏng vấn, kết quả và ghi chú nội bộ đầy đủ |
| FLOW-08 | Tuyển thành viên | Chuyển ứng viên trúng tuyển thành thành viên | Ban Chủ nhiệm | Hồ sơ thành viên và tài khoản nội bộ được tạo từ đơn ứng tuyển |
| FLOW-09 | Xác thực | Đăng nhập lần đầu và đổi mật khẩu tạm thời | Người có tài khoản Chờ kích hoạt | Tài khoản được kích hoạt bằng mật khẩu mới của chính người dùng |
| FLOW-10 | Xác thực | Đăng nhập, duy trì phiên, đổi mật khẩu và đăng xuất | Người có tài khoản | Người dùng truy cập đúng khu vực và kết thúc phiên an toàn |
| FLOW-11 | Xác thực | Khóa, mở khóa hoặc đặt lại mật khẩu | Ban Chủ nhiệm/Quản trị viên kỹ thuật | Quyền truy cập tài khoản được kiểm soát và các phiên cũ bị vô hiệu hóa |
| FLOW-12 | Thành viên | Xem dashboard và cập nhật hồ sơ cá nhân | Thành viên | Thành viên xem thông tin liên quan và cập nhật các trường được phép |
| FLOW-13 | Thành viên | Quản lý hồ sơ, ban, vai trò và trạng thái thành viên | Ban chuyên môn/Ban Chủ nhiệm | Thông tin tổ chức và quyền của thành viên được cập nhật chính xác |
| FLOW-14 | Sự kiện | Xem, đăng ký hoặc hủy đăng ký sự kiện | Thành viên hoặc người tham gia hợp lệ | Danh sách đăng ký phản ánh đúng lựa chọn và điều kiện sự kiện |
| FLOW-15 | Sự kiện | Tạo, chỉnh sửa, công bố, hủy hoặc lưu trữ sự kiện | Người quản lý sự kiện | Sự kiện xuất hiện đúng phạm vi và trạng thái |
| FLOW-16 | Sự kiện | Xuất danh sách, điểm danh, khảo sát, cấp giấy và ghi lịch sử tham gia | Ban quản lý sự kiện, người tham gia | Kết quả tham gia được lưu vào hồ sơ thành viên; người có mặt có giấy xác nhận |
| FLOW-17 | Nội dung | Soạn, xem trước, công bố, gỡ và lưu trữ bài viết | Người quản lý nội dung | Nội dung xuất hiện hoặc được ẩn đúng trạng thái |
| FLOW-18 | Dự án | Tạo và công bố dự án hoặc sản phẩm | Ban chuyên môn/Ban Chủ nhiệm | Hồ sơ được chuẩn bị trong phạm vi ban và được Ban Chủ nhiệm công bố |
| FLOW-19 | Tài liệu | Tải lên, phân quyền, thay thế, tải xuống và lưu trữ tài liệu | Người quản lý tài liệu, thành viên | Tài liệu chỉ được truy cập bởi đúng đối tượng |
| FLOW-20 | Phân quyền | Gán hoặc thu hồi vai trò và quyền theo ban chuyên môn | Ban Chủ nhiệm/Quản trị viên kỹ thuật | Người dùng có đúng quyền cần thiết và không vượt phạm vi |
| FLOW-21 | Kiểm soát | Tra cứu audit log và điều tra thay đổi | Ban Chủ nhiệm/Quản trị viên kỹ thuật | Hành động quản trị được truy vết theo người, thời gian và đối tượng |
| FLOW-22 | Vận hành | Triển khai từ CI lên staging và production | Nhóm kỹ thuật | Phiên bản được triển khai bằng image cố định và vượt qua health check |
| FLOW-23 | Vận hành | Backup, restore và rollback khi có sự cố | Nhóm kỹ thuật | Dịch vụ và dữ liệu được khôi phục trong RPO/RTO đã quy định |
| FLOW-24 | Cấu hình | Quản lý thông tin câu lạc bộ và cơ cấu Ban chuyên môn | Ban Chủ nhiệm | Thông tin tổ chức và liên hệ hiển thị thống nhất trên Portal |
| FLOW-25 | Thành viên | Nhập và kích hoạt danh sách thành viên hiện hữu | Ban Chủ nhiệm | Thành viên hiện tại được tạo hồ sơ/tài khoản có kiểm soát |
| FLOW-26 | Thông báo | Gửi và theo dõi email giao dịch | Hệ thống, Ban chuyên môn/Ban Chủ nhiệm, Quản trị viên kỹ thuật | Email được gửi, retry và truy vết theo đúng phạm vi mà không làm sai dữ liệu nghiệp vụ |
| FLOW-27 | Bảo mật | Thiết lập và sử dụng xác thực hai bước cho tài khoản đặc quyền | Ban Chủ nhiệm, Quản trị viên kỹ thuật | Tài khoản đặc quyền chỉ hoạt động sau khi thiết lập TOTP |
| FLOW-28 | Dữ liệu | Xuất, chỉnh sửa, ẩn danh hoặc xóa dữ liệu cá nhân | Thành viên/Ban Chủ nhiệm/Quản trị viên kỹ thuật | Yêu cầu dữ liệu được tiếp nhận, quyết định và thực thi đúng quyền cùng chính sách lưu giữ |
| FLOW-29 | Vận hành | Theo dõi hệ thống và xử lý cảnh báo/sự cố | Quản trị viên kỹ thuật | Sự cố được phát hiện, giới hạn ảnh hưởng và ghi nhận đầy đủ |
| FLOW-30 | Sự kiện | Tổ chức cuộc thi lập trình cỡ nhỏ | Người quản lý sự kiện, Ban Chủ nhiệm, thí sinh | Thí sinh có điểm, kết quả được công bố và giấy được cấp |
| FLOW-31 | Năm học | Lập kế hoạch năm, sơ kết và đánh giá học kỳ | Ban Chủ nhiệm, Ban chuyên môn | Kế hoạch, số liệu và mức đánh giá của từng học kỳ được lưu |
| FLOW-32 | Năm học | Sang năm mới và bàn giao | Ban Chủ nhiệm, người nhận bàn giao | Năm cũ được khép, vai và việc đang dở có người nhận |

Các luồng từ `FLOW-01` đến `FLOW-32` phải được mô tả chi tiết trong tài liệu User Flow. Mỗi luồng bao gồm điểm bắt đầu, điều kiện trước, luồng chính, nhánh thay thế, trạng thái lỗi, điểm kết thúc và yêu cầu liên quan.

### 6.2. Luồng xuyên suốt: Tuyển và kích hoạt thành viên

1. Ban Chủ nhiệm tạo đợt tuyển và công bố biểu mẫu.
2. Sinh viên đọc thông tin, điền đơn và đồng ý với mục đích sử dụng dữ liệu.
3. Hệ thống tiếp nhận đơn, sinh mã hồ sơ và gửi thông tin xác nhận.
4. Người có quyền xét tuyển sàng lọc, hẹn phỏng vấn, ghi phiếu và ghi chú.
5. Ban Chủ nhiệm chốt Nhận, Dự bị hoặc Không nhận, rồi báo từng ứng viên.
6. Ứng viên tra cứu trạng thái bằng email và mã hồ sơ; người được nhận trả lời đồng ý hoặc từ chối trong hạn.
7. Khi ứng viên đồng ý, Ban Chủ nhiệm tạo hồ sơ thành viên và cấp tài khoản nội bộ.
8. Thành viên đăng nhập bằng email và mật khẩu tạm thời, rồi đổi mật khẩu ở lần đầu tiên.

### 6.3. Luồng xuyên suốt: Tổ chức sự kiện

1. Người có quyền tạo sự kiện, cấu hình thời gian, địa điểm, đối tượng và thời hạn đăng ký.
2. Sự kiện được công bố cho khu vực công khai hoặc khu vực thành viên.
3. Người dùng hợp lệ đăng ký hoặc hủy đăng ký trong thời hạn cho phép.
4. Ban quản lý sự kiện chuẩn bị việc và giấy tờ, xem danh sách, đóng đăng ký và điểm danh; người tham gia tự xác nhận có mặt bằng mã tại buổi.
5. Sau khi chốt điểm danh, kết quả tham gia được ghi vào lịch sử hoạt động và người có mặt có giấy xác nhận.

### 6.4. Luồng xuyên suốt: Xuất bản nội dung

1. Người có quyền tạo bài viết ở trạng thái bản nháp.
2. Nội dung được xem trước và kiểm tra trước khi công bố.
3. Ban Chủ nhiệm hoặc Trưởng ban Truyền thông đăng bài công khai; người soạn khác gửi duyệt. Bài đã đăng có thể gỡ hoặc lưu trữ.
4. Nội dung đã công bố xuất hiện đúng chuyên mục và đường dẫn công khai.

### 6.5. Luồng xuyên suốt: Quản lý vòng đời thành viên

1. Ban Chủ nhiệm tạo hoặc tiếp nhận hồ sơ từ kết quả tuyển thành viên.
2. Tài khoản được gán ban chuyên môn, vai trò và trạng thái.
3. Thành viên cập nhật các trường hồ sơ được phép chỉnh sửa.
4. Ban Chủ nhiệm điều chuyển ban, thay đổi vai trò, khóa tài khoản, cho tạm nghỉ, ra trường hoặc rời CLB.
5. Lịch sử thay đổi quan trọng được lưu trong audit log.

## 7. Yêu cầu chức năng

Mức **Bắt buộc** là điều kiện của lần phát hành đầu (mục 13). Mức **Nên có** đã được duyệt nhưng không chặn lần phát hành đầu.

### 7.1. Khu vực công khai

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| PUB-01 | Hiển thị trang chủ với giới thiệu ngắn, hoạt động nổi bật, sự kiện sắp tới, tin mới và liên kết đến UMTOJ | Bắt buộc |
| PUB-02 | Hiển thị trang giới thiệu gồm câu giới thiệu, số thành viên đang hoạt động, các Ban chuyên môn, một năm hoạt động và thông tin liên hệ | Bắt buộc |
| PUB-03 | Hiển thị danh sách và chi tiết tin tức, thông báo theo trạng thái đã công bố | Bắt buộc |
| PUB-04 | Hiển thị danh sách, chi tiết và lịch sự kiện công khai | Bắt buộc |
| PUB-05 | Hiển thị dự án và sản phẩm của APC theo thứ tự quản trị xếp, kèm tình trạng, chuyện dự án giải quyết và nhóm làm. Tên, ảnh và phần việc từng người chỉ hiện khi người đó còn đồng ý | Bắt buộc |
| PUB-06 | Hiển thị thông tin đợt tuyển đang mở và biểu mẫu ứng tuyển | Bắt buộc |
| PUB-07 | Cho phép tìm kiếm cơ bản theo tiêu đề trong tin tức, sự kiện và dự án | Bắt buộc |
| PUB-08 | Cung cấp trang lỗi 404 và trạng thái bảo trì rõ ràng | Bắt buộc |
| PUB-09 | Hiển thị Gương mặt APC gồm thành viên và cựu thành viên đã đồng ý công khai, và trang Các năm của câu lạc bộ | Nên có |
| PUB-10 | Có một trang "Xem lại đơn, vé" nhận mọi loại mã: đơn vào CLB, vé sự kiện và đăng ký thi | Nên có |

### 7.2. Tuyển thành viên

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| REC-01 | Ban Chủ nhiệm tạo, chỉnh sửa, mở, đóng, mở lại và lưu trữ đợt tuyển | Bắt buộc |
| REC-02 | Mỗi đợt tuyển có tiêu đề, mô tả, đối tượng, thời gian nhận đơn, các vị trí/ban tuyển dụng, chỉ tiêu và các mốc phỏng vấn, báo kết quả, hạn trả lời, buổi đầu tiên | Bắt buộc |
| REC-03 | Biểu mẫu thu thập họ tên, email sinh viên, mã số sinh viên, khóa, ngành, số Zalo, ban mong muốn và câu trả lời của đợt tuyển; ứng viên được chọn "Mình chưa rõ" ở ban mong muốn khi đợt cho phép. Email có đuôi `@st.umt.edu.vn` hoặc `@umt.edu.vn`. Không thu ngày sinh, giới tính, địa chỉ | Bắt buộc |
| REC-04 | Ứng viên phải đồng ý với mục đích thu thập và xử lý dữ liệu trước khi nộp đơn | Bắt buộc |
| REC-05 | Hệ thống kiểm tra trường bắt buộc, định dạng dữ liệu và ngăn một email hoặc mã số sinh viên nộp nhiều đơn trong cùng đợt, trừ khi nộp lại sau khi rút (`REC-13`) | Bắt buộc |
| REC-06 | Sau khi nộp thành công, hệ thống sinh mã hồ sơ duy nhất bằng bộ sinh ngẫu nhiên mật mã, không tuần tự/không thể dự đoán và gửi xác nhận đến email ứng viên | Bắt buộc |
| REC-07 | Ứng viên tra cứu trạng thái bằng email và mã hồ sơ mà không cần tài khoản thành viên | Bắt buộc |
| REC-08 | Trạng thái hồ sơ gồm: Mới, Đang xét, Mời phỏng vấn, Dự bị, Đã chấp nhận, Không chấp nhận và Đã rút | Bắt buộc |
| REC-09 | Người có quyền xét tuyển lọc hồ sơ theo đợt, trạng thái, ban đăng ký và từ khóa trong phạm vi của mình | Bắt buộc |
| REC-10 | Người có quyền xét tuyển ghi chú nội bộ; ghi chú không hiển thị cho ứng viên | Bắt buộc |
| REC-11 | Người có quyền xét tuyển xuất danh sách hồ sơ trong phạm vi của mình ra CSV | Bắt buộc |
| REC-12 | Hồ sơ được chấp nhận và đã trả lời đồng ý có thể chuyển thành hồ sơ thành viên mà không nhập lại dữ liệu | Bắt buộc |
| REC-13 | Ứng viên được rút hồ sơ trước khi có kết quả cuối cùng, kể cả khi đang Dự bị, bằng email và mã hồ sơ. Sau khi rút, ứng viên nộp lại được khi đợt còn nhận đơn: hệ thống dùng lại hồ sơ cũ, sinh mã hồ sơ mới và đưa về trạng thái Mới | Bắt buộc |
| REC-14 | Ban Chủ nhiệm cấu hình câu hỏi bổ sung theo đợt tuyển, hỏi chung hoặc hỏi riêng theo ban, với kiểu trả lời ngắn, trả lời dài, một lựa chọn, nhiều lựa chọn, thang điểm 1 đến 5 hoặc đường link; câu lựa chọn có thể cho ứng viên tự gõ ý khác | Bắt buộc |
| REC-15 | Sau khi đợt tuyển có hồ sơ, hệ thống không cho sửa kiểu hoặc xóa câu hỏi đã có câu trả lời; chỉ cho ẩn câu hỏi khỏi lượt nộp mới khi không làm sai dữ liệu cũ | Bắt buộc |
| REC-16 | Đợt tuyển có các trạng thái Bản nháp, Đang mở, Đã đóng và Lưu trữ; hệ thống tự đóng khi hết thời gian nhận đơn. Chỉ Ban Chủ nhiệm mở lại đợt đã đóng, bằng cách đặt hạn nhận đơn mới, có ghi audit log | Bắt buộc |
| REC-17 | Người có quyền xét tuyển hẹn phỏng vấn với giờ, hình thức, địa điểm hoặc đường dẫn và người phỏng vấn; đổi giờ được và ứng viên được báo lại. Người phỏng vấn là Ban Chủ nhiệm hoặc quản lý đúng ban, mỗi người ghi một phiếu; phiếu của người khác chỉ hiện sau khi đã lưu phiếu của mình | Bắt buộc |
| REC-18 | Ban Chủ nhiệm chốt Nhận, Dự bị hoặc Không nhận, sau đó báo từng ứng viên. Kết quả chưa báo vẫn đổi được và không hiện ở trang tra cứu. Ứng viên được nhận trả lời đồng ý hoặc từ chối trong hạn bằng email và mã hồ sơ, hoặc Ban Chủ nhiệm ghi hộ | Bắt buộc |
| REC-19 | Chỉ Ban Chủ nhiệm sửa kết quả đã báo, bắt buộc nhập lý do và ghi audit log; hồ sơ đã tạo tài khoản thì không sửa kết quả nữa | Nên có |
| REC-20 | Khi chưa có đợt mở, người quan tâm ghi tên và số Zalo, đồng ý để được nhắc khi mở đợt, và tự xóa tên được. Hệ thống xóa hẳn tên và số sau khi Ban Chủ nhiệm đã nhắn | Nên có |
| REC-21 | Ban Chủ nhiệm nhập đơn thu ở ngoài từ tệp CSV qua các bước ghép cột, xem trước và báo lỗi theo dòng; dòng không có lời đồng ý xử lý dữ liệu thì không nhập | Nên có |
| REC-22 | Người được chuyển trạng thái trung gian mời thẳng một bạn vào phỏng vấn bằng tên, số Zalo và ban; bạn ấy điền nốt đơn qua link riêng có thời hạn | Nên có |

### 7.3. Tài khoản và xác thực

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| AUTH-01 | Hệ thống không cho phép người dùng tự đăng ký tài khoản thành viên | Bắt buộc |
| AUTH-02 | Ban Chủ nhiệm tạo tài khoản với email duy nhất dùng để đăng nhập và gắn với một hồ sơ thành viên; người mới không có tên đăng nhập | Bắt buộc |
| AUTH-03 | Hệ thống sinh mật khẩu tạm thời và bắt buộc đổi mật khẩu trong lần đăng nhập đầu tiên | Bắt buộc |
| AUTH-04 | Thành viên đăng nhập bằng email và mật khẩu; tài khoản cũ vẫn đăng nhập được bằng tên đăng nhập đã cấp | Bắt buộc |
| AUTH-05 | Thành viên đổi mật khẩu sau khi nhập đúng mật khẩu hiện tại | Bắt buộc |
| AUTH-06 | Ban Chủ nhiệm đặt lại mật khẩu và khóa hoặc mở khóa tài khoản | Bắt buộc |
| AUTH-07 | Tài khoản có các trạng thái: Chờ kích hoạt, Đang hoạt động, Bị khóa và Ngừng hoạt động | Bắt buộc |
| AUTH-08 | Người dùng đăng xuất khỏi phiên hiện tại và tự đăng xuất các máy khác của mình; quản trị viên có thể vô hiệu hóa toàn bộ phiên của một tài khoản | Bắt buộc |
| AUTH-09 | Hệ thống không hiển thị hoặc gửi lại mật khẩu hiện tại dưới bất kỳ hình thức nào | Bắt buộc |
| AUTH-10 | Không có tự đăng ký. Quên mật khẩu: khi máy chủ gửi được email, thành viên tự xin link đặt lại mật khẩu, link dùng một lần trong 60 phút và không bỏ qua xác minh 2 bước; Ban Chủ nhiệm gửi được thư mời kèm link đặt mật khẩu cho tài khoản chưa vào lần nào, link dùng một lần trong 72 giờ; khi chưa gửi được email, trang Quên mật khẩu hướng dẫn liên hệ Ban Chủ nhiệm để được cấp lại mật khẩu tạm thời | Bắt buộc |
| AUTH-11 | Tài khoản `BOARD` và `TECH_ADMIN` phải thiết lập TOTP cùng mã khôi phục trước khi quyền đặc quyền có hiệu lực | Bắt buộc |
| AUTH-12 | Trước khi phát hành và trong suốt quá trình vận hành production phải duy trì tối thiểu hai tài khoản `BOARD` và hai tài khoản `TECH_ADMIN` đang hoạt động, do những người khác nhau nắm giữ; giai đoạn bootstrap trước production được phép tạm thời có một tài khoản mỗi vai trò | Bắt buộc |

### 7.4. Dashboard và hồ sơ thành viên

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| MEM-01 | Trang đầu sau đăng nhập là Bảng tin, có sự kiện sắp tới, sự kiện mình phụ trách, việc mình đang nhận và thẻ Bắt đầu cho người mới; thông báo mới nằm ở chuông | Bắt buộc |
| MEM-02 | Hồ sơ gồm họ tên, ảnh đại diện, ảnh bìa, email tài khoản, email liên hệ, số Zalo, mã số sinh viên, khoa, ngành, lớp, khóa, câu giới thiệu, phần kể về mình, link cá nhân, kỹ năng, lĩnh vực quan tâm, ban và vai trò | Bắt buộc |
| MEM-03 | Thành viên chỉnh sửa ảnh đại diện, ảnh bìa (trang công khai chỉ hiện khi đồng ý đăng ảnh), câu giới thiệu, phần kể về mình, tối đa 5 link cá nhân (trang công khai chỉ hiện khi đồng ý hiện cả hồ sơ), kỹ năng, lĩnh vực quan tâm, khoa, ngành, lớp, số Zalo và email liên hệ; email liên hệ là trường riêng, không thay email tài khoản dùng để đăng nhập và nhận email hệ thống | Bắt buộc |
| MEM-04 | Chỉ Ban Chủ nhiệm được sửa họ tên, mã số sinh viên, khóa, email tài khoản, ban, vai trò và trạng thái thành viên; thành viên gửi yêu cầu khi các trường này sai | Bắt buộc |
| MEM-05 | Thành viên xem lịch sử hoạt động và trạng thái tham gia của chính mình | Bắt buộc |
| MEM-06 | Danh sách thành viên nội bộ chỉ hiển thị thông tin phù hợp với quyền của người xem | Bắt buộc |
| MEM-07 | Danh sách quản trị hỗ trợ tìm kiếm, lọc theo ban/vai trò/trạng thái và phân trang | Bắt buộc |
| MEM-08 | Ban Chủ nhiệm nhập thành viên hiện hữu từ CSV hoặc bảng dán từ Excel bằng bước kiểm tra trước, báo lỗi theo dòng và chỉ ghi dữ liệu khi toàn bộ lô hợp lệ | Bắt buộc |
| MEM-09 | Ban Chủ nhiệm xuất danh sách thành viên theo phạm vi dữ liệu được phép; thao tác xuất được ghi audit log | Bắt buộc |
| MEM-10 | Danh bạ nội bộ mặc định hiển thị họ tên, ảnh đại diện, ảnh bìa (ở hồ sơ từng người), ban, vai trò, lớp, khóa, câu giới thiệu, kỹ năng, link cá nhân và dự án đã công khai; không hiển thị mã số sinh viên, email hoặc buổi đã tham gia. Số Zalo chỉ hiện khi chính chủ bật, mặc định tắt | Bắt buộc |
| MEM-11 | Trạng thái thành viên gồm Đang hoạt động, Tạm ngưng, Cựu thành viên và Ngừng tham gia; trạng thái thành viên độc lập với trạng thái đăng nhập của tài khoản, trừ khi chuyển Ngừng tham gia (rời CLB hoặc bị xóa tư cách): tài khoản chuyển Ngừng hoạt động, mọi phiên và vai trò quản lý, đặc quyền bị thu hồi (`RP-09`) | Bắt buộc |
| MEM-12 | Thành viên xem, cấp hoặc thu hồi sự đồng ý công khai tên, hình ảnh hay thông tin cá nhân theo từng mục đích/đối tượng, gồm cả việc dùng ảnh trên fanpage; chưa trả lời được coi là không đồng ý. Người quản lý nội dung chỉ xem trạng thái hiệu lực và không được đồng ý thay thành viên. Với cựu thành viên chưa từng có tài khoản, Ban Chủ nhiệm hỏi trực tiếp rồi ghi lại câu trả lời, ngày hỏi và người hỏi | Bắt buộc |
| MEM-13 | Cựu thành viên vẫn đăng nhập được và chỉ thấy hồ sơ, hành trình, giấy, quyền riêng tư và bảo mật của mình; không vào Bảng tin, danh bạ, tài liệu và ban | Nên có |
| MEM-14 | Ban Chủ nhiệm cho tạm nghỉ, ra trường, rời CLB hoặc xóa tư cách từ hồ sơ của thành viên, có lý do, ngày hiệu lực và người nhận lại việc đang giữ | Nên có |
| MEM-15 | Hệ thống gợi ý thành viên vắng nhiều buổi liền để hỏi thăm; quản lý ban xem trong phạm vi ban, Ban Chủ nhiệm ghi kết quả. Ghi chú về thành viên chỉ Ban Chủ nhiệm xem và ghi; API hồ sơ thành viên không trả ghi chú cho quản lý ban | Nên có |
| MEM-16 | Ban Chủ nhiệm giữ danh sách khách quen, diễn giả, đối tác và cựu thành viên, gộp được hai hồ sơ trùng; chỉ mời nộp đơn người đã đồng ý cho câu lạc bộ giữ liên hệ | Nên có |
| MEM-17 | Thành viên và cựu thành viên lấy giấy xác nhận thời gian và vai trò của chính mình, có mã kiểm tra công khai. Chỉ cấp khi hệ thống có ngày vào câu lạc bộ và lịch sử ban, vai trò theo năm của bạn ấy; thiếu dữ liệu thì nói rõ còn thiếu gì, không lấy ngày tạo tài khoản thay cho ngày vào | Nên có |
| MEM-18 | Trang công khai của thành viên đã đồng ý hiện hồ sơ có giải thưởng, dự án và buổi đã tổ chức theo năm học. Giải ở cuộc thi của câu lạc bộ, dự án và buổi do hệ thống tự lấy; giải khác thành viên tự thêm và chỉ hiện sau khi Ban Chủ nhiệm xác nhận, không ai tự xác nhận giải của mình. Thành viên ghim tối đa 3 mục và ẩn được từng mục; mục đang ẩn hoặc chưa xác nhận không để lại dấu vết trên web, link minh chứng chỉ chính chủ và Ban Chủ nhiệm thấy. Minh chứng cũng có thể là tối đa 5 ảnh tải lên, hoặc cả ảnh lẫn link, và không bắt buộc; ảnh chỉ chính chủ và Ban Chủ nhiệm xem được | Nên có |

### 7.5. Sự kiện và hoạt động

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| EVT-01 | Người có quyền tạo, chỉnh sửa, công bố, hủy và lưu trữ sự kiện | Bắt buộc |
| EVT-02 | Sự kiện có tiêu đề, mô tả, ảnh, loại, thời gian, địa điểm hoặc đường dẫn trực tuyến, ban quản lý, đầu mối liên hệ và trạng thái | Bắt buộc |
| EVT-03 | Sự kiện cấu hình được phạm vi công khai hoặc nội bộ, thời gian đăng ký, sức chứa và đối tượng tham gia | Bắt buộc |
| EVT-04 | Người dùng hợp lệ đăng ký và hủy đăng ký trong thời gian cho phép | Bắt buộc |
| EVT-05 | Hệ thống ngăn đăng ký trùng, đăng ký quá hạn hoặc vượt quá sức chứa | Bắt buộc |
| EVT-06 | Người có quyền quản lý sự kiện xem và xuất danh sách đăng ký ra CSV | Bắt buộc |
| EVT-07 | Người có quyền quản lý sự kiện ghi nhận Chưa điểm danh, Có mặt, Vắng có phép hoặc Vắng mặt; khi chốt, người chưa điểm danh chuyển thành Vắng mặt. Sự kiện không cần giữ chỗ chỉ ghi nhận người có điểm danh, không ghi vắng cho người khác | Bắt buộc |
| EVT-08 | Kết quả điểm danh được đồng bộ vào lịch sử hoạt động của thành viên | Bắt buộc |
| EVT-09 | Việc hủy sự kiện giữ lại dữ liệu đăng ký và hiển thị trạng thái hủy | Bắt buộc |
| EVT-10 | Sự kiện công khai có thể cho phép người ngoài APC đăng ký bằng họ tên, email, số Zalo (nếu có) và nơi đang học; mã số sinh viên và lớp chỉ hỏi khi khách là sinh viên UMT, khách trường khác ghi tên trường. Đăng ký sự kiện nhận mọi email. Hệ thống sinh mã đăng ký duy nhất bằng bộ sinh ngẫu nhiên mật mã, không tuần tự/không thể dự đoán | Bắt buộc |
| EVT-11 | Người đăng ký không có tài khoản được hủy đăng ký trong thời hạn bằng email và mã đăng ký | Bắt buộc |
| EVT-12 | Sự kiện có các trạng thái Bản nháp, Đã công bố, Đã hủy, Đã kết thúc và Lưu trữ; sự kiện đang hoãn vẫn ở trạng thái Đã công bố, có dấu Đang hoãn và không nhận đăng ký mới | Bắt buộc |
| EVT-13 | Đăng ký có trạng thái Đã đăng ký hoặc Đã hủy; điểm danh gồm Chưa điểm danh, Có mặt, Vắng có phép và Vắng mặt | Bắt buộc |
| EVT-14 | Người đăng ký sự kiện công khai phải đồng ý với mục đích xử lý dữ liệu; hệ thống lưu phiên bản nội dung đồng ý và thời điểm. Khi ghi tên hộ khách tại buổi, người ghi chỉ nhập họ tên và mã số sinh viên (nếu có), phải xác nhận bạn ấy đã đồng ý, và hệ thống lưu người ghi cùng thời điểm | Bắt buộc |
| EVT-15 | Người có quyền quản lý sự kiện đổi giờ, đổi địa điểm hoặc hoãn sự kiện đã công bố; hệ thống hiện giờ mới bên cạnh giờ cũ, gửi email báo giờ hoặc địa điểm mới cho người đang giữ chỗ và liệt kê khách chưa được báo | Nên có |
| EVT-16 | Sự kiện có một mã điểm danh 6 số dùng cho cả buổi; thành viên và khách của sự kiện công khai tự xác nhận có mặt bằng mã tại buổi. Mã dùng được từ 60 phút trước giờ bắt đầu, hết hiệu lực khi chốt điểm danh hoặc 12 giờ sau giờ kết thúc, tùy điều nào tới trước. Người chỉ nhập email không được thấy mã đăng ký | Nên có |
| EVT-17 | Sau khi chốt, thành viên báo được là có đến mà bị ghi vắng; quản lý ban thấy lời báo, Ban Chủ nhiệm quyết định và sửa | Nên có |
| EVT-18 | Người có mặt ở sự kiện công khai trả lời khảo sát ngắn, khách không cần tài khoản; câu trả lời ẩn danh, hệ thống chỉ ghi ai đã trả lời để không hỏi lại | Nên có |
| EVT-19 | Giấy xác nhận tham gia do CLB cấp tự có sau khi chốt điểm danh, chỉ cho người có mặt, và có mã để kiểm tra công khai. Giấy cho khách theo công tắc của từng sự kiện, mặc định tắt. Giấy ghi rõ do CLB cấp, không phải văn bản của nhà trường | Nên có |
| EVT-20 | Mỗi sự kiện có phần Chuẩn bị gồm việc cần làm, người lo, hạn, ban tổ chức, dự trù chi và giấy tờ với trường; người được giao đánh dấu xong việc của mình | Nên có |
| EVT-21 | Hỗ trợ cuộc thi lập trình cỡ nhỏ, thi cá nhân, có sơ loại và chung kết: nhận đăng ký, giữ tài khoản máy chấm, nhập điểm từ tệp và xếp hạng theo điểm rồi thời gian. Chỉ Ban Chủ nhiệm công bố kết quả, cấp giấy thi và giấy giải; việc chấm bài nằm ở UMTOJ | Nên có |
| EVT-22 | Trước giờ bắt đầu, thành viên báo bận kèm lý do chọn sẵn và lời nhắn nếu muốn, và rút lại được. Lý do không hỏi chuyện sức khỏe; trường hợp đó chọn Lý do khác. Người điểm danh sự kiện thấy lời báo; file xuất không có lý do và lời nhắn. Báo bận không tự thành Vắng có phép: người điểm danh quyết định, chưa đánh dấu thì khi chốt vẫn là Vắng mặt | Nên có |

### 7.6. Tin tức và thông báo

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| CMS-01 | Người có quyền tạo và chỉnh sửa bài viết với tiêu đề, tóm tắt, nội dung, ảnh đại diện, chuyên mục và tác giả | Bắt buộc |
| CMS-02 | Bài viết có các trạng thái Bản nháp, Đã công bố và Lưu trữ | Bắt buộc |
| CMS-03 | Người biên tập xem trước bài viết trước khi công bố | Bắt buộc |
| CMS-04 | Bài viết công khai có đường dẫn ổn định, tiêu đề trang và mô tả phục vụ chia sẻ, tìm kiếm | Bắt buộc |
| CMS-05 | Thông báo nội bộ chỉ hiển thị cho nhóm vai trò hoặc ban chuyên môn được chọn | Bắt buộc |
| CMS-06 | Thao tác công bố, gỡ hoặc lưu trữ nội dung được ghi vào audit log | Bắt buộc |
| CMS-07 | Ban Chủ nhiệm đăng mọi bài công khai; Trưởng ban Truyền thông tự đăng bài công khai của mình và của ban mình, không chờ duyệt; người soạn khác gửi duyệt để Ban Chủ nhiệm đăng hoặc trả lại | Bắt buộc |
| CMS-08 | Bài đã lưu trữ được đưa về Bản nháp trong 30 ngày kể từ ngày lưu trữ | Nên có |

### 7.7. Dự án và sản phẩm

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| PRT-01 | Người có quyền tạo và chỉnh sửa thông tin dự án/sản phẩm trong phạm vi của mình với tên, mô tả, tình trạng, hình ảnh, thành viên tham gia, công nghệ và liên kết; Ban Chủ nhiệm công bố | Bắt buộc |
| PRT-03 | Dự án và sản phẩm có trạng thái Ẩn hoặc Công khai | Bắt buộc |
| PRT-04 | Chỉ công khai tên, hình ảnh hoặc thông tin cá nhân của thành viên khi có sự đồng ý được lưu lại | Bắt buộc |
| PRT-05 | Mỗi dự án có phần Trong nhà gồm các mốc, người làm phần nào và nhật ký; người đang làm dự án và Ban Chủ nhiệm ghi nhật ký. Phần này không hiện ở khu vực công khai và không lưu mật khẩu | Nên có |

### 7.8. Tài liệu nội bộ

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| DOC-01 | Người có quyền tải lên, cập nhật thông tin và lưu trữ tài liệu | Bắt buộc |
| DOC-02 | Tài liệu có tên, mô tả, chuyên mục, tệp, người tải lên và thời gian cập nhật | Bắt buộc |
| DOC-03 | Quyền xem/tải tài liệu được giới hạn theo vai trò hoặc ban chuyên môn | Bắt buộc |
| DOC-04 | Hệ thống không cho phép truy cập tệp bằng đường dẫn trực tiếp khi người dùng không có quyền | Bắt buộc |
| DOC-05 | Hệ thống chấp nhận PDF, hình ảnh và định dạng văn phòng; không chấp nhận tệp thực thi | Bắt buộc |
| DOC-06 | Mỗi tệp có dung lượng tối đa 20 MB trong MVP | Bắt buộc |
| DOC-07 | Thao tác tải lên, thay thế và xóa tài liệu được ghi vào audit log | Bắt buộc |
| DOC-08 | Khi thay thế tệp, hệ thống tạo phiên bản mới, giữ lịch sử phiên bản và cho phép người có quyền tải phiên bản trước | Bắt buộc |
| DOC-09 | Tài liệu có trạng thái Đang sử dụng và Lưu trữ, có thể được khôi phục trong 30 ngày kể từ ngày lưu trữ; phiên bản tệp không có trạng thái công khai độc lập với tài liệu | Bắt buộc |

### 7.9. Phân quyền và quản trị

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| ADM-01 | Hệ thống áp dụng phân quyền theo vai trò và phạm vi ban chuyên môn | Bắt buộc |
| ADM-02 | Chỉ người có quyền quản lý tài khoản mới được tạo, khóa, đặt lại mật khẩu và thay đổi vai trò | Bắt buộc |
| ADM-03 | Giao diện quản trị chỉ hiển thị chức năng người dùng được phép thực hiện | Bắt buộc |
| ADM-04 | API kiểm tra quyền độc lập với việc ẩn/hiện chức năng trên giao diện | Bắt buộc |
| ADM-05 | Audit log lưu người thực hiện, hành động, đối tượng, thời gian và kết quả | Bắt buộc |
| ADM-06 | Audit log không thể bị chỉnh sửa hoặc xóa từ giao diện quản trị thông thường | Bắt buộc |
| ADM-07 | Quản trị viên tìm kiếm audit log theo người dùng, hành động, đối tượng và khoảng thời gian | Bắt buộc |
| ADM-08 | Bản ghi gán vai trò có các trạng thái Chờ kích hoạt, Đang hiệu lực, Hết hạn và Đã thu hồi; hệ thống cảnh báo `BOARD` và người giữ vai trò đặc quyền trước 30 ngày và 7 ngày khi quyền sắp hết hạn. Vai trò `BOARD` và `TECH_ADMIN` quá hạn mà chưa có người nhận thì vẫn Đang hiệu lực và được báo đỏ (`RP-03`) | Bắt buộc |

### 7.10. Thông tin tổ chức và cấu hình hiển thị

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| ORG-01 | Ban Chủ nhiệm quản lý tên, mô tả, sứ mệnh, thông tin liên hệ và liên kết chính thức của APC | Bắt buộc |
| ORG-02 | Ban Chủ nhiệm tạo, sửa, sắp xếp và lưu trữ Ban chuyên môn với tên, mô tả, đầu mối liên hệ, link mô tả công việc và link nhóm Zalo; link nhóm chỉ người trong ban thấy | Bắt buộc |
| ORG-03 | Không được lưu trữ một Ban chuyên môn còn thành viên hoạt động; thành viên phải được chuyển ban hoặc cập nhật trạng thái trước | Bắt buộc |
| ORG-04 | Ban Chủ nhiệm hoặc Trưởng ban Truyền thông chọn tin tức và sự kiện nổi bật trên trang chủ; Ban Chủ nhiệm xếp thứ tự dự án, trang chủ hiện ba dự án đầu; khối chưa được chọn hiển thị các mục mới nhất đang công khai. Sự kiện đã qua, tạm hoãn hoặc đã hủy tự nhường chỗ cho sự kiện sắp tới gần nhất | Bắt buộc |
| ORG-05 | Thay đổi thông tin liên hệ, cơ cấu và nội dung nổi bật được ghi audit log | Bắt buộc |
| ORG-06 | Ban chuyên môn có trạng thái Đang hoạt động hoặc Lưu trữ; ban lưu trữ không nhận thành viên, sự kiện hoặc tài liệu mới | Bắt buộc |
| ORG-07 | Ban Chủ nhiệm và Trưởng ban Truyền thông sửa các trang của website công khai trên bản nháp, xem như khách, đưa lên web và dùng lại bản trước | Nên có |

### 7.11. Email giao dịch

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| NTF-01 | Hệ thống gửi email giao dịch cho xác nhận ứng tuyển, lịch hẹn và đổi giờ phỏng vấn, kết quả tuyển đã báo (Đã chấp nhận, Dự bị, Không chấp nhận), hồ sơ Đã rút, đăng ký/hủy sự kiện, sự kiện đổi giờ hoặc địa điểm, sự kiện bị hủy, nhắc thí sinh trước ngày thi một ngày, vai trò đặc quyền sắp hết hạn và cảnh báo vận hành | Bắt buộc |
| NTF-02 | Email được đưa vào hàng đợi, có trạng thái Chờ gửi, Đang gửi, Chờ thử lại, Đã gửi hoặc Gửi lỗi; việc thử lại có giới hạn và thời điểm chạy kế tiếp | Bắt buộc |
| NTF-03 | Lỗi gửi email không rollback giao dịch nghiệp vụ đã thành công; hệ thống hiển thị kết quả nghiệp vụ và ghi nhận email cần gửi lại | Bắt buộc |
| NTF-04 | Quản lý Ban chuyên môn xem trạng thái email nghiệp vụ trong phạm vi ban, Ban Chủ nhiệm xem toàn bộ; Quản trị viên kỹ thuật xem lỗi nhà cung cấp mà không đọc nội dung nhạy cảm không cần thiết | Bắt buộc |
| NTF-05 | Hệ thống không gửi mật khẩu tạm thời, mã khôi phục TOTP hoặc secrets vận hành qua email | Bắt buộc |
| NTF-06 | Ban Chủ nhiệm sửa lời mẫu dùng chung cho email và tin Zalo, xem trước, gửi thử và về lời gốc; mẫu mật khẩu tạm thời chỉ dùng cho tin Zalo nhắn riêng | Nên có |
| NTF-07 | Khi nhắn Zalo, hệ thống soạn sẵn tin, chép tin rồi mở khung chat theo số; người bấm tự gửi. Người ngoài không có số Zalo thì dùng email | Nên có |
| NTF-08 | Ban Chủ nhiệm soạn và gửi thư cho từng nhóm: thành viên (cả CLB, trưởng ban, Ban Chủ nhiệm, theo ban), người nộp đơn của một đợt tuyển, người giữ chỗ của một sự kiện; xem trước danh sách và gửi thử trước khi gửi; mỗi lần tối đa 500 người, thư đã gửi không sửa được | Nên có |

### 7.12. Năm học, kế hoạch và bàn giao

| Mã | Yêu cầu | Mức ưu tiên |
| --- | --- | --- |
| YEAR-01 | Danh sách thành viên, sự kiện, bài viết, tài liệu và số liệu lọc được theo năm học (`BR-22`) | Nên có |
| YEAR-02 | Kế hoạch năm gồm việc theo tháng, người phụ trách và tình trạng, chép được từ năm trước; Ban Chủ nhiệm sửa, quản lý ban xem | Nên có |
| YEAR-03 | Ban Chủ nhiệm xem sơ kết học kỳ và cả năm gồm số hệ thống đếm được và phần tự nhập, rồi chép thành báo cáo | Nên có |
| YEAR-04 | Đánh giá thành viên theo học kỳ với ba mức Tích cực, Đều đặn, Ít tham gia; quản lý ban chọn mức cho ban mình, Ban Chủ nhiệm chốt. Hệ thống không tự xếp loại và không hiện mức này ở khu vực thành viên | Nên có |
| YEAR-05 | Ban Chủ nhiệm xem lại từng năm, nhập năm cũ từ tệp và khép năm; năm đã khép chỉ để xem, mở lại phải có lý do | Nên có |
| YEAR-06 | Bàn giao nhiệm kỳ gồm vai trò, việc đang dở và đồ chung; mỗi mục hoàn tất khi người nhận xác nhận | Nên có |
| YEAR-07 | Ban Chủ nhiệm giữ danh sách đồ và tài khoản dùng chung với người giữ, người dự phòng và ngày hết hạn; không lưu mật khẩu | Nên có |
| YEAR-08 | Ban Chủ nhiệm ghi sổ thu chi theo năm học: mỗi khoản có loại, số tiền, ngày, sự kiện liên quan và ảnh hóa đơn; xem tổng, quyết toán từng sự kiện so với dự trù và tải về. Khoản chi thiếu ảnh được tô nổi; khoản đã bỏ không tính vào tổng nhưng vẫn lưu và có nhật ký. Tiền còn lại của năm trước tự chuyển sang năm sau. Ngày thuộc năm học chưa có trên Portal thì không nhận. Năm đã khép thì sổ của năm đó chỉ để xem (`YEAR-05`) | Nên có |

## 8. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Trong vận hành thông thường, chỉ người mang vai trò `BOARD` đại diện Ban Chủ nhiệm mới được tạo và cấp tài khoản thành viên; ngoại lệ duy nhất là lệnh bootstrap dùng một lần để tạo `BOARD` và `TECH_ADMIN` đầu tiên theo mục 11 |
| BR-02 | Mỗi hồ sơ thành viên chỉ gắn với một tài khoản; mỗi email tài khoản là duy nhất |
| BR-03 | Tài khoản bị khóa hoặc ngừng hoạt động không được tạo phiên đăng nhập mới |
| BR-04 | Mật khẩu tạm thời hết hiệu lực sau 72 giờ; Ban Chủ nhiệm cấp lại khi hết hạn |
| BR-05 | Mỗi email hoặc mã số sinh viên chỉ có một hồ sơ trong cùng một đợt tuyển; nộp lại sau khi rút dùng lại chính hồ sơ đó |
| BR-06 | Chỉ hồ sơ ở trạng thái Đã chấp nhận và đã trả lời đồng ý mới được chuyển thành thành viên |
| BR-07 | Ghi chú xét tuyển là dữ liệu nội bộ và không hiển thị cho ứng viên |
| BR-08 | Chỉ sự kiện ở trạng thái Đã công bố, không đang hoãn và còn hạn mới nhận đăng ký |
| BR-09 | Chỉ người đăng ký sự kiện hoặc người quản lý sự kiện mới xem được thông tin đăng ký cá nhân |
| BR-10 | Thành viên không được tự thay đổi ban, vai trò, trạng thái hoặc lịch sử điểm danh; ngoại lệ là tự xác nhận có mặt bằng mã tại buổi trước khi chốt (`EVT-16`) |
| BR-11 | Nội dung ở trạng thái Bản nháp hoặc Lưu trữ không xuất hiện ở khu vực công khai |
| BR-12 | Tài liệu nội bộ luôn được kiểm tra quyền tại thời điểm tải xuống |
| BR-13 | Dữ liệu nghiệp vụ không bị xóa vật lý qua thao tác thông thường; hệ thống sử dụng lưu trữ hoặc vô hiệu hóa để bảo toàn lịch sử. Hai ngoại lệ: danh sách nhắc khi mở đợt tuyển bị xóa hẳn sau khi đã nhắn (`REC-20`), và dữ liệu cá nhân trong đơn quá 12 tháng bị ẩn danh, không khôi phục được (`DATA-05`) |
| BR-14 | Mọi thời gian được lưu theo UTC và hiển thị theo múi giờ Asia/Ho_Chi_Minh |
| BR-15 | Hệ thống ghi việc cần làm ở bốn chỗ: việc trong một sự kiện, việc của ban, kế hoạch năm và mốc của dự án. Mỗi việc chỉ có người lo, hạn và đã xong hay chưa. Người được giao việc trong sự kiện hoặc việc của ban đánh dấu xong việc của mình; đứng tên ở kế hoạch năm hoặc mốc dự án chỉ để biết ai lo. Được giao việc hay đứng tên đều không có thêm quyền nào khác. Hệ thống không chấm công, không tính phần trăm tiến độ và không quản lý source code |
| BR-16 | Mọi chuyển trạng thái phải đi theo sơ đồ trạng thái của thực thể; API từ chối bước chuyển không hợp lệ dù giao diện không hiển thị hành động đó |
| BR-17 | Email giao dịch là tác vụ hậu xử lý; trạng thái nghiệp vụ được quyết định bởi transaction chính, không phụ thuộc kết quả gửi email |
| BR-18 | Import thành viên phải dùng transaction toàn lô: một dòng lỗi làm toàn bộ lô không được ghi vào database |
| BR-19 | Vai trò đặc quyền chỉ có hiệu lực sau khi tài khoản hoàn tất TOTP; thu hồi vai trò phải vô hiệu hóa các phiên đặc quyền hiện có |
| BR-20 | Thông tin cá nhân trong dự án hoặc nội dung công khai phải có bản ghi đồng ý còn hiệu lực |
| BR-21 | Một tài khoản được mang cả `BOARD` và `TECH_ADMIN`; thao tác `DUAL` vẫn cần hai người khác nhau |
| BR-22 | Nhiệm kỳ tính từ 01/11 đến 31/10, dùng cho vai trò, Ban Chủ nhiệm và bàn giao. Năm học tính từ 01/09 đến 31/08, dùng để xếp sự kiện, bài viết, số liệu và giấy. Sự kiện gắn với kế hoạch năm thì theo năm của kế hoạch |
| BR-23 | Bài đã lưu trữ và sự kiện đã hủy về Bản nháp, tài liệu đã lưu trữ về Đang sử dụng, trong 30 ngày. Quá hạn thì không còn nút Lấy lại, dữ liệu vẫn được giữ. Lấy lại sự kiện không tự báo cho người đã đăng ký, hộp xác nhận phải nói rõ điều này |

## 9. Mô hình dữ liệu nghiệp vụ

| Thực thể | Nội dung chính |
| --- | --- |
| User | Email đăng nhập, mật khẩu đã băm, trạng thái, thời điểm đổi mật khẩu và phiên đăng nhập |
| MemberProfile | Thông tin cá nhân, email liên hệ, số Zalo và lựa chọn hiện số, học tập, kỹ năng, trạng thái thành viên và ảnh đại diện |
| Role/Permission/UserRole | Vai trò, quyền, phạm vi, thời hạn và trạng thái hiệu lực |
| Department | Ban chuyên môn, mô tả và đầu mối liên hệ |
| RecruitmentRound | Thông tin đợt tuyển, thời gian, vị trí, trạng thái và danh sách câu hỏi bổ sung |
| MembershipApplication | Dữ liệu ứng tuyển, mã hồ sơ, trạng thái, câu trả lời, ghi chú nội bộ, kết quả đã chốt, lúc báo và trả lời của ứng viên |
| Interview | Lịch hẹn phỏng vấn của hồ sơ, người phỏng vấn và phiếu của từng người |
| RecruitmentReminder | Tên và số Zalo của người chờ nhắc khi mở đợt tuyển |
| Event | Thông tin sự kiện, phạm vi, sức chứa, thời gian đăng ký, trạng thái, dấu đang hoãn, mã điểm danh, việc chuẩn bị và giấy tờ với trường |
| EventRegistration | Tài khoản hoặc thông tin người đăng ký, mã đăng ký, thời điểm, trạng thái đăng ký, điểm danh, lời báo bận và lời báo bị ghi vắng sai |
| Certificate | Giấy xác nhận tham gia, giấy thi, giấy giải và giấy thời gian, vai trò: mã kiểm tra, nội dung lúc cấp, ngày cấp và thu hồi |
| SurveyResponse | Mức cảm nhận và góp ý sau sự kiện, không gắn với người trả lời |
| Post | Tin tức, thông báo, chuyên mục, nội dung, tác giả và trạng thái |
| Project | Dự án, sản phẩm, dữ liệu trình bày công khai và phần Trong nhà |
| Document/DocumentVersion | Metadata, quyền truy cập và lịch sử các phiên bản tệp |
| ClubYear | Năm học, chỉ tiêu, kế hoạch, báo cáo học kỳ, mức đánh giá, người giữ vai trò và lần bàn giao |
| SharedAsset | Đồ và tài khoản dùng chung, người giữ, người dự phòng và ngày hết hạn |
| Contact | Khách quen, diễn giả, đối tác và cựu thành viên ngoài hệ thống tài khoản |
| SiteSetting | Thông tin APC, liên hệ, liên kết chính thức, ngày kết thúc nhiệm kỳ hiện tại và cấu hình nội dung nổi bật |
| ConsentRecord | Chủ thể, mục đích, phiên bản nội dung đồng ý, thời gian và trạng thái hiệu lực |
| NotificationDelivery | Loại email, người nhận, trạng thái gửi, số lần thử và lỗi đã làm sạch dữ liệu nhạy cảm |
| DataRequest | Yêu cầu xuất, chỉnh sửa, ẩn danh hoặc xóa dữ liệu cá nhân và lịch sử xử lý |
| AuditLog | Người thực hiện, hành động, đối tượng, thời gian, địa chỉ IP và kết quả |

Mô hình database chi tiết, khóa, chỉ mục và quan hệ được mô tả trong tài liệu thiết kế kỹ thuật sau khi PRD hoàn tất.

### 9.1. Sơ đồ dữ liệu nghiệp vụ mức khái niệm

```mermaid
erDiagram
    USER ||--|| MEMBER_PROFILE : "gắn với"
    USER ||--o{ USER_ROLE : "mang vai trò"
    ROLE ||--o{ USER_ROLE : "được gán"
    DEPARTMENT ||--o{ MEMBER_PROFILE : "gồm thành viên"
    DEPARTMENT ||--o{ USER_ROLE : "giới hạn phạm vi"
    RECRUITMENT_ROUND ||--o{ RECRUITMENT_QUESTION : "cấu hình"
    RECRUITMENT_ROUND ||--o{ APPLICATION : "nhận hồ sơ"
    APPLICATION ||--o{ INTERVIEW : "có lịch hẹn"
    APPLICATION o|--o| MEMBER_PROFILE : "chuyển thành"
    EVENT ||--o{ EVENT_REGISTRATION : "có đăng ký"
    MEMBER_PROFILE o|--o{ EVENT_REGISTRATION : "tham gia"
    EVENT_REGISTRATION ||--o{ CERTIFICATE : "được cấp giấy"
    CLUB_YEAR ||--o{ EVENT : "xếp theo năm"
    USER ||--o{ POST : "tạo nội dung"
    DOCUMENT ||--|{ DOCUMENT_VERSION : "có phiên bản"
    DEPARTMENT o|--o{ DOCUMENT : "sở hữu phạm vi"
    MEMBER_PROFILE ||--o{ CONSENT_RECORD : "ghi nhận đồng ý"
    APPLICATION ||--o{ CONSENT_RECORD : "ghi nhận đồng ý"
    EVENT_REGISTRATION ||--o{ CONSENT_RECORD : "ghi nhận đồng ý"
    USER o|--o{ AUDIT_LOG : "thực hiện"
    USER o|--o{ DATA_REQUEST : "liên quan"
    NOTIFICATION_DELIVERY }o--o| APPLICATION : "thông báo hồ sơ"
    NOTIFICATION_DELIVERY }o--o| EVENT_REGISTRATION : "thông báo đăng ký"
```

### 9.2. Sơ đồ trạng thái chính

```mermaid
stateDiagram-v2
    state "Đợt tuyển" as Round {
        state "Bản nháp" as RoundDraft
        state "Đang mở" as RoundOpen
        state "Đã đóng" as RoundClosed
        state "Lưu trữ" as RoundArchived
        [*] --> RoundDraft
        RoundDraft --> RoundOpen: Mở đợt tuyển
        RoundOpen --> RoundClosed: Đóng hoặc hết hạn
        RoundClosed --> RoundOpen: Ban Chủ nhiệm đặt hạn mới
        RoundClosed --> RoundArchived: Lưu trữ
    }
    state "Hồ sơ ứng tuyển" as Application {
        state "Mới" as AppNew
        state "Đang xét" as AppReview
        state "Mời phỏng vấn" as AppInterview
        state "Dự bị" as AppWaitlist
        state "Đã chấp nhận" as AppAccepted
        state "Không chấp nhận" as AppRejected
        state "Đã rút" as AppWithdrawn
        [*] --> AppNew
        AppNew --> AppReview
        AppReview --> AppInterview
        AppReview --> AppWaitlist
        AppReview --> AppAccepted
        AppReview --> AppRejected
        AppInterview --> AppWaitlist
        AppInterview --> AppAccepted
        AppInterview --> AppRejected
        AppWaitlist --> AppAccepted
        AppWaitlist --> AppRejected
        AppAccepted --> AppInterview: Sửa kết quả đã báo
        AppRejected --> AppInterview: Sửa kết quả đã báo
        AppNew --> AppWithdrawn
        AppReview --> AppWithdrawn
        AppInterview --> AppWithdrawn
        AppWaitlist --> AppWithdrawn
        AppWithdrawn --> AppNew: Nộp lại khi đợt còn mở
    }
```

Kết quả đã chốt mà chưa báo được lưu riêng: hồ sơ giữ trạng thái cũ và trang tra cứu chưa hiện kết quả; trạng thái chỉ đổi khi báo cho ứng viên. Sửa kết quả đã báo chỉ `BOARD` làm, có lý do, khi hồ sơ chưa tạo tài khoản; hệ thống đưa hồ sơ về Mời phỏng vấn rồi sang kết quả đúng trong cùng một giao dịch.

```mermaid
stateDiagram-v2
    state "Tài khoản" as Account {
        state "Chờ kích hoạt" as AccountPending
        state "Đang hoạt động" as AccountActive
        state "Bị khóa" as AccountLocked
        state "Ngừng hoạt động" as AccountInactive
        [*] --> AccountPending
        AccountPending --> AccountActive: Đổi mật khẩu tạm thời
        AccountPending --> AccountLocked: Khóa bảo mật
        AccountActive --> AccountLocked: Khóa
        AccountLocked --> AccountActive: Mở khóa
        AccountPending --> AccountInactive
        AccountActive --> AccountInactive
        AccountLocked --> AccountInactive
    }
```

```mermaid
stateDiagram-v2
    state "Thành viên" as MemberState {
        state "Đang hoạt động" as MemberActive
        state "Tạm ngưng" as MemberPaused
        state "Cựu thành viên" as MemberAlumni
        state "Ngừng tham gia" as MemberLeft
        [*] --> MemberActive
        MemberActive --> MemberPaused
        MemberPaused --> MemberActive
        MemberActive --> MemberAlumni: Ra trường
        MemberPaused --> MemberAlumni: Ra trường
        MemberActive --> MemberLeft
        MemberPaused --> MemberLeft
    }
    state "Gán vai trò" as RoleState {
        state "Chờ kích hoạt" as RolePending
        state "Đang hiệu lực" as RoleActive
        state "Hết hạn" as RoleExpired
        state "Đã thu hồi" as RoleRevoked
        [*] --> RolePending
        RolePending --> RoleActive: Đủ điều kiện bảo mật
        RolePending --> RoleRevoked
        RoleActive --> RoleExpired: Hết thời hạn, vai đặc quyền cần có người nhận
        RoleActive --> RoleRevoked
    }
    state "Tài liệu" as DocumentState {
        state "Đang sử dụng" as DocumentActive
        state "Lưu trữ" as DocumentArchived
        [*] --> DocumentActive
        DocumentActive --> DocumentArchived
        DocumentArchived --> DocumentActive: Khôi phục trong 30 ngày
    }
    state "Yêu cầu dữ liệu" as DataRequestState {
        state "Mới" as RequestNew
        state "Đang xử lý" as RequestProcessing
        state "Hoàn thành" as RequestCompleted
        state "Từ chối" as RequestRejected
        [*] --> RequestNew
        RequestNew --> RequestProcessing
        RequestProcessing --> RequestCompleted
        RequestProcessing --> RequestRejected
    }
```

```mermaid
stateDiagram-v2
    state "Sự kiện" as Event {
        state "Bản nháp" as EventDraft
        state "Đã công bố" as EventPublished
        state "Đã hủy" as EventCancelled
        state "Đã kết thúc" as EventEnded
        state "Lưu trữ" as EventArchived
        [*] --> EventDraft
        EventDraft --> EventPublished
        EventPublished --> EventCancelled
        EventPublished --> EventEnded: Qua thời gian kết thúc, không đang hoãn
        EventCancelled --> EventDraft: Lấy lại trong 30 ngày
        EventCancelled --> EventArchived
        EventEnded --> EventArchived
    }
    state "Nội dung" as Content {
        state "Bản nháp" as ContentDraft
        state "Đã công bố" as ContentPublished
        state "Lưu trữ" as ContentArchived
        [*] --> ContentDraft
        ContentDraft --> ContentPublished
        ContentPublished --> ContentDraft: Gỡ để chỉnh sửa
        ContentDraft --> ContentArchived
        ContentPublished --> ContentArchived
        ContentArchived --> ContentDraft: Lấy lại trong 30 ngày
    }
```

Hoãn sự kiện không phải một trạng thái: sự kiện vẫn Đã công bố, có dấu Đang hoãn cho tới khi có giờ mới hoặc bị hủy.

## 10. Yêu cầu phi chức năng

### 10.1. Bảo mật

| Mã | Yêu cầu |
| --- | --- |
| SEC-01 | Toàn bộ traffic production sử dụng HTTPS; HTTP tự động chuyển hướng sang HTTPS |
| SEC-02 | Mật khẩu được băm bằng Argon2id với cấu hình tối thiểu `m=19456 KiB, t=2, p=1`, có salt riêng; tham số phải được benchmark trên production và không ghi mật khẩu vào log |
| SEC-03 | Cookie phiên đăng nhập sử dụng Secure, HttpOnly và SameSite |
| SEC-04 | Hệ thống đáp ứng các kiểm soát áp dụng được của OWASP ASVS 5.0.0 Level 1, gồm chống CSRF, XSS, injection, upload nguy hiểm và truy cập trái phép |
| SEC-05 | Đăng nhập và biểu mẫu công khai được giới hạn theo định danh cùng địa chỉ nguồn; đăng nhập sai 5 lần liên tiếp áp dụng thời gian chờ 15 phút, còn ứng tuyển/đăng ký sự kiện dùng ngưỡng cấu hình và bước xác minh tăng cường khi bất thường; không khóa vĩnh viễn tài khoản hoặc làm lộ bản ghi đã tồn tại: thông báo trùng dùng một câu chung, không nêu trường nào trùng và không trả dữ liệu của bản ghi đã có |
| SEC-06 | Phiên đăng nhập hết hạn sau 8 giờ không hoạt động và sau 7 ngày kể từ lúc đăng nhập dù vẫn đang dùng; đổi hoặc đặt lại mật khẩu làm mất hiệu lực các phiên cũ |
| SEC-07 | Secrets chỉ được cung cấp qua biến môi trường hoặc secret store, không commit vào Git |
| SEC-08 | Thông báo lỗi đăng nhập và tra cứu hồ sơ không tiết lộ tài khoản hoặc email có tồn tại hay không |
| SEC-09 | Các thao tác quản trị quan trọng phải được ghi audit log; payload được tối thiểu hóa và redaction, không chứa mật khẩu, token, TOTP, mã khôi phục, mã hồ sơ/đăng ký hoặc toàn bộ nội dung biểu mẫu nhạy cảm |
| SEC-10 | Dependency và Docker image được quét lỗ hổng trong CI trước khi phát hành |
| SEC-11 | Mật khẩu người dùng dài tối thiểu 8 và tối đa 128 ký tự, cho phép khoảng trắng/Unicode, không bắt buộc quy tắc trộn ký tự, từ chối mật khẩu phổ biến hoặc đã lộ và không ép đổi định kỳ nếu không có mật khẩu tạm thời, đặt lại hoặc bằng chứng lộ lọt |
| SEC-12 | `BOARD` và `TECH_ADMIN` sử dụng TOTP; mã khôi phục có entropy cao, chỉ hiển thị một lần, được băm khi lưu và mỗi mã chỉ dùng một lần |
| SEC-13 | Production bật HSTS, Content-Security-Policy, chống clickjacking, `X-Content-Type-Options` và `Referrer-Policy` phù hợp |
| SEC-14 | Backup và dữ liệu truyền tới kho backup được mã hóa; khóa mã hóa được lưu tách khỏi file backup |
| SEC-15 | Tệp tải lên được đặt trong vùng cách ly, đổi tên lưu trữ, xác minh MIME/signature và quét mã độc trước khi khả dụng; tệp được phục vụ với header an toàn và không được thực thi trên server |
| SEC-16 | Secret TOTP được mã hóa khi lưu bằng khóa tách khỏi database; secret, mã TOTP và mã khôi phục không xuất hiện trong log hoặc backup không mã hóa; host đồng bộ thời gian tin cậy và cảnh báo khi clock drift vượt ngưỡng |

### 10.2. Hiệu năng và khả năng chịu tải

| Mã | Yêu cầu |
| --- | --- |
| PERF-01 | Trang công khai chính phản hồi trong 2,5 giây ở phân vị 95 với kết nối ổn định |
| PERF-02 | Thao tác nghiệp vụ thông thường phản hồi trong 3 giây ở phân vị 95 |
| PERF-03 | Hệ thống phục vụ tối thiểu 20 người dùng đồng thời mà không phát sinh lỗi do quá tải |
| PERF-04 | Danh sách quản trị sử dụng phân trang; API không trả toàn bộ tập dữ liệu không giới hạn |
| PERF-05 | Ảnh công khai được tối ưu kích thước và tải trì hoãn khi nằm ngoài vùng nhìn |
| PERF-06 | VPS production có tối thiểu 2 vCPU, 2 GB RAM và ổ SSD; container Portal có giới hạn tài nguyên và được theo dõi bằng metric |

### 10.3. Khả dụng và khôi phục

| Mã | Yêu cầu |
| --- | --- |
| OPS-01 | Production đạt mức sẵn sàng 99% mỗi tháng, không tính thời gian bảo trì đã thông báo |
| OPS-02 | PostgreSQL và toàn bộ tệp người dùng tải lên được backup hằng ngày, đồng bộ nhất quán và lưu ngoài VPS production |
| OPS-03 | Mục tiêu mất dữ liệu tối đa RPO là 24 giờ |
| OPS-04 | Mục tiêu khôi phục dịch vụ RTO là 4 giờ |
| OPS-05 | Quy trình restore được diễn tập thành công trước lần phát hành đầu tiên và ít nhất mỗi học kỳ |
| OPS-06 | Ứng dụng có health check và log tập trung theo từng container |
| OPS-07 | Mỗi lần triển khai có phiên bản image cố định và quy trình rollback về phiên bản liền trước |
| OPS-08 | Web, worker, database, backup và retention job có giới hạn tài nguyên; tác vụ nền nặng không được làm gián đoạn request nghiệp vụ của Portal |
| OPS-09 | Hệ thống cảnh báo khi health check lỗi, CPU/RAM/swap/PID/disk hoặc disk I/O vượt ngưỡng, đồng bộ thời gian lỗi, TLS sắp hết hạn, backup lỗi, hàng đợi worker tắc nghẽn hoặc tỷ lệ lỗi HTTP tăng bất thường |
| OPS-10 | Backup hằng ngày được giữ 30 ngày; một bản cuối tháng được giữ 3 tháng; việc xóa backup hết hạn được tự động hóa và ghi log |
| OPS-11 | Log ứng dụng có request/correlation ID, mức độ log và redaction; không chứa mật khẩu, token, mã hồ sơ, mã đăng ký hoặc dữ liệu biểu mẫu nhạy cảm |

### 10.4. Trải nghiệm và tương thích

| Mã | Yêu cầu |
| --- | --- |
| UX-01 | Giao diện hoạt động đầy đủ từ màn hình rộng 360 px trở lên |
| UX-02 | Luồng chính sử dụng được bằng bàn phím, có focus rõ ràng và nhãn cho trường nhập liệu |
| UX-03 | Toàn bộ trang và trạng thái tương tác thuộc MVP đáp ứng WCAG 2.2 Level AA |
| UX-04 | Nội dung và thông báo lỗi sử dụng tiếng Việt rõ ràng, chỉ ra cách khắc phục |
| UX-05 | Hỗ trợ hai phiên bản mới nhất của Chrome, Edge, Firefox và Safari |
| UX-06 | Không làm mất dữ liệu đã nhập khi biểu mẫu gặp lỗi kiểm tra hợp lệ |

### 10.5. Dữ liệu và quyền riêng tư

| Mã | Yêu cầu |
| --- | --- |
| DATA-01 | Chỉ thu thập dữ liệu phục vụ hoạt động và quản lý thành viên của APC; không thu ngày sinh, giới tính, địa chỉ |
| DATA-02 | Người dùng chỉ xem được dữ liệu cá nhân và dữ liệu thuộc phạm vi quyền của mình |
| DATA-03 | Dữ liệu cá nhân không xuất hiện trên trang công khai nếu chưa được phép công bố |
| DATA-04 | Audit log được giữ tối thiểu 12 tháng |
| DATA-05 | Hồ sơ ứng viên không trúng tuyển được lưu 12 tháng rồi được tác vụ nền tự ẩn danh mỗi đêm; audit log ghi số dòng đã xử lý, không chép dữ liệu cá nhân |
| DATA-06 | Hệ thống hỗ trợ xuất, chỉnh sửa hoặc xóa dữ liệu cá nhân theo quyết định của Ban Chủ nhiệm; người không có tài khoản nhắn câu lạc bộ, Ban Chủ nhiệm xác minh rồi ghi yêu cầu hộ |
| DATA-07 | Mỗi lần đồng ý xử lý hoặc công khai dữ liệu lưu chủ thể, mục đích, phiên bản nội dung đồng ý, thời gian và trạng thái hiệu lực |
| DATA-08 | Tác vụ lưu giữ dữ liệu chạy định kỳ, chỉ xử lý bản ghi đã hết hạn theo chính sách và tạo audit log tổng hợp |
| DATA-09 | File xuất dữ liệu cá nhân có thời hạn tải ngắn, chỉ người yêu cầu có quyền truy cập và được xóa tự động sau 24 giờ |
| DATA-10 | Yêu cầu dữ liệu có các trạng thái Mới, Đang xử lý, Hoàn thành và Từ chối; mọi kết quả Từ chối phải có lý do |

#### Chính sách lưu giữ dữ liệu MVP

| Loại dữ liệu | Thời hạn và cách xử lý |
| --- | --- |
| Hồ sơ ứng viên không trúng tuyển hoặc đã rút | Giữ 12 tháng sau khi đợt tuyển đóng, sau đó hệ thống tự ẩn danh câu trả lời và thông tin liên hệ trong lần chạy đêm kế tiếp |
| Hồ sơ ứng viên được chấp nhận | Giữ liên kết với hồ sơ thành viên; câu trả lời tuyển dụng được tự ẩn danh sau 12 tháng kể từ ngày đợt tuyển đóng |
| Danh sách nhắc khi mở đợt tuyển | Xóa hẳn sau khi đã nhắn |
| Đăng ký sự kiện công khai | Giữ 12 tháng sau khi sự kiện kết thúc, sau đó xóa thông tin liên hệ và giữ số liệu tổng hợp |
| Cựu thành viên và người rời CLB | Giữ tên, ban, vai trò, buổi đã tham gia và giấy đã cấp; email liên hệ, số Zalo và dữ liệu tùy chọn hết hạn sau 12 tháng, trừ khi bạn ấy cho giữ. Email đăng nhập chỉ giữ để đăng nhập, không hiện ở khu quản trị |
| Khách quen, diễn giả, đối tác và cựu thành viên không có tài khoản | Giữ email và số Zalo khi bạn ấy còn đồng ý cho giữ; rút đồng ý thì xóa email và số Zalo, chỉ giữ tên cùng lần góp mặt. Khách chưa đồng ý cho giữ thì theo dòng Đăng ký sự kiện công khai |
| Ghi chú về thành viên, lý do và lời nhắn báo bận | Là dữ liệu tùy chọn, hết hạn cùng dòng Cựu thành viên và người rời CLB |
| Giải thành viên tự thêm | Giữ cùng hồ sơ thành viên; xóa hẳn khi bạn ấy yêu cầu xóa dữ liệu |
| Trạng thái gửi email | Giữ 90 ngày; không lưu nội dung secrets hoặc mã xác thực dạng rõ trong log |
| Log ứng dụng thông thường | Giữ 30 ngày |
| Audit và security log | Giữ tối thiểu 12 tháng |
| Backup | Bản hằng ngày 30 ngày; bản cuối tháng 3 tháng, nên dữ liệu đã xóa còn trong bản sao lưu tối đa thêm 3 tháng |

Việc xóa hoặc ẩn danh dữ liệu được áp dụng ngay trên hệ thống đang hoạt động và các file export liên quan. Backup bất biến không bị chỉnh sửa từng bản; yêu cầu xóa được giữ trong sổ theo dõi kỹ thuật, backup hết hạn theo lịch trên, và sau khi restore hệ thống phải áp lại retention cùng các yêu cầu xóa còn hiệu lực trước khi mở lại dịch vụ.

### 10.6. SEO và chia sẻ nội dung

| Mã | Yêu cầu |
| --- | --- |
| SEO-01 | Trang công khai có title, description, canonical URL và metadata Open Graph phù hợp |
| SEO-02 | Hệ thống sinh sitemap và robots.txt; khu vực đăng nhập và quản trị không được lập chỉ mục |
| SEO-03 | Đường dẫn công khai dễ đọc, ổn định và không chứa dữ liệu nhạy cảm |

### 10.7. Chuẩn kỹ thuật áp dụng

- OWASP Application Security Verification Standard 5.0.0, Level 1: <https://owasp.org/www-project-application-security-verification-standard/>
- OWASP Password Storage Cheat Sheet: <https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html>
- NIST SP 800-63B-4 cho yêu cầu mật khẩu và authenticator: <https://pages.nist.gov/800-63-4/sp800-63b.html>
- W3C Web Content Accessibility Guidelines 2.2, Level AA: <https://www.w3.org/TR/WCAG22/>

## 11. Yêu cầu triển khai

1. Mỗi thành viên phát triển và kiểm thử trên môi trường local độc lập.
2. Mã nguồn được quản lý trên GitHub; thay đổi đi qua Pull Request, review và CI.
3. CI chạy lint, type check, unit test, integration test, end-to-end test cho luồng trọng yếu, build và quét dependency/image.
4. Docker image được build trong CI trên GitHub-hosted runner hoặc runner chuyên dụng tách khỏi VPS production, rồi gắn tag theo commit hoặc release.
5. VPS chỉ pull và chạy image đã được tạo; không build source trực tiếp trên production.
6. VPS production chỉ lưu trữ các dịch vụ của APC Portal; Portal sử dụng Docker Compose project, network, PostgreSQL, volume và secrets riêng.
7. PostgreSQL chỉ truy cập qua Docker network nội bộ và không công khai port ra Internet.
8. Nginx trên VPS Portal quản lý domain, TLS và reverse proxy.
9. Staging sử dụng cấu hình, secrets và dữ liệu tách biệt, được khởi tạo để kiểm thử từng bản phát hành và dừng sau khi hoàn tất; dữ liệu là dữ liệu tổng hợp hoặc đã ẩn danh, không sao chép dữ liệu cá nhân production dạng rõ.
10. Migration database phải chạy có kiểm soát, có log và có kế hoạch rollback hoặc forward-fix.
11. Email giao dịch chạy qua hàng đợi bền vững; worker có giới hạn retry và không làm nghẽn request nghiệp vụ.
12. Monitoring, cảnh báo, backup và retention job chạy tách biệt với request web và có giới hạn tài nguyên.
13. Tài khoản `BOARD` đầu tiên và `TECH_ADMIN` đầu tiên được tạo cho hai hồ sơ thành viên đã xác định bằng lệnh bootstrap dùng một lần từ console VPS; mỗi tài khoản có vai trò nền `MEMBER` và đúng một vai trò đặc quyền tương ứng; sau khi cả hai thiết lập bảo mật thành công, cơ chế bootstrap bị vô hiệu hóa.
14. Runbook production bao gồm deploy, rollback, restore, thay secrets, xử lý đầy disk, lỗi email và mất quyền quản trị.
15. Trước khi bật production, nhóm kiểm thử tải Portal với tối thiểu 20 người dùng đồng thời, ghi nhận CPU, RAM, swap, PID, disk I/O, dung lượng lưu trữ và thời gian phản hồi; các ngưỡng cảnh báo được cấu hình từ kết quả kiểm thử.
16. Hệ điều hành, Docker và reverse proxy trên host phải còn trong vòng đời cập nhật bảo mật, đã cài bản vá phù hợp; firewall chỉ công khai cổng 80/443 và cổng quản trị được giới hạn theo danh sách địa chỉ cho phép; dịch vụ đồng bộ thời gian hoạt động ổn định.

## 12. Tiêu chí nghiệm thu MVP

### AC-01. Truy cập khu vực công khai

- Khách truy cập xem được giới thiệu, tin tức, sự kiện, dự án và thông tin tuyển thành viên trên desktop và mobile.
- Nội dung chưa công bố hoặc đã lưu trữ không xuất hiện công khai.

### AC-02. Tuyển thành viên trọn quy trình

- Ban Chủ nhiệm tạo và mở một đợt tuyển.
- Sinh viên gửi đơn hợp lệ và nhận mã hồ sơ.
- Ứng viên tra cứu được trạng thái bằng email và mã hồ sơ.
- Ban Chủ nhiệm xử lý hồ sơ qua đầy đủ trạng thái, gồm Dự bị, và chuyển hồ sơ trúng tuyển đã trả lời đồng ý thành thành viên.
- Kết quả đã chốt mà chưa báo không hiện ở trang tra cứu.
- Ứng viên đã rút nộp lại được khi đợt còn mở và chỉ có một hồ sơ trong đợt.

### AC-03. Cấp và sử dụng tài khoản

- Ban Chủ nhiệm tạo tài khoản từ hồ sơ thành viên.
- Thành viên đăng nhập bằng email và mật khẩu tạm thời, bắt buộc đổi mật khẩu.
- Tài khoản bị khóa không đăng nhập được.
- Đặt lại mật khẩu làm mất hiệu lực các phiên đăng nhập cũ.

### AC-04. Quản lý sự kiện

- Người có quyền tạo và công bố sự kiện.
- Thành viên đăng ký trong thời hạn và không thể đăng ký trùng.
- Người ngoài APC đăng ký sự kiện công khai và hủy bằng email cùng mã đăng ký.
- Đăng ký công khai không được gửi nếu chưa đồng ý xử lý dữ liệu; bản ghi đồng ý được lưu đúng phiên bản.
- Ban quản lý sự kiện xuất danh sách và điểm danh; chốt xong thì người chưa điểm danh thành Vắng mặt.
- Lịch sử tham gia xuất hiện đúng trong hồ sơ thành viên.

### AC-05. Nội dung và tài liệu

- Ban Chủ nhiệm công bố bài viết mà không cần developer.
- Thành viên tự cấp/thu hồi đồng ý công khai; nội dung thiếu sự đồng ý còn hiệu lực không hiển thị thông tin cá nhân liên quan.
- Thành viên chỉ xem và tải được tài liệu thuộc quyền của mình.
- Truy cập trực tiếp đến tệp không hợp lệ bị từ chối.
- Thay thế tài liệu tạo phiên bản mới; người có quyền xem và tải được phiên bản trước.

### AC-06. Phân quyền và audit

- Người dùng không thấy và không gọi được chức năng ngoài quyền hạn.
- Các thao tác tạo tài khoản, đổi vai trò, công bố nội dung, xử lý đơn và quản lý tài liệu được ghi audit log.

### AC-07. Production và khôi phục

- CI tạo được image và triển khai thành công lên staging rồi production.
- End-to-end test các luồng trọng yếu đạt trên staging với dữ liệu tổng hợp hoặc đã ẩn danh.
- Portal chạy trong giới hạn tài nguyên đã quy định trên VPS riêng.
- Báo cáo kiểm thử tải chứng minh Portal phục vụ tối thiểu 20 người dùng đồng thời; thao tác dừng, khởi động và rollback Portal được thử thành công.
- HTTPS, health check, log và backup hoạt động.
- Team khôi phục thành công database cùng tệp người dùng tải lên từ bản backup và ghi lại biên bản diễn tập.

### AC-08. Thông tin tổ chức và thành viên hiện hữu

- Ban Chủ nhiệm cập nhật được thông tin APC, liên hệ, liên kết, Ban chuyên môn và nội dung nổi bật mà không cần developer.
- Không thể lưu trữ Ban chuyên môn còn thành viên hoạt động.
- File CSV hợp lệ tạo được hồ sơ và tài khoản thành viên; một dòng lỗi làm toàn bộ lô không được ghi.
- Import và export thành viên được ghi audit log.

### AC-09. Email giao dịch

- Nộp đơn và đăng ký/hủy sự kiện tạo bản ghi email tương ứng trong hàng đợi.
- Lỗi nhà cung cấp không rollback dữ liệu nghiệp vụ và được retry theo giới hạn.
- Quản lý Ban chuyên môn xem được trạng thái gửi trong phạm vi ban, Ban Chủ nhiệm xem toàn bộ; log không chứa secrets hoặc dữ liệu nhạy cảm không cần thiết.
- Mật khẩu tạm thời và mã khôi phục TOTP không được gửi qua email.

### AC-10. Tài khoản đặc quyền

- Vai trò `BOARD` và `TECH_ADMIN` chưa có hiệu lực trước khi TOTP được thiết lập.
- Đăng nhập đặc quyền yêu cầu mật khẩu và mã TOTP hợp lệ.
- Vai trò `BOARD` và `TECH_ADMIN` quá hạn mà chưa có người nhận vẫn dùng được và được báo đỏ.
- Mã khôi phục chỉ hiển thị một lần, chỉ dùng một lần và có thể được thay mới bằng quy trình có kiểm soát.
- Không thể tự nâng quyền hoặc khóa, thu hồi, ngừng hoạt động tài khoản đặc quyền nếu thao tác làm production còn ít hơn hai `BOARD` hoặc hai `TECH_ADMIN` đang hoạt động.
- Production luôn duy trì tối thiểu hai `BOARD` và hai `TECH_ADMIN` đang hoạt động để tránh deadlock khi khôi phục quyền.

### AC-11. Vòng đời dữ liệu

- Người có quyền tạo được file xuất dữ liệu cá nhân có thời hạn tải tối đa 24 giờ.
- Tác vụ retention ẩn danh hoặc xóa đúng bản ghi hết hạn và không tác động bản ghi chưa hết hạn; đơn quá 12 tháng được ẩn danh tự động mỗi đêm.
- Việc chỉnh sửa, xuất, ẩn danh và xóa dữ liệu được ghi audit log.
- Dữ liệu công khai của thành viên bị ẩn khi bản ghi đồng ý không còn hiệu lực.
- Lần phát hành đầu nghiệm thu tác vụ retention theo phạm vi ở mục 13.1.

### AC-12. Monitoring và xử lý sự cố

- Health check, CPU, RAM, swap, PID, dung lượng/disk I/O, clock drift, TLS, lỗi HTTP, hàng đợi worker và backup có ngưỡng cảnh báo.
- Cảnh báo chứa đủ thông tin định vị dịch vụ nhưng không chứa dữ liệu nhạy cảm.
- Quản trị viên kỹ thuật thực hiện được runbook và ghi incident từ lúc phát hiện đến khi đóng.
- Lần phát hành đầu ghi incident theo phạm vi ở mục 13.1.

## 13. Điều kiện phát hành production

MVP chỉ được phát hành production khi đáp ứng đầy đủ các điều kiện sau:

- Toàn bộ yêu cầu mức **Bắt buộc** đã hoàn thành hoặc có quyết định thay đổi phạm vi được ghi nhận (mục 13.1).
- Các tiêu chí nghiệm thu từ `AC-01` đến `AC-12` đều đạt, theo phạm vi đã điều chỉnh ở mục 13.1.
- Không còn lỗi mức nghiêm trọng hoặc lỗi làm gián đoạn luồng nghiệp vụ chính.
- Migration database đã được kiểm thử trên staging với dữ liệu mẫu tương đương.
- Backup, restore và rollback đã được diễn tập.
- Domain, TLS, monitoring, log và cảnh báo tài nguyên đã hoạt động.
- Baseline bảo mật host, firewall, vòng đời bản vá và báo cáo kiểm thử tải Portal đã được người phê duyệt kỹ thuật chấp nhận.
- Ngưỡng cảnh báo tài nguyên đã được cấu hình; runbook dừng, khởi động, rollback và restore Portal đã được diễn tập trên hạ tầng riêng.
- Tài khoản `BOARD` và `TECH_ADMIN` đã thiết lập TOTP và lưu mã khôi phục an toàn.
- Có tối thiểu hai `BOARD` và hai `TECH_ADMIN` do những người khác nhau nắm giữ.
- Email giao dịch đã được kiểm thử cả trường hợp gửi thành công, retry và lỗi vĩnh viễn.
- Retention job đã được chạy thử trên dữ liệu staging và có báo cáo dry-run.
- Tài khoản quản trị mặc định đã bị vô hiệu hóa hoặc thay toàn bộ thông tin xác thực.
- Tài liệu triển khai, vận hành và bàn giao đã được cập nhật.

### 13.1. Phạm vi lần phát hành đầu

Quyết định thay đổi phạm vi ngày 01/10/2026. Lý do: các hạng mục dưới đây không cần cho vận hành trong ba tháng đầu, vì dữ liệu sớm nhất đến hạn xử lý theo chính sách lưu giữ (bản ghi email 90 ngày) rơi vào đầu tháng 3/2027; bản phát hành đầu có biện pháp thay thế giữ nguyên mục tiêu bảo mật. Các yêu cầu còn lại mức **Bắt buộc** không thay đổi. Người phụ trách và việc cụ thể ghi ở [kế hoạch](./plan/README.md) mục 9.

| Hạng mục | Yêu cầu | Lần phát hành đầu | Hạn hoàn thành đầy đủ |
| --- | --- | --- | --- |
| Thực thi retention theo lô có xác nhận `DUAL` cho các nhóm ngoài đơn ứng tuyển, trang Retention và dry-run (`PAGE-MGT-DATA-03`), xóa bản ghi email sau 90 ngày, xóa vật lý tệp `DUAL` | `DATA-05`, `DATA-08`, mục 10.5, `FLOW-28` (retention định kỳ) | Đơn ứng tuyển quá 12 tháng được tự ẩn danh mỗi đêm. Với các nhóm còn lại, tác vụ dry-run chạy hằng ngày, chỉ đếm bản ghi hết hạn theo từng nhóm, không sửa dữ liệu, ghi audit tổng hợp; có báo cáo dry-run trên staging. File export tự xóa sau 24 giờ (`DATA-09`) giữ nguyên. `AC-11` gạch 2 nghiệm thu trên việc ẩn danh đơn và trên dry-run của các nhóm còn lại: đếm đúng bản ghi hết hạn, không đếm bản ghi chưa hết hạn | 28/02/2027 |
| Ẩn danh/xóa theo yêu cầu dữ liệu đối với hồ sơ ứng tuyển, đăng ký sự kiện và tệp | `DATA-06`, `FLOW-28` bước 6 | Yêu cầu xóa của thành viên được thực thi bằng ẩn danh các trường tùy chọn của hồ sơ thành viên và thu hồi mọi đồng ý công khai, có audit; dữ liệu còn lại được xử lý khi retention thực thi | 28/02/2027 |
| Khu vận hành trong Portal, trừ trang Hệ thống (`PAGE-OPS-02` đến `PAGE-OPS-09`) | `FLOW-22`, `FLOW-29`, `AC-12` | Portal có một trang Hệ thống (`PAGE-OPS-01`) cho biết phần nào đang chạy, phần nào hỏng và cần làm gì; `BOARD` chỉ đọc. Theo dõi và cảnh báo bằng công cụ ngoài Portal (UptimeRobot, Netdata, GitHub Actions); chế độ bảo trì bật qua reverse proxy; incident ghi trong sổ sự cố riêng của `TECH_ADMIN` và `BOARD`, không lưu trong repository. `AC-12` gạch 3 nghiệm thu trên sổ sự cố | 28/02/2027 |
| Bước xác minh tăng cường cho biểu mẫu công khai | `SEC-05` | Giới hạn tần suất theo định danh và địa chỉ nguồn, vượt ngưỡng trả `429` (`FLOW-04`, `FLOW-14` cho phép). Có dấu hiệu lạm dụng thì triển khai ngay | 28/02/2027 |

## 14. Ngoài phạm vi MVP

- Xây dựng lại hoặc thay thế UMTOJ.
- Single Sign-On với UMTOJ hoặc hệ thống UMT.
- Cho phép thành viên tự đăng ký tài khoản.
- Mạng xã hội nội bộ, chat hoặc news feed thời gian thực.
- Ứng dụng mobile native.
- Gamification, điểm thưởng hoặc bảng xếp hạng.
- Quản lý tài chính ngoài sổ thu chi ở `YEAR-08`: thu tiền trực tuyến, công nợ, nhiều quỹ, duyệt chi.
- Quản lý công việc ngoài phạm vi ở `BR-15`: bảng Kanban, sprint, chấm công, phần trăm tiến độ hoặc source code.
- Hệ thống chấm bài lập trình, cuộc thi quy mô lớn hoặc thi theo đội; cuộc thi cá nhân cỡ nhỏ thuộc `EVT-21`.
- Tự động gửi thông báo qua Zalo, SMS hoặc push notification; Portal chỉ soạn sẵn tin để người dùng tự gửi (`NTF-07`).
- Chiến dịch tiếp thị qua email, danh sách đăng ký nhận tin và theo dõi mở thư; Ban Chủ nhiệm soạn và gửi thư cho từng nhóm trong phạm vi `NTF-08` thì có.
- Báo cáo phân tích nâng cao và kho dữ liệu lịch sử.

## 15. Ma trận truy vết cấp phân hệ

| Phân hệ | Yêu cầu | User Flow | Tiêu chí nghiệm thu |
| --- | --- | --- | --- |
| Chỉ số thành công | `KPI-01` đến `KPI-06` | Các phép đo được mô tả trong User Flow mục 15 | Báo cáo nghiệm thu MVP |
| Công khai và SEO | `PUB-01` đến `PUB-10`, `SEO-01` đến `SEO-03` | `FLOW-01`, `FLOW-02` | `AC-01` |
| Tuyển thành viên | `REC-01` đến `REC-22`, `BR-05` đến `BR-07` | `FLOW-03` đến `FLOW-08` | `AC-02` |
| Xác thực và tài khoản | `AUTH-01` đến `AUTH-12`, `BR-01` đến `BR-04`, `BR-19`, `SEC-01` đến `SEC-13`, `SEC-16` | `FLOW-08` đến `FLOW-11`, `FLOW-27` | `AC-03`, `AC-10` |
| Thành viên và tổ chức | `MEM-01` đến `MEM-18`, `ORG-01` đến `ORG-07`, `BR-10`, `BR-18` | `FLOW-12`, `FLOW-13`, `FLOW-24`, `FLOW-25`, `FLOW-28` | `AC-05`, `AC-08`, `AC-11` |
| Sự kiện | `EVT-01` đến `EVT-22`, `BR-08`, `BR-09`, `BR-23` | `FLOW-14` đến `FLOW-16`, `FLOW-30` | `AC-04` |
| Nội dung và giới thiệu | `CMS-01` đến `CMS-08`, `PRT-01` đến `PRT-05`, `BR-11`, `BR-15`, `BR-20`, `BR-23` | `FLOW-17`, `FLOW-18` | `AC-01`, `AC-05` |
| Tài liệu | `DOC-01` đến `DOC-09`, `BR-12`, `BR-13`, `BR-23` | `FLOW-19` | `AC-05` |
| Phân quyền và audit | `ADM-01` đến `ADM-08`, `BR-16`, `BR-19`, `BR-21` | `FLOW-20`, `FLOW-21` | `AC-06`, `AC-10` |
| Email giao dịch | `NTF-01` đến `NTF-08`, `BR-17` | `FLOW-26` | `AC-09` |
| Năm học và bàn giao | `YEAR-01` đến `YEAR-08`, `BR-15`, `BR-22` | `FLOW-31`, `FLOW-32` | `AC-06`, `AC-10` |
| Dữ liệu cá nhân | `DATA-01` đến `DATA-10`, `BR-20` | `FLOW-28` | `AC-11` |
| Vận hành | `PERF-01` đến `PERF-06`, `OPS-01` đến `OPS-11`, `SEC-14`, `SEC-15` | `FLOW-22`, `FLOW-23`, `FLOW-29` | `AC-07`, `AC-12` |
| Trải nghiệm | `UX-01` đến `UX-06` | Áp dụng cho `FLOW-01` đến `FLOW-32` | Tất cả tiêu chí nghiệm thu liên quan |
| Quy tắc xuyên suốt | `BR-14`, `BR-16` | Áp dụng cho `FLOW-01` đến `FLOW-32` | Tất cả tiêu chí nghiệm thu liên quan |

## 16. Quản lý thay đổi

- Product Owner chịu trách nhiệm chốt yêu cầu nghiệp vụ và thứ tự ưu tiên.
- Tech Lead chịu trách nhiệm đánh giá ảnh hưởng kỹ thuật, bảo mật và vận hành.
- Thay đổi yêu cầu phải ghi rõ lý do, phạm vi ảnh hưởng và tiêu chí nghiệm thu mới.
- Thay đổi kiến trúc quan trọng được ghi bằng Architecture Decision Record.
- Phiên bản PRD được cập nhật khi mục tiêu, phạm vi hoặc quy tắc nghiệp vụ thay đổi.
