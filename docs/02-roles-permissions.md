# APC Portal - Roles and Permissions

| Thuộc tính | Giá trị |
| --- | --- |
| Phiên bản | 1.7 |
| Trạng thái | Đã duyệt (22/12/2026) |
| Ngày cập nhật | 23/12/2026 |
| Sản phẩm | APC Portal |
| Đơn vị sở hữu | Câu lạc bộ Lập trình ứng dụng (APC) |
| Tài liệu liên quan | [Project Charter](./00-project-charter.md), [Product Requirements Document](./01-prd.md) |

### Lịch sử phiên bản

| Phiên bản | Nội dung chính |
| --- | --- |
| 1.0 | Baseline hoàn chỉnh về vai trò, phạm vi, ma trận quyền, TOTP, audit và vận hành |
| 1.1 | Làm rõ các quyền production chưa áp dụng trong giai đoạn local |
| 1.2 | Bỏ hạng mục Thành tích khỏi ma trận nội dung (mục 8.4) và danh mục hành động nhạy cảm |
| 1.3 | APC duyệt vai trò, phạm vi và ngưỡng tài khoản đặc quyền |
| 1.4 | Thành viên được yêu cầu xóa dữ liệu (mục 8.7); xóa file xuất hết hạn là tác vụ tự động, không thuộc `DUAL`; làm rõ `RP-03` (nơi lưu ngày kết thúc nhiệm kỳ), `RP-09` (Ngừng tham gia), quyền `INCIDENT` và định danh dịch vụ (mục 12) |
| 1.5 | Trưởng ban Truyền thông đăng web (ký hiệu `WEB`); cựu thành viên (mục 8.9); kế hoạch năm, đánh giá, bàn giao và đồ chung (mục 8.8); tuyển, sự kiện, giấy và cuộc thi; `RP-03`, `RP-09`, `RP-20`; các điểm còn chờ ở mục 16 |
| 1.6 | Soạn và gửi thư cho từng nhóm (mục 8.7, `NTF-08`); ghi nhật ký gửi thư và thư mời vào Portal (mục 11) |
| 1.7 | Thành tích trên trang cá nhân (mục 8.2, `MEM-18`); ghi nhật ký xác nhận và trả lại (mục 11) |

> Vai trò và ngưỡng tài khoản đặc quyền đã được APC duyệt ngày 27/09/2026. Các dòng có ghi chú "Trưởng dự án duyệt 22/12/2026" là quyền mới hoặc quyền đổi trong bản 1.5. Giai đoạn local chưa tạo tài khoản thật hay cấp quyền production.

## 1. Mục đích

Tài liệu này xác định vai trò, phạm vi và quyền truy cập của APC Portal. Đây là cơ sở để:

- Thiết kế menu, dashboard và màn hình quản trị.
- Kiểm tra quyền tại API và tầng dữ liệu.
- Xây dựng test case phân quyền.
- Cấp, thay đổi và thu hồi quyền qua từng nhiệm kỳ.
- Truy vết trách nhiệm đối với các thao tác quản trị.

## 2. Nguyên tắc phân quyền

1. **Từ chối mặc định:** hành động không được cấp quyền rõ ràng phải bị từ chối.
2. **Quyền tối thiểu:** mỗi người chỉ có quyền cần thiết để quản lý và sử dụng thông tin.
3. **Kiểm tra phía server:** ẩn nút trên giao diện không thay thế việc kiểm tra quyền tại API.
4. **Giới hạn theo phạm vi:** quyền của Ban chuyên môn chỉ áp dụng với dữ liệu thuộc ban của mình.
5. **Tách nghiệp vụ và kỹ thuật:** Quản trị viên kỹ thuật không mặc định có quyền đọc dữ liệu tuyển dụng, hồ sơ cá nhân hoặc tài liệu nội bộ.
6. **Không tự nâng quyền:** người dùng không được tự cấp vai trò hoặc mở rộng phạm vi cho chính mình.
7. **Truy vết đầy đủ:** thao tác nhạy cảm phải được ghi audit log.
8. **Thu hồi kịp thời:** quyền quản trị phải được rà soát khi đổi vị trí, kết thúc nhiệm kỳ hoặc ngừng hoạt động.

## 3. Khái niệm

| Khái niệm | Ý nghĩa |
| --- | --- |
| Danh tính | Tài khoản nội bộ đại diện cho một thành viên APC |
| Vai trò | Tập quyền nền tảng gắn với trách nhiệm của người dùng |
| Quyền | Một hành động cụ thể trên một loại tài nguyên |
| Phạm vi | Giới hạn dữ liệu mà quyền được phép tác động |
| Audit log | Bản ghi bất biến về hành động, người thực hiện, đối tượng, thời gian và kết quả |

Ứng viên không có tài khoản thành viên và không có vai trò trong hệ thống. Quyền tra cứu, trả lời kết quả hoặc rút đơn được xác minh bằng email và mã hồ sơ.

## 4. Danh mục vai trò

### 4.1. Ngữ cảnh không có tài khoản

| Mã | Nhóm | Mô tả |
| --- | --- | --- |
| PUBLIC | Khách truy cập/Sinh viên | Truy cập nội dung công khai, gửi đơn ứng tuyển, đăng ký và tự điểm danh ở sự kiện công khai |
| APPLICANT | Ứng viên | Truy cập đúng hồ sơ ứng tuyển bằng email và mã hồ sơ |

`PUBLIC` và `APPLICANT` là ngữ cảnh truy cập, không phải vai trò được lưu trong tài khoản.

### 4.2. Vai trò có tài khoản

| Mã | Vai trò | Mục đích | Phạm vi mặc định |
| --- | --- | --- | --- |
| MEMBER | Thành viên | Sử dụng Portal, quản lý hồ sơ cá nhân, đăng ký hoạt động và truy cập tài liệu được cấp quyền | Cá nhân |
| DEPARTMENT_MANAGER | Quản lý Ban chuyên môn | Quản lý thông tin thành viên, sự kiện, nội dung và tài liệu trong ban | Ban chuyên môn |
| BOARD | Ban Chủ nhiệm | Quản lý toàn bộ nghiệp vụ câu lạc bộ | Toàn câu lạc bộ |
| TECH_ADMIN | Quản trị viên kỹ thuật | Vận hành, bảo mật, cấu hình, triển khai và khôi phục hệ thống | Hệ thống |
| TESTER | Tester | Xem và thử mọi trang quản trị | Toàn câu lạc bộ, trừ tài khoản, vai trò và dữ liệu cá nhân của người khác |

Thành viên của một Ban chuyên môn vẫn mang vai trò `MEMBER`. Người quản lý thông tin của ban mang vai trò `DEPARTMENT_MANAGER`.

Trưởng ban Truyền thông là người mang vai trò `DEPARTMENT_MANAGER` của ban có mã `truyen-thong`. Người này có thêm quyền `WEB` ở mục 7, không phải một vai trò riêng (Trưởng dự án duyệt 22/12/2026).

