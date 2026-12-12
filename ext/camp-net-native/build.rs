use std::{fs, path::Path};

fn main() {
    widget_host();
    let input = Path::new("../../assets/icon.jpg");
    println!("cargo:rerun-if-changed={}", input.display());
    let icon = image::open(input).expect("decode application icon");
    fs::create_dir_all("../../.nsh").expect("create icon cache");
    cache_png("camp-net-icon", &icon);
    cache_png("camp-net-macos", &dock_icon(&icon));
    cache_png("camp-net-tray", &tray_icon(&icon));
}

fn cache_png(name: &str, icon: &image::DynamicImage) {
    let output = Path::new("../../.nsh").join(format!("{name}.png"));
    println!("cargo:rerun-if-changed={}", output.display());
    let mut png = std::io::Cursor::new(Vec::new());
    icon.write_to(&mut png, image::ImageFormat::Png).unwrap();
    if fs::read(&output).ok().as_ref() != Some(png.get_ref()) {
        fs::write(output, png.into_inner()).expect("write NSH icon");
    }
}

// NSH uses the raw bitmap for the development Dock and scales it into the packaged ICNS.
fn dock_icon(icon: &image::DynamicImage) -> image::DynamicImage {
    use image::{GenericImageView, Rgba, RgbaImage, imageops::FilterType};
    let tile = icon.resize_exact(824, 824, FilterType::Lanczos3);
    // Continuous corners on an 824 px tile in the 1024 px icon grid.
    let distance = |x: f32, y: f32| {
        let corner = |v: f32| ((v - 512.0).abs() - 176.0).max(0.0);
        (corner(x).powf(2.6) + corner(y).powf(2.6)).powf(1.0 / 2.6) - 236.0
    };
    RgbaImage::from_fn(1024, 1024, |x, y| {
        let (cx, cy) = (x as f32 + 0.5, y as f32 + 0.5);
        let coverage = (0.5 - distance(cx, cy)).clamp(0.0, 1.0);
        let d = distance(cx, cy - 10.0).max(0.0);
        let shadow = 0.19 * (-d * d / 648.0).exp();
        let alpha = coverage + (1.0 - coverage) * shadow;
        if coverage == 0.0 || !(100..924).contains(&x) || !(100..924).contains(&y) {
            return Rgba([0, 0, 0, (alpha * 255.0).round() as u8]);
        }
        let mut pixel = tile.get_pixel(x - 100, y - 100);
        for c in &mut pixel.0[..3] {
            *c = (*c as f32 * coverage / alpha).round() as u8;
        }
        pixel[3] = (alpha * 255.0).round() as u8;
        pixel
    })
    .into()
}

// D1 has cyan and green ribbons with almost no red on a white background.
// Preserve the crossing and dot through opacity. A raster avoids macOS SVG template tinting.
fn tray_icon(icon: &image::DynamicImage) -> image::DynamicImage {
    use image::{GenericImageView, GrayImage, Luma, Rgba, RgbaImage, imageops};
    let mask = GrayImage::from_fn(768, 768, |x, y| {
        let [r, g, b, _] = icon.get_pixel(x + 128, y + 128).0;
        let coverage = ((245.0 - r as f32) / 235.0).clamp(0.0, 1.0);
        let opacity = if g < 135 {
            155.0
        } else if g < 185 {
            186.0
        } else if b < 160 {
            216.0
        } else {
            238.0
        };
        Luma([(coverage * opacity).round() as u8])
    });
    let alpha = imageops::resize(&mask, 72, 72, imageops::FilterType::Triangle);
    RgbaImage::from_fn(72, 72, |x, y| {
        Rgba([255, 255, 255, alpha.get_pixel(x, y)[0]])
    })
    .into()
}

fn widget_host() {
    let target = std::env::var("TARGET").unwrap();
    let arch = if target.starts_with("aarch64") {
        "arm64"
    } else {
        "x86_64"
    };
    let (sdk, platform) = match target.as_str() {
        t if t.ends_with("apple-darwin") => ("macosx", "macosx11.0"),
        "aarch64-apple-ios" => ("iphoneos", "ios14.0"),
        "aarch64-apple-ios-sim" | "x86_64-apple-ios" => ("iphonesimulator", "ios14.0-simulator"),
        _ => return,
    };
    let file = "../../widgets/apple/Host.swift";
    println!("cargo:rerun-if-changed={file}");
    let out = std::env::var("OUT_DIR").unwrap();
    let xcrun = |arg| {
        let result = std::process::Command::new("xcrun")
            .args(["--sdk", sdk, arg])
            .output()
            .unwrap();
        assert!(result.status.success());
        String::from_utf8(result.stdout).unwrap().trim().to_owned()
    };
    let sdk_path = xcrun("--show-sdk-path");
    let swift = std::process::Command::new("xcrun")
        .args(["--find", "swiftc"])
        .output()
        .unwrap();
    let swift = String::from_utf8(swift.stdout).unwrap();
    let toolchain = Path::new(swift.trim()).parent().unwrap().parent().unwrap();
    assert!(
        std::process::Command::new("xcrun")
            .args([
                "--sdk",
                sdk,
                "swiftc",
                "-sdk",
                &sdk_path,
                "-target",
                &format!("{arch}-apple-{platform}"),
                "-parse-as-library",
                "-emit-library",
                "-static",
                "-module-name",
                "QuotaHost",
                file,
                "-o",
                &format!("{out}/libQuotaHost.a")
            ])
            .status()
            .unwrap()
            .success()
    );
    println!("cargo:rustc-link-search=native={out}");
    println!(
        "cargo:rustc-link-search=native={}/lib/swift/{sdk}",
        toolchain.display()
    );
    println!("cargo:rustc-link-search=native={sdk_path}/usr/lib/swift");
    println!("cargo:rustc-link-lib=static=QuotaHost");
}
