//! The NSH host publishes settings. JobService may start a fresh VM without a view.
use camp_net_core::AppSettings;
use jni::{
    JNIEnv, JavaVM,
    objects::{JClass, JObject, JString, JValue},
};
use std::path::Path;

pub(super) fn publish(dir: &Path, settings: &AppSettings) {
    let context = ndk_context::android_context();
    // NSH keeps both the VM and the global application context alive for the whole process.
    let Ok(vm) = (unsafe { JavaVM::from_raw(context.vm().cast()) }) else {
        return;
    };
    let Ok(mut env) = vm.attach_current_thread() else {
        return;
    };
    let ctx = unsafe { JObject::from_raw(context.context().cast()) };
    let result: jni::errors::Result<()> = env.with_local_frame(16, |env| {
        let root = env
            .call_method(&ctx, "getNoBackupFilesDir", "()Ljava/io/File;", &[])?
            .l()?;
        let path = JString::from(
            env.call_method(root, "getAbsolutePath", "()Ljava/lang/String;", &[])?
                .l()?,
        );
        let path: String = env.get_string(&path)?.into();
        if camp_net_widget::publish(&Path::new(&path).join("camp-quota"), dir, settings)
            .unwrap_or(false)
        {
            let loader = env
                .call_method(&ctx, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?
                .l()?;
            let name = env.new_string("com.cakeal.campnetlens.widget.QuotaWidget")?;
            let class = env
                .call_method(
                    loader,
                    "loadClass",
                    "(Ljava/lang/String;)Ljava/lang/Class;",
                    &[JValue::Object(&name)],
                )?
                .l()?;
            env.call_static_method(
                JClass::from(class),
                "changed",
                "(Landroid/content/Context;)V",
                &[JValue::Object(&ctx)],
            )?;
        }
        Ok(())
    });
    if result.is_err() {
        let _ = env.exception_clear();
    }
}

fn jni_path(env: &mut JNIEnv<'_>, path: &JString<'_>) -> Option<String> {
    env.get_string(path).ok().map(Into::into)
}

/// Initializes the Android TLS verifier using the app's `Context` reference.
///
/// The verifier uses jni 0.22. Borrow the same attached thread and local
/// reference for this JNI frame, as in the NSH Android host.
fn init_android_tls(env: &mut JNIEnv<'_>, ctx: &JObject<'_>) -> bool {
    let mut raw = unsafe { jni_verifier::EnvUnowned::from_raw(env.get_raw().cast()) };
    let result = raw
        .with_env(|env| {
            let context =
                unsafe { jni_verifier::objects::JObject::from_raw(env, ctx.as_raw().cast()) };
            rustls_platform_verifier::android::init_with_env(env, context)
        })
        .into_outcome();
    matches!(result, jni_verifier::Outcome::Ok(()))
}

/// Fetches a snapshot on the JobService worker, including cold starts.
#[unsafe(no_mangle)]
extern "system" fn Java_com_cakeal_campnetlens_widget_QuotaWidget_refresh(
    mut env: JNIEnv<'_>,
    _: JClass<'_>,
    ctx: JObject<'_>,
    path: JString<'_>,
) {
    let Some(path) = jni_path(&mut env, &path) else {
        return;
    };
    if init_android_tls(&mut env, &ctx) {
        camp_net_widget::refresh(Path::new(&path));
    } else {
        let _ = env.exception_clear();
    }
}

/// Authenticates the campus Wi-Fi Portal on the widget worker, including cold starts.
#[unsafe(no_mangle)]
extern "system" fn Java_com_cakeal_campnetlens_widget_QuotaWidget_portal(
    mut env: JNIEnv<'_>,
    _: JClass<'_>,
    ctx: JObject<'_>,
    path: JString<'_>,
) {
    let Some(path) = jni_path(&mut env, &path) else {
        return;
    };
    if init_android_tls(&mut env, &ctx) {
        camp_net_widget::portal_login(Path::new(&path));
    } else {
        let _ = env.exception_clear();
    }
}
