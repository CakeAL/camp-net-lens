use std::{fs, path::Path};

fn main() {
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