Cựu thành viên là tài khoản đang hoạt động có trạng thái thành viên Cựu thành viên. Quyền của cựu thành viên giới hạn ở mục 8.9.

`TESTER` có quyền của `BOARD` và `TECH_ADMIN` để xem và thử (Trưởng dự án duyệt 24/12/2026), với các giới hạn sau:

- Không phải chức danh: chỉ hiện ở trang Phân quyền và trang tài khoản, không hiện ở hồ sơ, danh bạ, danh sách thành viên hay trang khách; không tính vào số người tối thiểu của `RP-06`, `RP-07`.
- Chỉ xem, không đổi: tài khoản, vai trò, hồ sơ người khác, yêu cầu dữ liệu, bàn giao, sang năm học.
- Chỉ cần mật khẩu, không đòi xác minh 2 bước (Trưởng dự án duyệt 24/12/2026). Có ngày hết hạn, hết hạn là hết quyền. Do `BOARD` giao. Nhật ký ghi người thực hiện với vai `TESTER`.

Vai trò `BOARD` và `TECH_ADMIN` là vai trò đặc quyền. Quyền đặc quyền chỉ có hiệu lực sau khi tài khoản thiết lập TOTP và lưu mã khôi phục theo quy trình bảo mật.

## 5. Phạm vi quyền

| Mã | Phạm vi | Diễn giải |
| --- | --- | --- |
| OWN | Cá nhân | Chỉ dữ liệu thuộc chính người dùng hoặc do người dùng tạo ở trạng thái được phép |
| DEPARTMENT | Ban chuyên môn | Dữ liệu thuộc một hoặc nhiều ban được chỉ định |
| CLUB | Toàn câu lạc bộ | Toàn bộ dữ liệu nghiệp vụ APC |
| SYSTEM | Hệ thống | Cấu hình, log kỹ thuật, triển khai, backup và hạ tầng |

Ví dụ, `DEPARTMENT_MANAGER` của Ban Học thuật có quyền xem dữ liệu thuộc ban đó nhưng không xem dữ liệu của ban khác.

### 5.1. Sơ đồ mô hình vai trò và phạm vi

```mermaid
flowchart TB
    Public["PUBLIC/APPLICANT: không có tài khoản"]
    Member["MEMBER: dữ liệu cá nhân"]
    Department["DEPARTMENT_MANAGER: dữ liệu trong ban"]
    Board["BOARD: nghiệp vụ toàn câu lạc bộ"]
    Tech["TECH_ADMIN: cấu hình và vận hành hệ thống"]
    Data["Tài nguyên được yêu cầu"]
    Decision{"Vai trò, trạng thái, TOTP và phạm vi đều hợp lệ?"}
    Allow["Cho phép hành động"]
    Deny["Từ chối và ghi log khi cần"]

    Public --> Decision
    Member --> Decision
    Department --> Decision
    Board --> Decision
    Tech --> Decision
    Data --> Decision
    Decision -- "Có" --> Allow
    Decision -- "Không" --> Deny
```

## 6. Ranh giới quản lý thông tin

APC Portal dùng để lưu trữ, cập nhật, tra cứu và phân quyền thông tin của câu lạc bộ. Hệ thống ghi việc cần làm ở bốn chỗ: việc trong một sự kiện, việc của ban, kế hoạch năm và mốc của dự án (Trưởng dự án duyệt 22/12/2026). Mỗi việc chỉ có người lo, hạn và đã xong hay chưa.

Ai ghi và ai đánh dấu xong:

| Loại việc | Thêm, sửa, giao | Đánh dấu xong |
| --- | --- | --- |
| Việc trong sự kiện | Quản lý ban trong phạm vi sự kiện, `BOARD` | Người được giao với việc của mình, và người được sửa |
| Việc của ban | Quản lý ban đó, `BOARD` | Người được giao với việc của mình, và người được sửa |
| Kế hoạch năm | `BOARD` | `BOARD` |
| Mốc của dự án | Quản lý ban trong phạm vi dự án, `BOARD` | Người được sửa |

Đứng tên ở kế hoạch năm hoặc mốc dự án chỉ để biết ai lo, kể cả khi người đó là quản lý ban. Được giao việc, đứng tên hoặc có tên trong ban tổ chức không làm tăng quyền nào khác. Ban quản lý sự kiện và người tạo nội dung vẫn chỉ dùng để xác định đầu mối và quyền chỉnh sửa bản ghi.

Đánh giá học kỳ do người chọn, chỉ có ba mức và chỉ hiện ở khu vực quản trị. Hệ thống không tự xếp loại, không chấm công và không tính phần trăm tiến độ.

## 7. Ký hiệu ma trận

| Ký hiệu | Ý nghĩa |
| --- | --- |
| `✓` | Được phép |
| `OWN` | Chỉ dữ liệu của chính mình |
| `SCOPE` | Chỉ dữ liệu thuộc ban chuyên môn của người dùng |
| `ALL` | Toàn bộ dữ liệu nghiệp vụ câu lạc bộ |
| `WEB` | Chỉ Trưởng ban Truyền thông: website của câu lạc bộ, và bài công khai của mình hoặc của ban mình; quản lý ban khác không được phép (Trưởng dự án duyệt 22/12/2026). Không gồm bài của ban khác và trang Gương mặt |
| `RO` | Chỉ xem |
| `DUAL` | Cần phối hợp giữa hai vai trò có thẩm quyền |
| `INCIDENT` | Chỉ được dùng khi xử lý sự cố đã ghi nhận: request kèm mã sự cố trong sổ sự cố và lý do, mỗi lần dùng tạo audit log |
| `-` | Không được phép |

Quyền `SCOPE` chỉ có hiệu lực khi tài khoản mang vai trò `DEPARTMENT_MANAGER` và được gắn với ban chuyên môn tương ứng. Quyền `WEB` được kiểm bằng một hàm chung duy nhất.

Mỗi cột vai trò thể hiện quyền mà chính vai trò đó đóng góp. Tài khoản có vai trò đặc quyền vẫn giữ vai trò nền `MEMBER` theo `RP-01`, nên có thể sử dụng quyền thành viên hợp lệ của chính mình; dấu `-` ở cột `TECH_ADMIN` khẳng định quyền kỹ thuật không được dùng để mở rộng quyền đọc hoặc sửa dữ liệu nghiệp vụ.

## 8. Ma trận quyền

### 8.1. Nội dung công khai và tuyển thành viên

