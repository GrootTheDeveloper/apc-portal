//! Sinh ảnh JPEG giống ảnh chụp (mảng sáng tối, chi tiết nhiều cỡ, nhiễu cảm biến, EXIF xoay 90 độ) để đo.
//! cargo run --release --example sample -- 4000 3000 anh.jpg

use std::fs::File;
use std::io::BufWriter;

use image::codecs::jpeg::JpegEncoder;
use image::{ExtendedColorType, ImageEncoder, Rgb, RgbImage};

fn hash(x: u32, y: u32, seed: u32) -> f32 {
    let mut value =
        x.wrapping_mul(0x9e37_79b1) ^ y.wrapping_mul(0x85eb_ca77) ^ seed.wrapping_mul(0xc2b2_ae3d);
    value = (value ^ (value >> 15)).wrapping_mul(0x2c1b_3c6d);
    value = (value ^ (value >> 12)).wrapping_mul(0x297a_2d39);
    (value ^ (value >> 15)) as f32 / u32::MAX as f32
}

/// Nhiễu mượt: nội suy giữa bốn góc của ô lưới.
fn smooth(x: f32, y: f32, seed: u32) -> f32 {
    let (left, top) = (x.floor(), y.floor());
    let ease = |t: f32| t * t * (3.0 - 2.0 * t);
    let (u, v) = (ease(x - left), ease(y - top));
    let corner = |dx: u32, dy: u32| hash(left as u32 + dx, top as u32 + dy, seed);
    let upper = corner(0, 0) * (1.0 - u) + corner(1, 0) * u;
    let lower = corner(0, 1) * (1.0 - u) + corner(1, 1) * u;
    upper * (1.0 - v) + lower * v
}

fn main() {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let [width, height, path] = &arguments[..] else {
        panic!("dùng: sample <rộng> <cao> <tệp.jpg>")
    };
    let (width, height): (u32, u32) = (width.parse().unwrap(), height.parse().unwrap());

    let picture = RgbImage::from_fn(width, height, |x, y| {
        let channel = |seed: u32| {
            let shape: f32 = (0..7)
                .map(|octave| {
                    let step = 900.0 / f32::powi(2.0, octave);
                    smooth(x as f32 / step, y as f32 / step, seed + octave as u32)
                        / f32::powi(2.0, octave + 1)
                })
                .sum();
            (shape * 255.0 + (hash(x, y, seed + 99) - 0.5) * 10.0).clamp(0.0, 255.0) as u8
        };
        // Ba kênh dùng chung phần lớn cấu trúc, như ảnh chụp thật.
        let base = channel(1);
        Rgb([base, base / 2 + channel(20) / 2, base / 2 + channel(40) / 2])
    });

    let mut encoder =
        JpegEncoder::new_with_quality(BufWriter::new(File::create(path).unwrap()), 92);
    let exif =
        b"MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0GPS-10.8231-106.6297";
    encoder.set_exif_metadata(exif.to_vec()).unwrap();
    encoder
        .write_image(&picture, width, height, ExtendedColorType::Rgb8)
        .unwrap();
}
