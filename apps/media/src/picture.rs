//! Giải mã, xoay, thu nhỏ rồi mã hóa WebP. Chỉ điểm ảnh đi tiếp, nên EXIF, GPS, XMP, hồ sơ màu đều rơi lại.

use std::io::Cursor;
use std::sync::RwLock;
use std::time::Instant;

use fast_image_resize::Resizer;
use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageReader, Rgb, RgbImage, RgbaImage};
use moxcms::{ColorProfile, DataColorSpace, Layout, TransformOptions};

/// 160 dành cho ảnh đại diện tròn trong danh sách, 1200 cho ảnh rộng cả màn điện thoại.
pub const WIDTHS: [u32; 5] = [160, 480, 960, 1200, 1600];
pub const MAX_PIXELS: u64 = 40_000_000;
/// Giới hạn chiều dài của định dạng WebP.
const MAX_SIDE: u32 = 16_383;
const QUALITY: f32 = 80.0;
/// Cạnh dài nhất của ảnh khi dán link.
const SHARE_SIDE: u32 = 1200;
const SHARE_QUALITY: u8 = 82;

/// Ảnh giải mã ra quá cỡ này thì chạy một mình, để hai ảnh lớn không cùng lúc chiếm RAM.
const HEAVY_BYTES: u64 = 60_000_000;
static HEAVY: RwLock<()> = RwLock::new(());

#[derive(Debug, PartialEq)]
pub enum Reject {
    Invalid,
    TooManyPixels,
    Timeout,
}

pub struct Variant {
    pub width: u32,
    pub height: u32,
    pub webp: Vec<u8>,
}

/// Không bản nào được phóng to hơn ảnh gốc.
pub struct Pictures {
    /// Các bản WebP theo chiều rộng tăng dần; bản cuối là ảnh chính.
    pub variants: Vec<Variant>,
    /// Ảnh khi dán link: JPEG, vì nhiều ứng dụng nhắn tin chưa đọc được WebP.
    pub share: Vec<u8>,
}

pub fn process(source: &[u8], deadline: Instant) -> Result<Pictures, Reject> {
    let mut decoder = ImageReader::new(Cursor::new(source))
        .with_guessed_format()
        .map_err(invalid)?
        .into_decoder()
        .map_err(invalid)?;
    let (raw_width, raw_height) = decoder.dimensions();
    if u64::from(raw_width) * u64::from(raw_height) > MAX_PIXELS {
        return Err(Reject::TooManyPixels);
    }
    let orientation = decoder.orientation().map_err(invalid)?;
    let icc = decoder.icc_profile().ok().flatten();

    let (_shared, _alone) = if decoder.total_bytes() > HEAVY_BYTES {
        (
            None,
            Some(HEAVY.write().unwrap_or_else(|lock| lock.into_inner())),
        )
    } else {
        (
            Some(HEAVY.read().unwrap_or_else(|lock| lock.into_inner())),
            None,
        )
    };
    in_time(deadline)?;
    let decoded = DynamicImage::from_decoder(decoder).map_err(invalid)?;
    in_time(deadline)?;

    // Thu nhỏ trước, xoay sau: xoay ảnh 1600 điểm rẻ hơn nhiều so với xoay ảnh gốc.
    let turned = orientation.to_exif() >= 5;
    let upright_width = if turned { raw_height } else { raw_width };
    let largest = upright_width.min(WIDTHS[WIDTHS.len() - 1]);
    let scale = (f64::from(largest) / f64::from(upright_width))
        .min(f64::from(MAX_SIDE) / f64::from(raw_width.max(raw_height)));
    let mut main = to_8bit(if scale < 1.0 {
        resize(&decoded, scale)?
    } else {
        decoded
    });
    if let Some(icc) = icc {
        to_srgb(&mut main, &icc);
    }
    main.apply_orientation(orientation);

    let mut variants = Vec::with_capacity(WIDTHS.len());
    for width in WIDTHS.into_iter().filter(|width| *width < main.width()) {
        in_time(deadline)?;
        let scale = f64::from(width) / f64::from(main.width());
        variants.push(encode(&resize(&main, scale)?)?);
    }
    in_time(deadline)?;
    variants.push(encode(&main)?);
    in_time(deadline)?;
    let share = share(&main)?;
    Ok(Pictures { variants, share })
}

