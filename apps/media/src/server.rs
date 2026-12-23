//! HTTP/1.1 vừa đủ cho một khách gọi là API trong mạng nội bộ: mỗi kết nối một yêu cầu, thân có Content-Length.

use std::io::{self, ErrorKind, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Condvar, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::picture::{self, Pictures, Reject, Variant};

pub const MAX_BODY: usize = 20 * 1024 * 1024;
const MAX_HEAD: usize = 8 * 1024;
const MAX_CONNECTIONS: usize = 32;
const HEAD_TIME: Duration = Duration::from_secs(5);
const QUEUE_TIME: Duration = Duration::from_secs(10);
const BODY_TIME: Duration = Duration::from_secs(10);
const WORK_TIME: Duration = Duration::from_secs(20);

static CONNECTIONS: AtomicUsize = AtomicUsize::new(0);

/// Tối đa hai ảnh cùng lúc. Chỗ được giữ từ trước khi đọc thân, nên ảnh đang chờ nằm ở phía người gửi.
static SLOTS: Slots = Slots {
    free: Mutex::new(2),
    freed: Condvar::new(),
};

struct Slots {
    free: Mutex<usize>,
    freed: Condvar,
}

struct Slot(&'static Slots);

impl Slots {
    fn take(&'static self, wait: Duration) -> Option<Slot> {
        let free = self.free.lock().unwrap_or_else(|lock| lock.into_inner());
        let (mut free, _) = self
            .freed
            .wait_timeout_while(free, wait, |free| *free == 0)
            .unwrap_or_else(|lock| lock.into_inner());
        if *free == 0 {
            return None;
        }
        *free -= 1;
        Some(Slot(self))
    }
}

impl Drop for Slot {
    fn drop(&mut self) {
        *self.0.free.lock().unwrap_or_else(|lock| lock.into_inner()) += 1;
        self.0.freed.notify_one();
    }
}

struct Answer {
    status: &'static str,
    body: String,
}

fn failure(status: &'static str, code: &str) -> Answer {
    Answer {
        status,
        body: format!("{{\"error\":\"{code}\"}}"),
    }
}

pub fn serve(listener: TcpListener) {
    for stream in listener.incoming() {
        let Ok(stream) = stream else {
            // Hết mô tả tệp chẳng hạn: nghỉ một nhịp thay vì quay vòng ngốn CPU.
            thread::sleep(Duration::from_millis(50));
            continue;
        };
        if CONNECTIONS.fetch_add(1, Ordering::Relaxed) >= MAX_CONNECTIONS {
            CONNECTIONS.fetch_sub(1, Ordering::Relaxed);
            continue;
        }
        let spawned = thread::Builder::new().spawn(move || {
            // Khách ngắt giữa chừng là chuyện thường, không có gì để báo.
            let _ = handle(stream);
            CONNECTIONS.fetch_sub(1, Ordering::Relaxed);
        });
        if spawned.is_err() {
            CONNECTIONS.fetch_sub(1, Ordering::Relaxed);
        }
    }
}

fn handle(mut stream: TcpStream) -> io::Result<()> {
    stream.set_write_timeout(Some(BODY_TIME))?;
    let started = Instant::now();
    let (answer, is_upload) = respond(&mut stream);
    write!(
        stream,
        "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        answer.status,
        answer.body.len()
    )?;
    stream.write_all(answer.body.as_bytes())?;
    if is_upload {
        eprintln!(
            "ảnh: {} sau {} ms",
            answer.status,
            started.elapsed().as_millis()
        );
    }
    // Đóng khi thân còn đang tới thì hệ điều hành gửi RST và khách mất câu trả lời, nên đọc nốt một chút.
    stream.shutdown(Shutdown::Write)?;
    stream.set_read_timeout(Some(Duration::from_secs(1)))?;
    io::copy(&mut stream.take(2 * MAX_BODY as u64), &mut io::sink())?;
    Ok(())
}

fn respond(stream: &mut TcpStream) -> (Answer, bool) {
    let Ok((head, rest)) = read_head(stream) else {
        return (failure("400 Bad Request", "bad_request"), false);
    };
    match (head.method.as_str(), head.path.as_str()) {
        ("GET", "/health") => (
            Answer {
                status: "200 OK",
                body: "{\"status\":\"ok\"}".into(),
            },
            false,
        ),
        ("POST", "/v1/images") => (images(stream, head.length, rest), true),
        _ => (failure("404 Not Found", "not_found"), false),
    }
}

fn images(stream: &mut TcpStream, length: Option<usize>, rest: Vec<u8>) -> Answer {
    let Some(length) = length else {
        return failure("411 Length Required", "length_required");
    };
    if length > MAX_BODY {
        return failure("413 Content Too Large", "too_large");
    }
    let Some(slot) = SLOTS.take(QUEUE_TIME) else {
        return failure("503 Service Unavailable", "busy");
    };
    let Ok(source) = read_body(stream, length, rest) else {
        return failure("400 Bad Request", "bad_request");
    };

    // Không dừng được một luồng đang giải mã: quá hạn thì trả lời trước, luồng làm xong mới nhả chỗ.
    let (sender, receiver) = mpsc::sync_channel(1);
    let deadline = Instant::now() + WORK_TIME;
    let spawned = thread::Builder::new().spawn(move || {
        let _slot = slot;
        let _ = sender.send(picture::process(&source, deadline));
    });
    if spawned.is_err() {
        return failure("503 Service Unavailable", "busy");
    }
    match receiver.recv_timeout(WORK_TIME) {
        Ok(Ok(pictures)) => Answer {
            status: "200 OK",
            body: to_json(&pictures),
        },
        Ok(Err(Reject::TooManyPixels)) => failure("422 Unprocessable Content", "too_many_pixels"),
        // Kênh đứt nghĩa là bộ giải mã đổ vì ảnh dị dạng.
        Ok(Err(Reject::Invalid)) | Err(mpsc::RecvTimeoutError::Disconnected) => {
            failure("422 Unprocessable Content", "invalid_image")
        }
        Ok(Err(Reject::Timeout)) | Err(mpsc::RecvTimeoutError::Timeout) => {
            failure("504 Gateway Timeout", "timeout")
        }
    }
}

fn to_json(Pictures { variants, share }: &Pictures) -> String {
    let list: Vec<String> = variants
        .iter()
        .map(
            |Variant {
                 width,
                 height,
                 webp,
             }| {
                format!(
                    "{{\"width\":{width},\"height\":{height},\"data\":\"{}\"}}",
                    STANDARD.encode(webp)
                )
            },
        )
        .collect();
    let (width, height) = variants
        .last()
        .map_or((0, 0), |main| (main.width, main.height));
    format!(
        "{{\"width\":{width},\"height\":{height},\"variants\":[{}],\"share\":\"{}\"}}",
        list.join(","),
        STANDARD.encode(share)
    )
}

struct Head {
    method: String,
    path: String,
    length: Option<usize>,
}

/// Đọc tới hết phần đầu; byte đã đọc lố sang phần thân được trả kèm.
fn read_head(stream: &mut TcpStream) -> io::Result<(Head, Vec<u8>)> {
    let deadline = Instant::now() + HEAD_TIME;
    let mut buffer = Vec::with_capacity(1024);
    loop {
        let mut chunk = [0; 1024];
        let read = read_before(stream, &mut chunk, deadline)?;
        buffer.extend_from_slice(&chunk[..read]);

        let mut headers = [httparse::EMPTY_HEADER; 32];
        let mut request = httparse::Request::new(&mut headers);
        let status = request.parse(&buffer).map_err(|_| ErrorKind::InvalidData)?;
        if let httparse::Status::Complete(end) = status {
            let length = request
                .headers
                .iter()
                .find(|header| header.name.eq_ignore_ascii_case("content-length"));
            let length = length.map(|header| {
                str::from_utf8(header.value)
                    .ok()
                    .and_then(|text| text.trim().parse().ok())
            });
            if length == Some(None) {
                return Err(ErrorKind::InvalidData.into());
            }
            let head = Head {
                method: request.method.unwrap_or_default().into(),
                path: request.path.unwrap_or_default().into(),
                length: length.flatten(),
            };
            return Ok((head, buffer.split_off(end)));
        }
        if buffer.len() >= MAX_HEAD {
            return Err(ErrorKind::InvalidData.into());
        }
    }
}

fn read_body(stream: &mut TcpStream, length: usize, mut body: Vec<u8>) -> io::Result<Vec<u8>> {
    let deadline = Instant::now() + BODY_TIME;
    let mut filled = body.len().min(length);
    body.resize(length, 0);
    while filled < length {
        filled += read_before(stream, &mut body[filled..], deadline)?;
    }
    Ok(body)
}

fn read_before(stream: &mut TcpStream, buffer: &mut [u8], deadline: Instant) -> io::Result<usize> {
    let left = deadline.saturating_duration_since(Instant::now());
    if left.is_zero() {
        return Err(ErrorKind::TimedOut.into());
    }
    stream.set_read_timeout(Some(left))?;
    match stream.read(buffer)? {
        0 => Err(ErrorKind::UnexpectedEof.into()),
        read => Ok(read),
    }
}

#[cfg(test)]
mod tests {
    use std::net::SocketAddr;

    use image::{ImageFormat, RgbImage};

    use super::*;

    fn start() -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        thread::spawn(|| serve(listener));
        address
    }

    fn send(address: SocketAddr, head: &str, body: &[u8]) -> String {
        let mut stream = TcpStream::connect(address).unwrap();
        stream.write_all(head.as_bytes()).unwrap();
        stream.write_all(body).unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        answer
    }

    fn post(address: SocketAddr, body: &[u8]) -> String {
        send(
            address,
            &format!(
                "POST /v1/images HTTP/1.1\r\nContent-Length: {}\r\n\r\n",
                body.len()
            ),
            body,
        )
    }

    #[test]
    fn answers_health_and_unknown_paths() {
        let address = start();
        assert!(send(address, "GET /health HTTP/1.1\r\n\r\n", b"").starts_with("HTTP/1.1 200"));
        assert!(send(address, "GET /v1/images HTTP/1.1\r\n\r\n", b"").starts_with("HTTP/1.1 404"));
        assert!(send(address, "khong phai http\r\n\r\n", b"").starts_with("HTTP/1.1 400"));
    }

    #[test]
    fn turns_an_upload_into_json() {
        let mut source = io::Cursor::new(Vec::new());
        RgbImage::new(1000, 500)
            .write_to(&mut source, ImageFormat::Png)
            .unwrap();
        let address = start();
        // Nhiều hơn số chỗ: ảnh tới sau phải được chờ chứ không bị từ chối.
        let callers: Vec<_> = (0..5)
            .map(|_| {
                let source = source.get_ref().clone();
                thread::spawn(move || post(address, &source))
            })
            .collect();
        for caller in callers {
            let answer = caller.join().unwrap();
            assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
            assert!(answer.contains("{\"width\":1000,\"height\":500,\"variants\":[{\"width\":480,\"height\":240,\"data\":\"UklGR"));
            assert!(answer.contains("],\"share\":\"/9j/"));
        }
    }

    #[test]
    fn refuses_bad_uploads() {
        let address = start();
        let broken = post(address, b"khong phai anh");
        assert!(
            broken.starts_with("HTTP/1.1 422") && broken.ends_with("{\"error\":\"invalid_image\"}")
        );
        let large = format!(
            "POST /v1/images HTTP/1.1\r\nContent-Length: {}\r\n\r\n",
            MAX_BODY + 1
        );
        assert!(send(address, &large, b"").starts_with("HTTP/1.1 413"));
        assert!(send(address, "POST /v1/images HTTP/1.1\r\n\r\n", b"").starts_with("HTTP/1.1 411"));
    }
}
