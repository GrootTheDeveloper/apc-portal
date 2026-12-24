//! Đo thời gian, RAM cao nhất và cỡ từng bản của một ảnh. Mỗi ảnh chạy một lần lệnh, vì RAM tính cho cả tiến trình.
//! cargo run --release --example bench -- anh.jpg

use std::time::{Duration, Instant};

use apc_media::picture::process;

const ROUNDS: usize = 15;

fn main() {
    let path = std::env::args().nth(1).expect("dùng: bench <tệp ảnh>");
    let source = std::fs::read(&path).unwrap();
    let mut times = Vec::new();
    let mut sizes = String::new();
    for _ in 0..ROUNDS {
        let started = Instant::now();
        let pictures = process(&source, started + Duration::from_secs(60)).unwrap();
        times.push(started.elapsed().as_millis());
        let list = pictures.variants.iter().map(|variant| {
            format!(
                "{}: {:.1} KB",
                variant.width,
                variant.webp.len() as f64 / 1024.0
            )
        });
        sizes = list.collect::<Vec<_>>().join(", ");
        sizes += &format!(", link: {:.1} KB", pictures.share.len() as f64 / 1024.0);
    }
    times.sort_unstable();
    let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
    let peak = status.lines().find_map(|line| line.strip_prefix("VmHWM:"));
    let peak = peak.unwrap_or("không đọc được").trim();
    println!(
        "{path}: giữa {} ms, nhanh nhất {} ms, RAM cao nhất {peak}; {sizes}",
        times[ROUNDS / 2],
        times[0]
    );
}