/// Ghi lý do để tra khi có người báo ảnh không tải lên được.
fn invalid(error: impl std::fmt::Display) -> Reject {
    eprintln!("ảnh không đọc được: {error}");
    Reject::Invalid
}

fn in_time(deadline: Instant) -> Result<(), Reject> {
    if Instant::now() < deadline {
        Ok(())
    } else {
        Err(Reject::Timeout)
    }
}

fn resize(source: &DynamicImage, scale: f64) -> Result<DynamicImage, Reject> {
    let side = |length: u32| ((f64::from(length) * scale).round() as u32).max(1);
    let mut target = DynamicImage::new(side(source.width()), side(source.height()), source.color());
    Resizer::new()
        .resize(source, &mut target, None)
        .map_err(|_| Reject::Invalid)?;
    Ok(target)
}

/// WebP chỉ nhận RGB hoặc RGBA 8 bit.
fn to_8bit(image: DynamicImage) -> DynamicImage {
    if image.color().has_alpha() {
        DynamicImage::ImageRgba8(image.into_rgba8())
    } else {
        DynamicImage::ImageRgb8(image.into_rgb8())
    }
}

/// Hồ sơ màu hỏng hoặc không phải RGB thì giữ nguyên điểm ảnh.
fn to_srgb(image: &mut DynamicImage, icc: &[u8]) {
    let Ok(profile) = ColorProfile::new_from_slice(icc) else {
        return;
    };
    if profile.color_space != DataColorSpace::Rgb {
        return;
    }
    let (layout, pixels): (_, &mut [u8]) = match image {
        DynamicImage::ImageRgb8(image) => (Layout::Rgb, image),
        DynamicImage::ImageRgba8(image) => (Layout::Rgba, image),
        _ => return,
    };
    let options = TransformOptions::default();
    if let Ok(transform) =
        profile.create_transform_8bit(layout, &ColorProfile::new_srgb(), layout, options)
    {
        let before = pixels.to_vec();
        if transform.transform(&before, pixels).is_err() {
            pixels.copy_from_slice(&before);
        }
    }
}

fn encode(image: &DynamicImage) -> Result<Variant, Reject> {
    let (width, height) = (image.width(), image.height());
    let encoder = match image {
        DynamicImage::ImageRgba8(pixels) => webp::Encoder::from_rgba(pixels, width, height),
        DynamicImage::ImageRgb8(pixels) => webp::Encoder::from_rgb(pixels, width, height),
        _ => return Err(Reject::Invalid),
    };
    let webp = encoder
        .encode_simple(false, QUALITY)
        .map_err(|_| Reject::Invalid)?
        .to_vec();
    Ok(Variant {
        width,
        height,
        webp,
    })
}

fn share(main: &DynamicImage) -> Result<Vec<u8>, Reject> {
    let scale = f64::from(SHARE_SIDE) / f64::from(main.width().max(main.height()));
    let small = if scale < 1.0 {
        &resize(main, scale)?
    } else {
        main
    };
    let pixels = match small {
        DynamicImage::ImageRgba8(pixels) => &on_white(pixels),
        DynamicImage::ImageRgb8(pixels) => pixels,
        _ => return Err(Reject::Invalid),
    };
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, SHARE_QUALITY)
        .encode_image(pixels)
        .map_err(|_| Reject::Invalid)?;
    Ok(jpeg)
}

