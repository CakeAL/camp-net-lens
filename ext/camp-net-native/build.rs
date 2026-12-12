use std::{fs, path::Path};

fn main() {
    widget_host();
    // NSH copies the iOS asset verbatim and expects a PNG on other targets.
    let input = Path::new("../../assets/icon.jpg");
    let output = Path::new("../../.nsh/camp-net-icon.png");
    println!("cargo:rerun-if-changed={}", input.display());
    println!("cargo:rerun-if-changed={}", output.display());
    let icon = image::open(input).expect("decode application icon");
    fs::create_dir_all(output.parent().unwrap()).expect("create icon cache");
    let mut png = std::io::Cursor::new(Vec::new());
    icon.write_to(&mut png, image::ImageFormat::Png).unwrap();
    if fs::read(output).ok().as_ref() != Some(png.get_ref()) {
        fs::write(output, png.into_inner()).expect("write NSH icon");
    }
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
