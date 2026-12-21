//! The NSH host publishes settings. JobService may start a fresh VM without a view.
use camp_net_core::AppSettings;
use jni::{
    Env, EnvUnowned, JavaVM, jni_sig, jni_str,
    objects::{JClass, JObject, JString, JValue},
};
use std::path::Path;
use std::sync::OnceLock;

static TLS_INITIALIZED: OnceLock<()> = OnceLock::new();

pub(super) fn publish(dir: &Path, settings: &AppSettings) {
    let context = ndk_context::android_context();
    // NSH keeps both the VM and the global application context alive for the whole process.
    let vm = unsafe { JavaVM::from_raw(context.vm().cast()) };
    let raw_ctx = context.context();
    let result: jni::errors::Result<()> = vm.attach_current_thread(|env| {
        let ctx = unsafe { JObject::from_raw(env, raw_ctx.cast()) };
        let result: jni::errors::Result<()> = env.with_local_frame(16, |env| {
            let root = env
                .call_method(
                    &ctx,
                    jni_str!("getNoBackupFilesDir"),
                    jni_sig!("()Ljava/io/File;"),
                    &[],
                )?
                .l()?;
            let path_obj = env
                .call_method(
                    root,
                    jni_str!("getAbsolutePath"),
                    jni_sig!("()Ljava/lang/String;"),
                    &[],
                )?
                .l()?;
            let path: JString = env.cast_local::<JString>(path_obj)?;
            let path = path.try_to_string(env)?;
            if camp_net_widget::publish(&Path::new(&path).join("camp-quota"), dir, settings)
                .unwrap_or(false)
            {
                let loader = env
                    .call_method(
                        &ctx,
                        jni_str!("getClassLoader"),
                        jni_sig!("()Ljava/lang/ClassLoader;"),
                        &[],
                    )?
                    .l()?;
                let name = env.new_string("com.cakeal.campnetlens.widget.QuotaWidget")?;
                let class_obj = env
                    .call_method(
                        loader,
                        jni_str!("loadClass"),
                        jni_sig!("(Ljava/lang/String;)Ljava/lang/Class;"),
                        &[JValue::Object(&name)],
                    )?
                    .l()?;
                let class: JClass = env.cast_local::<JClass>(class_obj)?;
                env.call_static_method(
                    class,
                    jni_str!("changed"),
                    jni_sig!("(Landroid/content/Context;)V"),
                    &[JValue::Object(&ctx)],
                )?;
            }
            Ok(())
        });
        if result.is_err() {
            env.exception_clear();
        }
        result
    });
    if result.is_err() {
        let _ = vm.attach_current_thread(|env| -> jni::errors::Result<()> {
            env.exception_clear();
            Ok(())
        });
    }
}

fn jni_path(env: &Env<'_>, path: &JString<'_>) -> Option<String> {
    path.try_to_string(env).ok()
}

/// Initializes the Android TLS verifier using the app's `Context` reference.
fn init_android_tls(env: &mut Env<'_>, ctx: &JObject<'_>) -> bool {
    if TLS_INITIALIZED.get().is_some() {
        return true;
    }
    let context = unsafe { JObject::from_raw(env, ctx.as_raw().cast()) };
    if rustls_platform_verifier::android::init_with_env(env, context).is_ok() {
        let _ = TLS_INITIALIZED.set(());
        true
    } else {
        env.exception_clear();
        false
    }
}

/// Ensures the Android TLS verifier is initialized for the main app process.
pub(super) fn ensure_tls() {
    if TLS_INITIALIZED.get().is_some() {
        return;
    }
    let context = ndk_context::android_context();
    let raw_vm = context.vm();
    let raw_ctx = context.context();
    if raw_vm.is_null() || raw_ctx.is_null() {
        return;
    }
    let vm = unsafe { JavaVM::from_raw(raw_vm.cast()) };
    let _ = vm.attach_current_thread(|env| -> jni::errors::Result<()> {
        let ctx = unsafe { JObject::from_raw(env, raw_ctx.cast()) };
        let _ = init_android_tls(env, &ctx);
        Ok(())
    });
}

/// Fetches a snapshot on the JobService worker, including cold starts.
#[unsafe(no_mangle)]
extern "system" fn Java_com_cakeal_campnetlens_widget_QuotaWidget_refresh<'local>(
    mut env: EnvUnowned<'local>,
    _: JClass<'local>,
    ctx: JObject<'local>,
    path: JString<'local>,
) {
    let outcome = env.with_env(|env| -> jni::errors::Result<()> {
        let Some(path) = jni_path(env, &path) else {
            return Ok(());
        };
        if init_android_tls(env, &ctx) {
            camp_net_widget::refresh(Path::new(&path));
        } else {
            env.exception_clear();
        }
        Ok(())
    });
    let _ = outcome.into_outcome();
}

/// Authenticates the campus Wi-Fi Portal on the widget worker, including cold starts.
#[unsafe(no_mangle)]
extern "system" fn Java_com_cakeal_campnetlens_widget_QuotaWidget_portal<'local>(
    mut env: EnvUnowned<'local>,
    _: JClass<'local>,
    ctx: JObject<'local>,
    path: JString<'local>,
) {
    let outcome = env.with_env(|env| -> jni::errors::Result<()> {
        let Some(path) = jni_path(env, &path) else {
            return Ok(());
        };
        if init_android_tls(env, &ctx) {
            camp_net_widget::portal_login(Path::new(&path));
        } else {
            env.exception_clear();
        }
        Ok(())
    });
    let _ = outcome.into_outcome();
}