/// JPEG không có nền trong suốt.
fn on_white(image: &RgbaImage) -> RgbImage {
    RgbImage::from_fn(image.width(), image.height(), |x, y| {
        let [red, green, blue, alpha] = image.get_pixel(x, y).0.map(u32::from);
        Rgb([red, green, blue].map(|color| ((color * alpha + 255 * (255 - alpha)) / 255) as u8))
    })
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use image::codecs::png::PngEncoder;
    use image::{ExtendedColorType, ImageEncoder, ImageFormat, Rgba};

    use super::*;

    fn process(source: &[u8], deadline: Instant) -> Result<Vec<Variant>, Reject> {
        super::process(source, deadline).map(|pictures| pictures.variants)
    }

    fn soon() -> Instant {
        Instant::now() + Duration::from_secs(60)
    }

    /// Khối EXIF nhỏ nhất có hướng xoay, theo sau là chuỗi đóng vai tọa độ GPS.
    fn exif(orientation: u8) -> Vec<u8> {
        let mut block = b"MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0".to_vec();
        block.extend([orientation, 0, 0, 0, 0, 0, 0]);
        block.extend(b"GPS-10.8231-106.6297");
        block
    }

    /// Nửa trái đỏ, nửa phải xanh.
    fn two_tone(width: u32, height: u32) -> RgbImage {
        RgbImage::from_fn(width, height, |x, _| {
            if x < width / 2 {
                Rgb([230, 20, 20])
            } else {
                Rgb([20, 20, 230])
            }
        })
    }

    fn jpeg(image: &RgbImage, orientation: u8, icc: Option<Vec<u8>>) -> Vec<u8> {
        let mut out = Vec::new();
        let mut encoder = JpegEncoder::new_with_quality(&mut out, 90);
        encoder.set_exif_metadata(exif(orientation)).unwrap();
        if let Some(icc) = icc {
            encoder.set_icc_profile(icc).unwrap();
        }
        encoder
            .write_image(
                image,
                image.width(),
                image.height(),
                ExtendedColorType::Rgb8,
            )
            .unwrap();
        out
    }

    fn png(image: &RgbaImage) -> Vec<u8> {
        let mut out = Vec::new();
        let encoder = PngEncoder::new(&mut out);
        encoder
            .write_image(
                image,
                image.width(),
                image.height(),
                ExtendedColorType::Rgba8,
            )
            .unwrap();
        out
    }

    fn sizes(variants: &[Variant]) -> Vec<(u32, u32)> {
        variants
            .iter()
            .map(|variant| (variant.width, variant.height))
            .collect()
    }

    fn open(variant: &Variant) -> DynamicImage {
        image::load_from_memory_with_format(&variant.webp, ImageFormat::WebP).unwrap()
    }

    #[test]
    fn makes_all_sizes_with_the_largest_last() {
        let variants = process(&jpeg(&two_tone(2000, 1000), 1, None), soon()).unwrap();
        assert_eq!(
            sizes(&variants),
            [(160, 80), (480, 240), (960, 480), (1200, 600), (1600, 800)]
        );
        for variant in &variants {
            assert_eq!(
                (open(variant).width(), open(variant).height()),
                (variant.width, variant.height)
            );
        }
    }

    #[test]
    fn makes_a_jpeg_for_links() {
        let share = |source: Vec<u8>| {
            let bytes = super::process(&source, soon()).unwrap().share;
            assert!(!bytes.windows(4).any(|part| part == b"GPS-"));
            image::load_from_memory_with_format(&bytes, ImageFormat::Jpeg)
                .unwrap()
                .into_rgb8()
        };
        let wide = share(jpeg(&two_tone(2000, 1000), 1, None));
        assert_eq!(wide.dimensions(), (1200, 600));
        let turned = share(jpeg(&two_tone(2000, 1000), 6, None));
        assert_eq!(turned.dimensions(), (600, 1200));
        let small = share(jpeg(&two_tone(300, 200), 1, None));
        assert_eq!(small.dimensions(), (300, 200));
        let mut logo = RgbaImage::from_pixel(200, 100, Rgba([200, 0, 0, 0]));
        for x in 100..200 {
            (0..100).for_each(|y| logo.put_pixel(x, y, Rgba([200, 0, 0, 255])));
        }
        let logo = share(png(&logo));
        assert!(logo.get_pixel(20, 50).0.iter().all(|color| *color > 250));
        let [red, green, _] = logo.get_pixel(180, 50).0;
        assert!(red > 180 && green < 30);
    }

    #[test]
    fn never_enlarges() {
        assert_eq!(
            sizes(&process(&jpeg(&two_tone(300, 200), 1, None), soon()).unwrap()),
            [(160, 107), (300, 200)]
        );
        assert_eq!(
            sizes(&process(&jpeg(&two_tone(100, 80), 1, None), soon()).unwrap()),
            [(100, 80)]
        );
        assert_eq!(
            sizes(&process(&jpeg(&two_tone(700, 350), 1, None), soon()).unwrap()),
            [(160, 80), (480, 240), (700, 350)]
        );
        assert_eq!(
            sizes(&process(&jpeg(&two_tone(480, 100), 1, None), soon()).unwrap()),
            [(160, 33), (480, 100)]
        );
    }

    #[test]
    fn turns_upright_and_drops_exif() {
        let source = jpeg(&two_tone(2000, 1000), 6, None);
        assert!(source.windows(4).any(|bytes| bytes == b"GPS-"));
        let variants = process(&source, soon()).unwrap();
        // Hướng 6: ảnh nằm ngang phải xoay 90 độ theo chiều kim đồng hồ, nửa trái lên trên.
        assert_eq!(
            sizes(&variants),
            [(160, 320), (480, 960), (960, 1920), (1000, 2000)]
        );
        let picture = open(&variants[1]).into_rgb8();
        assert!(picture.get_pixel(240, 100)[0] > 180);
        assert!(picture.get_pixel(240, 860)[2] > 180);
        for variant in &variants {
            for mark in [b"GPS-", b"EXIF", b"Exif", b"XMP ", b"ICCP"] {
                assert!(!variant.webp.windows(4).any(|bytes| bytes == mark));
            }
        }
    }

    #[test]
    fn keeps_transparency() {
        let source = png(&RgbaImage::from_fn(600, 400, |x, _| {
            Rgba([10, 200, 10, if x < 300 { 0 } else { 255 }])
        }));
        let picture = open(&process(&source, soon()).unwrap()[1]).into_rgba8();
        assert_eq!(picture.get_pixel(20, 100)[3], 0);
        assert_eq!(picture.get_pixel(460, 100)[3], 255);
    }

    #[test]
    fn converts_wide_gamut_to_srgb() {
        let red = RgbImage::from_pixel(64, 64, Rgb([200, 60, 60]));
        let plain = process(&jpeg(&red, 1, None), soon()).unwrap();
        let p3 = ColorProfile::new_display_p3().encode().unwrap();
        let wide = process(&jpeg(&red, 1, Some(p3)), soon()).unwrap();
        // Cùng con số nhưng đỏ của Display P3 đậm hơn sRGB, nên đổi sang sRGB phải ra số đỏ lớn hơn.
        let red_of = |variants: &[Variant]| open(&variants[0]).into_rgb8().get_pixel(32, 32)[0];
        assert!(red_of(&wide) > red_of(&plain) + 5);
    }

    #[test]
    fn refuses_too_many_pixels_before_decoding() {
        // Chỉ có phần đầu tệp khai 10000 x 5000, không hề có điểm ảnh nào.
        let mut source = png(&RgbaImage::new(1, 1));
        source[16..20].copy_from_slice(&10_000u32.to_be_bytes());
        source[20..24].copy_from_slice(&5_000u32.to_be_bytes());
        let crc = crc32(&source[12..29]);
        source[29..33].copy_from_slice(&crc.to_be_bytes());
        assert_eq!(process(&source, soon()).err(), Some(Reject::TooManyPixels));
    }

    #[test]
    fn refuses_broken_images_and_late_work() {
        assert_eq!(
            process(b"khong phai anh", soon()).err(),
            Some(Reject::Invalid)
        );
        let source = png(&RgbaImage::new(200, 200));
        assert_eq!(process(&source[..60], soon()).err(), Some(Reject::Invalid));
        assert_eq!(
            process(&source, Instant::now()).err(),
            Some(Reject::Timeout)
        );
    }

    #[test]
    fn fits_very_tall_images_into_webp() {
        let source = jpeg(&RgbImage::new(100, 40_000), 1, None);
        assert_eq!(sizes(&process(&source, soon()).unwrap()), [(41, 16_383)]);
    }

    fn crc32(bytes: &[u8]) -> u32 {
        !bytes.iter().fold(!0, |crc, byte| {
            (0..8).fold(crc ^ u32::from(*byte), |crc, _| {
                (crc >> 1) ^ (0xedb8_8320 & (crc & 1).wrapping_neg())
            })
        })
    }
}