| Hành động | PUBLIC | APPLICANT | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| Xem nội dung đã công bố | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Xem đợt tuyển đang mở | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Gửi đơn ứng tuyển | ✓ | ✓ | - | - | - | - |
| Tra cứu trạng thái đơn | - | OWN | - | - | ALL | - |
| Rút đơn trước kết quả cuối, kể cả khi Dự bị | - | OWN | - | - | ALL | - |
| Trả lời kết quả được nhận | - | OWN | - | - | ALL (ghi hộ) | - |
| Ghi tên và tự xóa tên ở danh sách nhắc khi mở đợt | ✓ | ✓ | - | - | - | - |
| Tạo và cấu hình đợt tuyển | - | - | - | - | ALL | - |
| Cấu hình câu hỏi bổ sung của đợt tuyển | - | - | - | - | ALL | - |
| Mở, đóng hoặc lưu trữ đợt tuyển | - | - | - | - | ALL | - |
| Mở lại đợt đã đóng bằng cách đặt hạn mới (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Nhập đơn từ tệp (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Xem hồ sơ ứng tuyển | - | OWN | - | SCOPE | ALL | - |
| Đánh giá và ghi chú hồ sơ | - | - | - | SCOPE | ALL | - |
| Chuyển trạng thái trung gian, hẹn phỏng vấn | - | - | - | SCOPE | ALL | - |
| Mời phỏng vấn thẳng (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Chốt và báo kết quả Nhận, Dự bị hoặc Không nhận | - | - | - | - | ALL | - |
| Sửa kết quả đã báo, bắt buộc lý do, khi chưa tạo tài khoản (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Xuất danh sách ứng viên | - | - | - | SCOPE | ALL | - |
| Chuyển ứng viên thành thành viên | - | - | - | - | ALL | - |

`SCOPE` ở bảng này là đơn có ban mong muốn thuộc ban của người quản lý. Riêng trưởng ban Nhân sự (ban mã `nhan-su`) có `SCOPE` là mọi đơn của đợt, gồm cả đơn chọn "Mình chưa rõ" (Trưởng dự án duyệt 22/12/2026); quản lý ban khác không thấy các đơn đó. Người phỏng vấn là `BOARD`, trưởng ban Nhân sự hoặc quản lý đúng ban của đơn.

### 8.2. Tài khoản và hồ sơ thành viên

| Hành động | PUBLIC | APPLICANT | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| Đăng nhập bằng tài khoản nội bộ | - | - | ✓ | ✓ | ✓ | ✓ |
| Xem dashboard cá nhân | - | - | OWN | OWN | OWN | OWN |
| Xem hồ sơ cá nhân | - | - | OWN | OWN | OWN | OWN |
| Sửa trường hồ sơ cá nhân được phép | - | - | OWN | OWN | OWN | OWN |
| Cấp hoặc thu hồi đồng ý công khai của chính mình | - | - | OWN | OWN | OWN | OWN |
| Thêm, sửa, xóa giải của mình; ghim, ẩn mục trên trang cá nhân (`MEM-18`) | - | - | OWN | OWN | OWN | OWN |
| Xem, xác nhận hoặc trả lại giải thành viên tự thêm, trừ giải của chính mình (`MEM-18`) | - | - | - | - | ALL | - |
| Xem ảnh minh chứng của một giải (`MEM-18`) | - | - | OWN | OWN | ALL | OWN |
| Ghi lại câu trả lời đồng ý của cựu thành viên chưa từng có tài khoản (`MEM-12`) | - | - | - | - | ALL | - |
| Xem danh bạ thành viên cơ bản | - | - | ✓ | ✓ | ✓ | - |
| Bật hoặc tắt hiện số Zalo của mình trong danh bạ, mặc định tắt (Trưởng dự án duyệt 22/12/2026) | - | - | OWN | OWN | OWN | OWN |
| Xem hồ sơ quản lý của thành viên, không gồm ghi chú | - | - | - | SCOPE | ALL | - |
| Xem và ghi ghi chú về thành viên (`MEM-15`) | - | - | - | - | ALL | - |
| Xem, thêm, sửa và gộp hồ sơ khách quen, diễn giả, đối tác, cựu thành viên (`MEM-16`) | - | - | - | - | ALL | - |
| Sửa ban và trạng thái thành viên, gồm tạm nghỉ, ra trường, rời CLB | - | - | - | - | ALL | - |
| Xem danh sách cần hỏi thăm (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Ghi kết quả hỏi thăm (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Tạo tài khoản thành viên | - | - | - | - | ALL | - |
| Cấp lại mật khẩu tạm thời | - | - | - | - | ALL | - |
| Khóa tài khoản | - | - | - | - | ALL | INCIDENT |
| Mở khóa tài khoản | - | - | - | - | ALL | - |
| Tự đăng xuất máy khác của mình (Trưởng dự án duyệt 22/12/2026) | - | - | OWN | OWN | OWN | OWN |
| Thu hồi toàn bộ phiên đăng nhập | - | - | - | - | ALL | ALL |
| Ngừng hoạt động tài khoản | - | - | - | - | ALL | - |
| Xem lần cuối đăng nhập và đã bật xác thực hai bước hay chưa (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | ALL |
| Xem trạng thái kỹ thuật khác của tài khoản: phiên, IP, trình duyệt, số lần nhập sai | - | - | - | - | - | ALL |
| Nhập thành viên hiện hữu từ CSV | - | - | - | - | ALL | - |
| Xuất danh sách thành viên | - | - | - | - | ALL | - |
| Thiết lập TOTP cho chính mình | - | - | - | - | OWN | OWN |
| Đặt lại TOTP của tài khoản đặc quyền | - | - | - | - | DUAL | DUAL |

API hồ sơ thành viên trả cùng một bản ghi cho hai vai thì phải bỏ ghi chú khi người gọi là quản lý ban, không chỉ ẩn trên giao diện.

`TECH_ADMIN` chỉ khóa tài khoản trong phạm vi xử lý sự cố bảo mật. Việc mở khóa hoặc thay đổi trạng thái nghiệp vụ do `BOARD` quyết định.

### 8.3. Sự kiện và điểm danh

| Hành động | PUBLIC | APPLICANT | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| Xem sự kiện công khai | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Xem sự kiện nội bộ được cấp quyền | - | - | ✓ | ✓ | ✓ | - |
| Đăng ký hoặc hủy đăng ký | Theo điều kiện sự kiện | Theo điều kiện sự kiện | OWN | OWN | OWN | - |
| Tự điểm danh bằng mã tại buổi (Trưởng dự án duyệt 22/12/2026) | Sự kiện công khai cho khách | Sự kiện công khai cho khách | OWN | OWN | OWN | - |
| Xem lịch sử tham gia cá nhân | - | - | OWN | OWN | OWN | - |
| Báo bận trước giờ bắt đầu và rút lại (`EVT-22`) | - | - | OWN | OWN | OWN | - |
| Báo có đến mà bị ghi vắng | - | - | OWN | OWN | OWN | - |
| Trả lời khảo sát ẩn danh sau sự kiện công khai | ✓ | ✓ | OWN | OWN | OWN | - |
| Xem và tải giấy của mình (Trưởng dự án duyệt 22/12/2026) | Khi sự kiện bật giấy cho khách | Khi sự kiện bật giấy cho khách | OWN | OWN | OWN | - |
| Tạo sự kiện ở trạng thái bản nháp | - | - | - | SCOPE | ALL | - |
| Sửa, đổi giờ hoặc hoãn sự kiện | - | - | - | SCOPE | ALL | - |
| Thêm, giao và sửa việc trong sự kiện, ban tổ chức và giấy tờ với trường (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Đánh dấu xong việc được giao cho mình (Trưởng dự án duyệt 22/12/2026) | - | - | OWN | OWN | OWN | - |
| Công bố sự kiện nội bộ trong ban | - | - | - | SCOPE | ALL | - |
| Công bố sự kiện toàn câu lạc bộ hoặc công khai | - | - | - | - | ALL | - |
| Hủy hoặc lưu trữ sự kiện | - | - | - | SCOPE | ALL | - |
| Lấy lại sự kiện nội bộ trong ban đã hủy, trong 30 ngày (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Lấy lại sự kiện toàn câu lạc bộ hoặc công khai đã hủy, trong 30 ngày (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Xem và xuất danh sách đăng ký | - | - | - | SCOPE | ALL | - |
| Xem lý do và lời nhắn báo bận khi điểm danh (`EVT-22`) | - | - | - | SCOPE | ALL | - |
| Điểm danh, chiếu mã, ghi tên hộ khách và chốt điểm danh | - | - | - | SCOPE | ALL | - |
| Xem lời báo bị ghi vắng sai (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Sửa kết quả điểm danh đã chốt | - | - | - | - | ALL | - |
| Công bố kết quả cuộc thi (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |
| Cấp giấy thi và giấy giải (Trưởng dự án duyệt 22/12/2026) | - | - | - | - | ALL | - |

Người chỉ nhập email để tự điểm danh không được thấy mã đăng ký. Khi ghi tên hộ khách, người ghi phải xác nhận bạn ấy đã đồng ý (`EVT-14`). Giấy xác nhận tham gia do CLB cấp tự có sau khi chốt điểm danh, chỉ cho người có mặt; giấy cho khách theo công tắc của từng sự kiện, mặc định tắt (Trưởng dự án duyệt 22/12/2026).

Lý do và lời nhắn báo bận không có trong file xuất và không trả cho thành viên khác. Báo bận không tự đổi kết quả điểm danh.

Thành viên và cựu thành viên tự lấy giấy thời gian và vai trò của chính mình khi đủ dữ liệu (`MEM-17`); không ai lấy thay người khác.

### 8.4. Tin tức, thông báo và dự án

| Hành động | PUBLIC | APPLICANT | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| Xem bài viết công khai | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Xem thông báo nội bộ được cấp quyền | - | - | ✓ | ✓ | ✓ | - |
| Tạo và sửa bản nháp trong ban | - | - | - | SCOPE | ALL | - |
| Xem trước bản nháp trong ban | - | - | - | SCOPE | ALL | - |
| Công bố thông báo nội bộ trong ban | - | - | - | SCOPE | ALL | - |
| Công bố nội dung công khai (Trưởng dự án duyệt 22/12/2026) | - | - | - | WEB | ALL | - |
| Gửi duyệt bài công khai đã soạn | - | - | - | SCOPE | - | - |
| Duyệt hoặc trả lại bài người khác gửi, ghim bài công khai | - | - | - | - | ALL | - |
| Gỡ, lưu trữ hoặc lấy lại nội dung công khai trong 30 ngày (Trưởng dự án duyệt 22/12/2026) | - | - | - | WEB | ALL | - |
| Tạo và sửa thông tin dự án/sản phẩm | - | - | - | SCOPE | ALL | - |
| Công bố dự án/sản phẩm | - | - | - | - | ALL | - |
| Xem phần Trong nhà của dự án (Trưởng dự án duyệt 22/12/2026) | - | - | Dự án mình đang làm | SCOPE | ALL | - |
| Sửa mốc và người làm phần nào của dự án (Trưởng dự án duyệt 22/12/2026) | - | - | - | SCOPE | ALL | - |
| Ghi nhật ký dự án (Trưởng dự án duyệt 22/12/2026) | - | - | Dự án mình đang làm | Dự án mình đang làm | ALL | - |

Trang dự án công khai chỉ phục vụ giới thiệu. Mốc, người làm phần nào và nhật ký nằm ở phần Trong nhà, không hiện ở khu vực công khai. Người không có quyền công bố mà được soạn bài thì chỉ gửi duyệt.

### 8.5. Tài liệu nội bộ

| Hành động | PUBLIC | APPLICANT | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- | --- | --- |
| Xem hoặc tải tài liệu được cấp quyền | - | - | OWN | SCOPE | ALL | - |
| Tải tài liệu mới lên | - | - | - | SCOPE | ALL | - |
| Thay thế tệp hoặc sửa metadata | - | - | - | SCOPE | ALL | - |
| Xem và khôi phục phiên bản tệp trước | - | - | - | SCOPE | ALL | - |
| Phân quyền tài liệu trong ban | - | - | - | SCOPE | ALL | - |
| Phân quyền tài liệu toàn câu lạc bộ | - | - | - | - | ALL | - |
| Lưu trữ tài liệu | - | - | - | SCOPE | ALL | - |
| Khôi phục tài liệu đã lưu trữ, trong 30 ngày | - | - | - | SCOPE | ALL | - |
| Xóa vật lý tệp | - | - | - | - | DUAL | DUAL |
| Xem metadata lưu trữ để xử lý sự cố | - | - | - | - | - | INCIDENT |

Xóa vật lý tệp yêu cầu quyết định của `BOARD` và thao tác kỹ thuật của `TECH_ADMIN`.

### 8.6. Vai trò, audit và vận hành

| Hành động | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- |
| Xem vai trò và phạm vi của chính mình | OWN | OWN | OWN | OWN |
| Gán hoặc thay đổi phạm vi ban chuyên môn | - | - | ALL | - |
| Gán hoặc thu hồi `DEPARTMENT_MANAGER` | - | - | ALL | - |
| Gán hoặc thu hồi `BOARD` | - | - | ALL | - |
| Gán hoặc thu hồi `TECH_ADMIN` | - | - | DUAL | DUAL |
| Tự thay đổi vai trò của chính mình | - | - | - | - |
| Xem audit log nghiệp vụ | - | - | ALL | INCIDENT |
| Xem log bảo mật và vận hành | - | - | INCIDENT | ALL |
| Xem nhật ký tài khoản và vai trò, không kèm IP và trình duyệt | - | - | ALL | ALL |
| Thay đổi cấu hình nghiệp vụ | - | - | ALL | - |
| Thay đổi cấu hình kỹ thuật | - | - | - | ALL |
| Triển khai staging/production | - | - | - | ALL |
| Chạy backup, restore hoặc rollback | - | - | - | ALL |
| Xem dashboard monitoring và cảnh báo | - | - | ✓ | ALL |
| Xem trang Hệ thống (`PAGE-OPS-01`) | - | - | RO | ALL |
| Xác nhận, cập nhật và đóng incident | - | - | - | ALL |
| Truy cập database production trực tiếp | - | - | - | Theo quy trình sự cố |

Việc gán hoặc thu hồi `TECH_ADMIN` cần quyết định của `BOARD` và được một `TECH_ADMIN` đang hoạt động thực hiện. Tất cả thao tác phải được ghi audit log.

### 8.7. Thông tin tổ chức, email và dữ liệu cá nhân

| Hành động | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- |
| Xem thông tin tổ chức đã công bố | ✓ | ✓ | ✓ | ✓ |
| Sửa thông tin APC, liên hệ và liên kết chính thức | - | - | ALL | - |
| Tạo, sửa, sắp xếp hoặc lưu trữ Ban chuyên môn | - | - | ALL | - |
| Chọn nội dung nổi bật trên trang chủ (Trưởng dự án duyệt 22/12/2026) | - | WEB | ALL | - |
| Sửa, đưa lên và dùng lại bản trước của website công khai (Trưởng dự án duyệt 22/12/2026) | - | WEB | ALL | - |
| Xem, sắp xếp và sửa thẻ ở trang Gương mặt | - | - | ALL | - |
| Xem trạng thái hiệu lực của đồng ý cho nội dung đang quản lý | - | SCOPE | ALL | - |
| Xem trạng thái email nghiệp vụ | - | SCOPE | ALL | INCIDENT |
| Gửi lại email nghiệp vụ thất bại | - | - | ALL | INCIDENT |
| Xem địa chỉ hộp thư gửi, gửi thư thử tới email của chính mình | - | - | ALL | ALL |
| Sửa lời mẫu, gửi thử mẫu và đưa về lời gốc | - | - | ALL | - |
| Soạn, gửi thử và gửi thư cho từng nhóm (`NTF-08`) | - | - | ALL | - |
| Sửa cấu hình SMTP/nhà cung cấp email | - | - | - | ALL |
| Tạo yêu cầu xuất, chỉnh sửa hoặc xóa dữ liệu của chính mình | OWN | OWN | OWN | OWN |
| Xử lý yêu cầu dữ liệu cá nhân | - | - | ALL | - |
| Chạy dry-run retention | - | - | ALL | ALL |
| Thực thi retention (xóa hoặc ẩn danh theo lô), trừ đơn ứng tuyển quá 12 tháng | - | - | DUAL | DUAL |

Trang Gương mặt có số Zalo và trạng thái đồng ý của từng người nên không thuộc quyền `WEB`.

File xuất hết hạn được tác vụ nền xóa tự động theo `RP-17`, đơn ứng tuyển quá 12 tháng được ẩn danh tự động theo `RP-20`; cả hai không cần thao tác của người. `TECH_ADMIN` chỉ xem metadata giao nhận và lỗi kỹ thuật của email; nội dung nghiệp vụ và dữ liệu cá nhân người nhận chỉ hiển thị khi cần thiết để xử lý sự cố đã được ghi nhận. Ở thư chưa gửi được, `DEPARTMENT_MANAGER` chỉ thấy số điện thoại của khách, của ứng viên trong ban và của thành viên đã bật chia sẻ số Zalo.

### 8.8. Năm học, đánh giá, bàn giao, đồ chung và sổ thu chi

Trưởng dự án duyệt 22/12/2026 cho mọi dòng trong bảng này.

| Hành động | MEMBER | DEPARTMENT_MANAGER | BOARD | TECH_ADMIN |
| --- | --- | --- | --- | --- |
| Xem kế hoạch năm | - | RO | ALL | - |
| Sửa kế hoạch năm | - | - | ALL | - |
| Chọn mức đánh giá học kỳ | - | SCOPE | ALL | - |
| Chốt đánh giá học kỳ | - | - | ALL | - |
| Cấp hoặc thu hồi giấy khen của học kỳ | - | - | ALL | - |
| Xem sơ kết và các năm, khép hoặc mở lại năm | - | - | ALL | - |
| Lập và lên lịch bàn giao | - | - | ALL | - |
| Xác nhận đã nhận vai, việc hoặc đồ được bàn giao cho mình | OWN | OWN | OWN | OWN |
| Xem và sửa danh sách đồ chung | - | - | ALL | - |
| Xem, ghi, sửa, bỏ khoản trong sổ thu chi; mở ảnh hóa đơn; tải sổ và bảng quyết toán | - | - | ALL | - |

Bàn giao không vượt quy tắc cấp quyền: người lập bàn giao không tự giao vai trò cho mình (`RP-05`) và vai trò `TECH_ADMIN` vẫn cần `DUAL`. Danh sách đồ chung không lưu mật khẩu. Dự trù chi của một sự kiện nằm ở phần Chuẩn bị nên theo quyền của sự kiện đó; quản lý ban không xem được sổ thu chi.

### 8.9. Cựu thành viên

Trưởng dự án duyệt 22/12/2026. Người có trạng thái Cựu thành viên đăng nhập được và chỉ dùng các quyền sau, thay cho cột `MEMBER` ở các bảng trên:

| Hành động | Cựu thành viên |
| --- | --- |
| Đăng nhập, đổi mật khẩu, đặt lại mật khẩu bằng link gửi qua email và tự đăng xuất máy khác của mình | OWN |
| Xem và sửa hồ sơ của mình ở các trường được phép | OWN |
| Xem hành trình và giấy của mình | OWN |
| Cấp hoặc thu hồi đồng ý công khai, tạo yêu cầu dữ liệu cá nhân | OWN |
| Vào Bảng tin, danh bạ, tài liệu nội bộ, ban; thêm giải, ghim và ẩn mục | - |
| Xem nội dung công khai | ✓ |

## 9. Quy tắc cấp và thay đổi quyền

| Mã | Quy tắc |
| --- | --- |
| RP-01 | Tài khoản mới luôn bắt đầu với vai trò `MEMBER` |
| RP-02 | Vai trò quản lý phải gắn với phạm vi và ngày bắt đầu |
| RP-03 | Vai trò đặc quyền có ngày hết hạn không muộn hơn ngày kết thúc nhiệm kỳ hiện tại, lưu trong cấu hình thông tin APC và do `BOARD` cập nhật; hệ thống cảnh báo `BOARD` và người giữ vai trò trước 30 ngày và 7 ngày. Vai trò `BOARD` và `TECH_ADMIN` quá hạn mà chưa có người nhận thì chưa tắt, chỉ báo đỏ; có người nhận rồi mới chuyển Hết hạn. Người nhận là tài khoản khác đang hoạt động, giữ cùng vai (cùng chức danh nếu có), được giao sau, còn hạn lâu hơn và đã bật xác thực hai bước; mỗi người nhận chỉ thay một người. Vai trò `DEPARTMENT_MANAGER` có ngày hết hạn thì tắt đúng hạn (Trưởng dự án duyệt 22/12/2026) |
| RP-04 | Chỉ `BOARD` được gán hoặc thu hồi vai trò nghiệp vụ và phạm vi ban chuyên môn |
| RP-05 | Không ai được tự thay đổi vai trò hoặc phạm vi của chính mình |
| RP-06 | Sau khi production được phát hành, không được khóa, thu hồi hoặc ngừng hoạt động tài khoản nếu thao tác làm số `BOARD` đang hoạt động thấp hơn hai; giai đoạn bootstrap trước production được áp dụng ngoại lệ theo `RP-15` |
| RP-07 | Sau khi production được phát hành, không được khóa, thu hồi hoặc ngừng hoạt động tài khoản nếu thao tác làm số `TECH_ADMIN` đang hoạt động thấp hơn hai; giai đoạn bootstrap trước production được áp dụng ngoại lệ theo `RP-15` |
| RP-08 | Khi đổi ban, toàn bộ quyền theo ban cũ bị thu hồi trước khi quyền ban mới có hiệu lực |
| RP-09 | Khi tài khoản chuyển Ngừng hoạt động, hệ thống thu hồi mọi phiên, vai trò quản lý và đặc quyền ngay lập tức; thành viên chuyển Ngừng tham gia (rời CLB hoặc bị xóa tư cách) thì tài khoản chuyển Ngừng hoạt động theo quy tắc này. Thành viên ra trường chuyển Cựu thành viên thì tài khoản vẫn hoạt động, vai trò quản lý và đặc quyền bị thu hồi, quyền còn lại theo mục 8.9 (Trưởng dự án duyệt 22/12/2026) |
| RP-10 | Quyền đặc quyền được rà soát đầu mỗi học kỳ, khi nhận cảnh báo sắp hết hạn và khi bàn giao nhiệm kỳ; người kế nhiệm phải được kích hoạt trước ngày hết hạn nếu production sẽ thiếu ngưỡng tối thiểu |
| RP-11 | Mọi thay đổi vai trò phải có lý do và người thực hiện trong audit log |
| RP-12 | Dữ liệu lịch sử vẫn giữ thông tin người từng thực hiện hành động sau khi tài khoản ngừng hoạt động |
| RP-13 | `BOARD` hoặc `TECH_ADMIN` chưa thiết lập TOTP chỉ có quyền hoàn tất thiết lập bảo mật và đăng xuất |
| RP-14 | Khôi phục TOTP cho tài khoản đặc quyền cần hai người: một `BOARD` xác nhận danh tính và một `TECH_ADMIN` thực hiện; không người nào được tự khôi phục cho mình |
| RP-15 | Tài khoản `BOARD` đầu tiên và `TECH_ADMIN` đầu tiên được tạo cho hai hồ sơ thành viên đã xác định trong cùng quy trình bootstrap dùng một lần; mỗi tài khoản có vai trò nền `MEMBER` và đúng một vai trò đặc quyền tương ứng, bắt buộc đổi mật khẩu và thiết lập TOTP trước mọi thao tác production |
| RP-16 | Import thành viên không được gán sẵn vai trò đặc quyền; mọi tài khoản nhập vào bắt đầu với `MEMBER` |
| RP-17 | File export chứa dữ liệu cá nhân chỉ được tải bởi người tạo trong 24 giờ và phải bị xóa tự động sau thời hạn. Ngoại lệ: file trả lời yêu cầu dữ liệu cá nhân do `BOARD` tạo được giao cho một tài khoản đang hoạt động tải; lúc tải vẫn kiểm lại tài khoản và quyền, có ghi nhật ký |
| RP-18 | Production duy trì tối thiểu hai `BOARD` và hai `TECH_ADMIN` đang hoạt động |
| RP-19 | Một tài khoản được mang cả `BOARD` và `TECH_ADMIN`, quyền là hợp của hai vai trò; thao tác `DUAL` và khôi phục TOTP vẫn cần hai người khác nhau |
| RP-20 | Đơn ứng tuyển quá 12 tháng được tác vụ nền ẩn danh tự động mỗi đêm bằng định danh dịch vụ, không cần `DUAL`; audit log ghi số dòng đã xử lý và không chép dữ liệu cá nhân (Trưởng dự án duyệt 22/12/2026) |

## 10. Vòng đời tài khoản

| Giai đoạn | Người thực hiện | Hành động hệ thống |
| --- | --- | --- |
| Tạo tài khoản | BOARD | Tạo từ hồ sơ thành viên với email đăng nhập, gán `MEMBER`, sinh mật khẩu tạm thời |
| Kích hoạt | Thành viên | Đăng nhập bằng email và đổi mật khẩu tạm thời trong 72 giờ |
| Hoạt động | Thành viên/BOARD | Sử dụng quyền hiện có; cập nhật vai trò khi trách nhiệm quản lý thông tin thay đổi |
| Kích hoạt đặc quyền | BOARD/TECH_ADMIN | Thiết lập TOTP, lưu mã khôi phục và đăng nhập lại trước khi vai trò đặc quyền có hiệu lực |
| Khóa bảo mật | BOARD hoặc TECH_ADMIN | Chặn đăng nhập mới và thu hồi toàn bộ phiên |
| Mở khóa | BOARD | Mở lại tài khoản và cấp mật khẩu tạm thời khi cần |
| Ngừng hoạt động | BOARD | Thu hồi phiên, vai trò quản lý và đặc quyền; giữ hồ sơ lịch sử. Áp dụng cả khi thành viên chuyển Ngừng tham gia |
| Ra trường | BOARD | Chuyển Cựu thành viên, thu hồi vai trò quản lý và đặc quyền; tài khoản vẫn đăng nhập được theo mục 8.9 |
| Bàn giao | BOARD và TECH_ADMIN | Cấp quyền cho người kế nhiệm trước khi thu hồi người cũ; người nhận xác nhận thì mục bàn giao mới xong |

### 10.1. Sơ đồ kích hoạt quyền đặc quyền

```mermaid
sequenceDiagram
    actor Board as Ban Chủ nhiệm
    actor Tech as TECH_ADMIN hiện tại
    participant Portal as APC Portal
    actor User as Người nhận vai trò
    participant Audit as Audit log

    Board->>Portal: Gán BOARD hoặc ghi quyết định gán TECH_ADMIN
    Portal->>Portal: Kiểm tra không tự nâng quyền và còn người kế nhiệm
    opt Vai trò TECH_ADMIN
        Portal-->>Tech: Hiển thị quyết định đang chờ thực hiện
        Tech->>Portal: Xác nhận gán TECH_ADMIN
    end
    Portal-->>User: Yêu cầu thiết lập TOTP
    User->>Portal: Xác minh mật khẩu và đăng ký TOTP
    Portal-->>User: Hiển thị mã khôi phục một lần
    User->>Portal: Xác nhận đã lưu mã khôi phục
    Portal->>Portal: Kích hoạt quyền đặc quyền và thu hồi phiên cũ
    Portal->>Audit: Ghi người quyết định, người thực hiện và phạm vi
```

## 11. Hành động bắt buộc ghi audit log

| Nhóm | Hành động |
| --- | --- |
| Tài khoản | Tạo, khóa, mở khóa, đặt lại mật khẩu, xin và dùng link đặt lại mật khẩu, gửi thư mời vào Portal (`account.invite`), ngừng hoạt động, thu hồi phiên |
| Phân quyền | Gán/thu hồi vai trò và thay đổi phạm vi ban chuyên môn |
| Tuyển thành viên | Tạo, mở, đóng và mở lại đợt, nhập đơn từ tệp, hẹn phỏng vấn, thay đổi trạng thái hồ sơ, chốt và báo kết quả, sửa kết quả đã báo, chuyển thành thành viên, xuất dữ liệu |
| Thành viên | Import/export, thay đổi ban, vai trò, trạng thái và dữ liệu quản lý; xác nhận hoặc trả lại giải tự thêm (`achievement.approve`, `achievement.return`) |
| Sự kiện | Công bố, đổi giờ, hoãn, hủy, lấy lại, xuất danh sách, điểm danh, sửa điểm danh đã chốt, công bố kết quả thi và cấp giấy |
| Nội dung | Công bố, gỡ, lưu trữ, lấy lại bài viết và dự án; đưa website lên và dùng lại bản trước |
| Tài liệu | Tải lên, thay thế, phân quyền, lưu trữ và xóa vật lý |
| Tổ chức | Thay đổi thông tin APC, cơ cấu Ban chuyên môn và nội dung nổi bật |
| Năm học | Sửa kế hoạch, chốt đánh giá, nhập năm cũ, khép và mở lại năm, bàn giao, thay đổi đồ chung; ghi, sửa, bỏ, lấy lại khoản thu chi và tải sổ |
| Email | Gửi thư cho một nhóm (`mailing.send`, ghi loại nhóm và số người, không chép nội dung hay địa chỉ), sửa lời mẫu, gửi lại email, đổi cấu hình nhà cung cấp và thay đổi trạng thái giao nhận thủ công |
| Dữ liệu cá nhân | Tạo/xử lý yêu cầu, xuất, chỉnh sửa, ẩn danh, xóa và chạy retention |
| Hệ thống | Đổi cấu hình, deploy, migration, backup, restore, rollback, incident và truy cập database production |

Audit log chứa tối thiểu: người thực hiện, vai trò, hành động, loại và mã đối tượng, thời gian, địa chỉ IP, kết quả và lý do khi thao tác thất bại hoặc nhạy cảm.

Khi cần ghi thay đổi trước/sau, audit log chỉ lưu tên trường và giá trị đã tối thiểu hóa hoặc redaction phù hợp. Mật khẩu, mật khẩu tạm thời, session/token, secret/mã TOTP, mã khôi phục, mã hồ sơ/đăng ký và toàn bộ nội dung biểu mẫu nhạy cảm không được ghi vào audit log.

## 12. Quy tắc kiểm tra quyền trong hệ thống

1. Mỗi API xác định danh tính, trạng thái tài khoản, TOTP đối với quyền đặc quyền, vai trò và phạm vi trước khi xử lý.
2. Truy vấn dữ liệu phải áp dụng phạm vi ngay tại server; không tải toàn bộ dữ liệu rồi lọc ở frontend.
3. Tệp nội bộ chỉ được trả qua endpoint có kiểm tra quyền hoặc URL ký có thời hạn ngắn.
4. Khi người dùng không có quyền biết tài nguyên tồn tại, API trả về `404`; các trường hợp còn lại trả về `403`.
5. Tài khoản bị khóa hoặc ngừng hoạt động bị từ chối ngay cả khi phiên cũ chưa hết hạn.
6. Thay đổi vai trò, mật khẩu hoặc trạng thái tài khoản làm mới hoặc vô hiệu hóa quyền trong phiên hiện tại.
7. Giao diện chỉ hiển thị menu và hành động phù hợp, nhưng backend vẫn kiểm tra lại mọi request.
8. Mỗi quyền quan trọng phải có kiểm thử cho trường hợp được phép, bị từ chối và vượt phạm vi.
9. Job nền và CLI production sử dụng service identity riêng, quyền tối thiểu và audit log; không dùng tài khoản cá nhân để chạy tự động. Mỗi job ghi audit log với loại người thực hiện là dịch vụ và tên job.
10. File import/export và URL tạm thời phải kiểm tra quyền cả lúc tạo lẫn lúc tải xuống.

## 13. Tiêu chí nghiệm thu phân quyền

### AC-RBAC-01. Thành viên thông thường

- Chỉ xem và sửa các trường hồ sơ cá nhân được phép.
- Chỉ xem tài liệu, thông báo và sự kiện thuộc phạm vi được cấp.
- Không truy cập được API quản trị bằng cách nhập URL trực tiếp.
- Số Zalo của người khác chỉ thấy khi người đó đã bật; ẩn ở API, không chỉ ở giao diện.
- Cựu thành viên gọi API Bảng tin, danh bạ, tài liệu hoặc ban đều bị từ chối.

### AC-RBAC-02. Quản lý Ban chuyên môn

- Chỉ xem và quản lý dữ liệu thuộc ban chuyên môn của mình.
- Không xem được hồ sơ tuyển dụng, tài liệu hoặc thành viên của ban khác.
- Không chốt kết quả tuyển thành viên hoặc cấp tài khoản.
- Không công bố nội dung công khai hoặc sửa website, trừ Trưởng ban Truyền thông.
- Xem được kế hoạch năm nhưng không sửa; chọn mức đánh giá cho ban mình nhưng không chốt.

### AC-RBAC-03. Ban Chủ nhiệm

- Quản lý được toàn bộ nghiệp vụ câu lạc bộ.
- Cấp, khóa, mở khóa và ngừng hoạt động tài khoản thành viên.
- Giao và thu hồi vai trò nghiệp vụ mà không thể tự nâng quyền cho chính mình.

### AC-RBAC-04. Quản trị viên kỹ thuật

- Triển khai, xem log kỹ thuật, thu hồi phiên, backup và restore hệ thống.
- Không mặc định đọc được hồ sơ ứng viên, hồ sơ quản lý thành viên hoặc nội dung tài liệu nội bộ.
- Mọi truy cập khẩn cấp vào database production được ghi nhận theo quy trình sự cố.

### AC-RBAC-05. Kiểm tra vượt phạm vi

- Thay đổi mã tài nguyên trên URL hoặc request không cho phép truy cập dữ liệu ngoài phạm vi.
- Tệp nội bộ không thể tải xuống bằng URL cũ sau khi quyền bị thu hồi.
- Quyền mới hoặc quyền bị thu hồi có hiệu lực ngay sau khi phiên được làm mới hoặc vô hiệu hóa.

### AC-RBAC-06. Quyền đặc quyền và TOTP

- `BOARD` hoặc `TECH_ADMIN` chưa thiết lập TOTP, hoặc phiên chưa nhập mã, chỉ gọi được API hoàn tất bước đó, xem tài khoản của mình và đăng xuất; mọi API khác, kể cả API thành viên, trả `403`.
- Người dùng không tự nâng quyền, tự đặt lại TOTP hoặc tự mở rộng phạm vi.
- Khôi phục TOTP đặc quyền cần đủ hai vai trò theo `RP-14` và tạo audit log.
- Tài khoản đặc quyền không thể bị khóa, thu hồi hoặc ngừng hoạt động nếu thao tác làm production còn ít hơn hai tài khoản đang hoạt động ở vai trò tương ứng.
- Release production bị chặn nếu có ít hơn hai `BOARD` hoặc hai `TECH_ADMIN` đang hoạt động.
- Hệ thống gửi cảnh báo trước 30 ngày và 7 ngày cho vai trò đặc quyền sắp hết hạn; danh sách cảnh báo chỉ hết khi đã có người kế nhiệm hợp lệ hoặc ngày hết hạn được cập nhật đúng quy trình.
- Vai trò `BOARD` hoặc `TECH_ADMIN` quá hạn mà chưa có người nhận vẫn gọi được API đặc quyền và được báo đỏ; có người nhận thì chuyển Hết hạn.
- Tài khoản mang cả `BOARD` và `TECH_ADMIN` không tự duyệt được yêu cầu `DUAL` do chính mình gửi.

### AC-RBAC-07. Import, export và dữ liệu cá nhân

- Chỉ `BOARD` nhập hoặc xuất danh sách thành viên.
- File export không tải được bởi người khác hoặc sau 24 giờ, trừ người được giao file yêu cầu dữ liệu cá nhân theo `RP-17`.
- Chỉ `BOARD` quyết định xử lý dữ liệu cá nhân; `TECH_ADMIN` chỉ thực thi bước kỹ thuật cần phối hợp.
- Import không thể tạo sẵn `BOARD`, `DEPARTMENT_MANAGER` hoặc `TECH_ADMIN`.

### AC-RBAC-08. Thông tin tổ chức và email

- Chỉ `BOARD` thay đổi thông tin APC và cơ cấu ban; `BOARD` và Trưởng ban Truyền thông thay đổi website và nội dung nổi bật.
- `DEPARTMENT_MANAGER` chỉ xem trạng thái email thuộc dữ liệu trong ban.
- `TECH_ADMIN` xem lỗi giao nhận và cấu hình nhà cung cấp nhưng không mặc định đọc nội dung nghiệp vụ.
- Gửi lại email và thay đổi cấu hình đều được ghi audit log.

### AC-RBAC-09. Bootstrap và service identity

- Bootstrap chỉ tạo được một `BOARD` đầu tiên và một `TECH_ADMIN` đầu tiên cho hai hồ sơ thành viên đã xác định; ngoài vai trò nền `MEMBER`, mỗi tài khoản chỉ mang đúng vai trò đặc quyền tương ứng và bootstrap không chạy lại sau khi hoàn tất.
- Hai tài khoản bootstrap bắt buộc đổi mật khẩu, thiết lập TOTP và vô hiệu hóa thông tin khởi tạo.
- Job nền có service identity riêng, không mang quyền nghiệp vụ ngoài yêu cầu xử lý.

## 14. Ánh xạ với PRD

| Nhóm quyền | Yêu cầu và luồng liên quan |
| --- | --- |
| Tuyển thành viên | `REC-01` đến `REC-22`, `FLOW-03` đến `FLOW-08` |
| Tài khoản và thành viên | `AUTH-01` đến `AUTH-12`, `MEM-01` đến `MEM-18`, `FLOW-09` đến `FLOW-13`, `FLOW-25`, `FLOW-27`, `FLOW-28` |
| Sự kiện | `EVT-01` đến `EVT-22`, `FLOW-14` đến `FLOW-16`, `FLOW-30` |
| Nội dung và dự án | `CMS-01` đến `CMS-08`, `PRT-01` đến `PRT-05`, `FLOW-17` và `FLOW-18` |
| Tài liệu | `DOC-01` đến `DOC-09`, `FLOW-19` |
| Phân quyền và audit | `ADM-01` đến `ADM-08`, `FLOW-20` và `FLOW-21` |
| Thông tin tổ chức và website | `ORG-01` đến `ORG-07`, `FLOW-24` |
| Năm học, đánh giá, bàn giao, thu chi | `YEAR-01` đến `YEAR-08`, `FLOW-31`, `FLOW-32` |
| Email giao dịch | `NTF-01` đến `NTF-08`, `FLOW-26` |
| Dữ liệu cá nhân | `DATA-01` đến `DATA-10`, `FLOW-28` |
| Vận hành | `SEC-01` đến `SEC-16`, `OPS-01` đến `OPS-11`, `FLOW-22`, `FLOW-23` và `FLOW-29` |

## 15. Quản lý tài liệu

- Product Owner sở hữu quyết định về vai trò và quyền nghiệp vụ.
- Tech Lead sở hữu cách triển khai và kiểm thử cơ chế phân quyền.
- Thay đổi quyền phải cập nhật đồng thời tài liệu này, test case và cấu hình seed/migration liên quan.
- Ma trận được rà soát đầu mỗi học kỳ, khi đổi nhiệm kỳ và trước mỗi lần phát hành lớn.

## 16. Đang chờ quyết định

Các điểm dưới đây chưa được duyệt. Hệ thống làm theo cột bên phải cho tới khi trưởng dự án quyết định.

| Điểm đang chờ | Hiện áp dụng |
| --- | --- |
| Thành viên xem các buổi người khác đã tham gia | Mỗi người chỉ xem lịch sử của chính mình; danh bạ không có khối này |
| Thành viên tự tải dữ liệu của mình ngay | Thành viên tạo yêu cầu, `BOARD` xử lý |
| Phiếu phỏng vấn để chung hay kín, ứng viên tự chọn ca phỏng vấn | Phiếu kín cho tới khi người chấm lưu phiếu của mình; ứng viên không tự chọn ca |
| Thu thêm ngày sinh, giới tính, địa chỉ | Không thu |
| Trưởng ban Truyền thông duyệt và đăng bài của ban khác | Chỉ `BOARD` duyệt bài của ban khác; Trưởng ban Truyền thông đăng bài của mình và của ban mình |
| Hạn rà lại liên hệ của khách quen, diễn giả, đối tác; hạn riêng cho ghi chú về thành viên và lý do báo bận | Giữ liên hệ tới khi bạn ấy rút đồng ý; ghi chú và lý do báo bận hết hạn 12 tháng sau khi thành viên ra trường hoặc rời CLB |
