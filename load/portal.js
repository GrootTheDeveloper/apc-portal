// Kiểm thử tải Q6: 20 người dùng ảo đồng thời (14 xem trang công khai, 4 thành viên, 2 nộp đơn và đăng ký).
//   docker run --rm -i -e BASE_URL=https://<staging> -e SEED_PASSWORD=<mật khẩu> grafana/k6 run - < load/portal.js
// Mọi VU đi ra từ một IP nên nhịp dưới đây giữ TỔNG lượt gọi dưới giới hạn của API, không cần nới giới hạn:
//   đăng nhập 20/phút · tìm kiếm 60/phút · nộp đơn 30/15 phút · đăng ký sự kiện 30/15 phút.
// Chạy lại phải cách lần trước ít nhất 15 phút. Mỗi lần 10 phút tạo khoảng 20 đơn và 20 đăng ký
// (EVENT_SLUG phải còn đủ chỗ), mỗi lượt gửi một email: trỏ SMTP của môi trường thử vào Mailpit.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://host.docker.internal:5173').replace(/\/$/, '');
const API_BASE = `${BASE_URL}/api`;
// Phải trùng WEB_URL của API (chống CSRF).
const ORIGIN = (__ENV.ORIGIN || __ENV.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
const SEED_PASSWORD = __ENV.SEED_PASSWORD || 'apc_local_seed_only';
const DURATION = __ENV.DURATION || '10m';
const ROUND_SLUG = __ENV.ROUND_SLUG || 'round-open';
const EVENT_SLUG = __ENV.EVENT_SLUG || 'event-upcoming';
const SUBMIT_INTERVAL_SECONDS = 60; // 2 VU x 10 phút = khoảng 20 lượt mỗi loại

const publicPageDuration = new Trend('public_page_duration', true);
const businessOpDuration = new Trend('business_op_duration', true);

const scenario = (exec, vus) => ({ executor: 'constant-vus', exec, vus, duration: DURATION });

export const options = {
  // k6 mặc định xóa cookie sau mỗi vòng lặp; giữ lại để thành viên chỉ đăng nhập một lần.
  noCookiesReset: true,
  scenarios: {
    public_browsing: scenario('publicBrowsing', 14),
    member_portal: scenario('memberPortal', 4),
    public_submissions: scenario('publicSubmissions', 2),
  },
  thresholds: {
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
    public_page_duration: ['p(95)<=2500'],
    business_op_duration: ['p(95)<=3000'],
  },
};

const jsonHeaders = { 'Content-Type': 'application/json', Origin: ORIGIN };

/** Thời gian người dùng đọc trang trước khi bấm tiếp. */
const read = () => sleep(2 + Math.random() * 3);

function track(trend, res, name, status = 200) {
  trend.add(res.timings.duration);
  return check(res, { [`${name}: ${status}`]: (r) => r.status === status });
}

const getPublic = (path, name) => {
  const res = http.get(`${API_BASE}${path}`, { tags: { name } });
  track(publicPageDuration, res, name);
  return res;
};

const getPortal = (path, name) =>
  track(businessOpDuration, http.get(`${API_BASE}${path}`, { tags: { name } }), name);

const post = (path, body, name, status) =>
  track(
    businessOpDuration,
    http.post(`${API_BASE}${path}`, JSON.stringify(body), { headers: jsonHeaders, tags: { name } }),
    name,
    status,
  );

/** Mở danh sách rồi mở chi tiết một mục bất kỳ trong đó. */
function browse(path, label) {
  const list = getPublic(`${path}?page=1&pageSize=12`, `Danh sách ${label}`);
  read();
  const items = list.status === 200 ? list.json('items') : [];
  if (check(items, { [`Danh sách ${label}: có dữ liệu`]: (i) => i.length > 0 })) {
    getPublic(`${path}/${items[Math.floor(Math.random() * items.length)].slug}`, `Chi tiết ${label}`);
  }
  read();
}

export function publicBrowsing() {
  group('Trang công khai', () => {
    track(publicPageDuration, http.get(`${BASE_URL}/`), 'Trang chủ');
    read();
    browse('/public/news', 'tin tức');
    browse('/public/events', 'sự kiện');
    browse('/public/projects', 'dự án');
    // Một vòng mất ít nhất 14 giây, tìm kiếm cách vòng: 14 VU tối đa khoảng 30 lượt/phút.
    if (__ITER % 2 === 0) {
      getPublic('/public/search?q=APC', 'Tìm kiếm công khai');
      read();
    }
  });
}

let loggedIn = false; // mỗi VU có bản riêng

export function memberPortal() {
  group('Thành viên', () => {
    if (!loggedIn) {
      const username = __VU % 2 === 0 ? 'member.a' : 'member.b';
      loggedIn = post('/auth/login', { username, password: SEED_PASSWORD }, 'Đăng nhập', 200);
      if (!loggedIn) return sleep(15); // đăng nhập lỗi: thử lại thưa để không chạm giới hạn
    }
    getPortal('/portal/me/profile', 'Dashboard hồ sơ');
    getPortal('/portal/me/roles', 'Dashboard vai trò');
    getPortal('/portal/me/activity?page=1&pageSize=10', 'Dashboard hoạt động');
    read();
    getPortal('/portal/events?page=1&pageSize=12', 'Sự kiện nội bộ');
    read();
    getPortal('/portal/documents?page=1&pageSize=12', 'Tài liệu nội bộ');
    read();
  });
}

export function publicSubmissions() {
  const startedAt = Date.now();
  const suffix = `${__VU}.${__ITER}.${startedAt}`;
  const studentId = `${__VU}${__ITER}${String(startedAt).slice(-7)}`;

  group('Nộp đơn và đăng ký sự kiện', () => {
    const round = getPublic(`/public/recruitment-rounds/${ROUND_SLUG}`, 'Chi tiết đợt tuyển');
    read();
    if (round.status === 200) {
      post(
        `/public/recruitment-rounds/${ROUND_SLUG}/applications`,
        {
          applicantName: 'Ứng viên thử tải',
          applicantEmail: `loadtest.apply.${suffix}@example.com`,
          studentId: `LT${studentId}`,
          faculty: 'Công nghệ thông tin',
          major: 'An toàn thông tin',
          cohort: 'K25',
          desiredDepartmentId: round.json('departments.0.id'),
          skills: 'Python, kiểm thử phần mềm',
          experience: 'Tham gia dự án học thuật tại trường',
          answers: {},
          consent: true,
        },
        'Nộp đơn ứng tuyển',
        201,
      );
    }
    read();
    post(
      `/public/events/${EVENT_SLUG}/registrations`,
      {
        fullName: 'Khách thử tải',
        email: `loadtest.event.${suffix}@example.com`,
        studentId: `EV${studentId}`,
        consent: true,
      },
      'Đăng ký sự kiện',
      201,
    );
  });

  sleep(Math.max(0, SUBMIT_INTERVAL_SECONDS - (Date.now() - startedAt) / 1000));
}
