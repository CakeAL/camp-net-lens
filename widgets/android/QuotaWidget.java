package com.cakeal.campnetlens.widget;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileInputStream;
import java.text.DateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class QuotaWidget extends AppWidgetProvider {
    private static final int PERIODIC = 60112, IMMEDIATE = 60113;
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();

    private static int[] ids(Context ctx) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, QuotaWidget.class));
    }

    private static File directory(Context ctx) {
        return new File(ctx.getNoBackupFilesDir(), "camp-quota");
    }

    private static JSONObject read(Context ctx, String name) {
        File path = new File(directory(ctx), name);
        try (FileInputStream input = new FileInputStream(path)) {
            byte[] bytes = new byte[(int)path.length()];
            new java.io.DataInputStream(input).readFully(bytes);
            return new JSONObject(new String(bytes, java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static void changed(Context ctx) {
        JobScheduler jobs = (JobScheduler)ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (ids(ctx).length == 0) {
            jobs.cancel(IMMEDIATE);
            jobs.cancel(PERIODIC);
            return;
        }
        draw(ctx);
        int hours = Math.min(12, Math.max(1, read(ctx, "request.json").optInt("hours", 2)));
        long intervalMs = hours * 3600000L;
        ComponentName service = new ComponentName(ctx, Refresh.class);
        JobInfo existing = jobs.getPendingJob(PERIODIC);
        if (existing == null || existing.getIntervalMillis() != intervalMs) {
            jobs.schedule(new JobInfo.Builder(PERIODIC, service).setPersisted(true)
                .setPeriodic(intervalMs).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        }
        jobs.schedule(new JobInfo.Builder(IMMEDIATE, service).setMinimumLatency(0)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] widgets) {
        changed(context);
    }

    @Override public void onDisabled(Context ctx) {
        JobScheduler jobs = (JobScheduler)ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        jobs.cancel(IMMEDIATE);
        jobs.cancel(PERIODIC);
    }

    private static int resource(Context ctx, String type, String name) {
        return ctx.getResources().getIdentifier(name, type, ctx.getPackageName());
    }

    private static void draw(Context ctx) {
        JSONObject q = read(ctx, "quota.json");
        RemoteViews view = new RemoteViews(ctx.getPackageName(), resource(ctx,"layout","camp_quota"));
        double mb = q.optDouble("remaining", Double.NaN);
        double total = q.optDouble("total", Double.NaN);
        String value = Double.isNaN(mb) ? "—" : mb >= 1024
            ? String.format(Locale.getDefault(), "%.2f GB", mb / 1024)
            : String.format(Locale.getDefault(), "%.0f MB", mb);
        view.setTextViewText(resource(ctx,"id","camp_quota_value"),value);
        int percentView = resource(ctx, "id", "camp_quota_percent");
        int progressView = resource(ctx, "id", "camp_quota_progress");
        boolean hasRatio = !Double.isNaN(mb) && !Double.isNaN(total) && total > 0;
        if (hasRatio) {
            int pct = Math.max(0, Math.min(100, (int)Math.round(mb / total * 100.0)));
            view.setViewVisibility(percentView, View.VISIBLE);
            view.setTextViewText(percentView, pct + "%");
            view.setViewVisibility(progressView, View.VISIBLE);
            view.setProgressBar(progressView, 100, pct, false);
        } else {
            view.setViewVisibility(percentView, View.GONE);
            view.setViewVisibility(progressView, View.GONE);
        }
        long time = q.optLong("updated",0);
        String note = q.optString("note","");
        if (time > 0) {
            String ts = DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(time*1000));
            if (!note.isEmpty()) {
                note = ts + " · " + note;
            } else {
                String prefix = hasRatio
                    ? (total >= 1024
                        ? String.format(Locale.getDefault(), "共 %.1f GB", total / 1024)
                        : String.format(Locale.getDefault(), "共 %.0f MB", total))
                    : "";
                note = prefix.isEmpty() ? ts + " 更新" : prefix + " · " + ts;
            }
        } else if (note.isEmpty()) {
            note = new File(directory(ctx), "request.json").exists() ? "等待更新" : "请打开应用保存账号";
        }
        view.setTextViewText(resource(ctx,"id","camp_quota_note"),note);
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open != null) view.setOnClickPendingIntent(resource(ctx,"id","camp_quota_root"),
            PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        AppWidgetManager.getInstance(ctx).updateAppWidget(ids(ctx),view);
    }

    private static native void refresh(Context ctx, String path);

    public static final class Refresh extends JobService {
        private final java.util.Set<Integer> active = java.util.concurrent.ConcurrentHashMap.newKeySet();
        @Override public boolean onStartJob(JobParameters params) {
            if (ids(this).length == 0) { changed(this); return false; }
            active.add(params.getJobId());
            worker.execute(() -> {
                boolean retry = false;
                try {
                    if (!active.contains(params.getJobId()) || ids(this).length == 0) return;
                    System.loadLibrary("nsh");
                    refresh(getApplicationContext(), directory(this).getAbsolutePath());
                    JSONObject q = read(this, "quota.json");
                    String note = q.optString("note", "");
                    // Ask JobScheduler to retry with backoff on transient refresh failures.
                    retry = params.getJobId() == IMMEDIATE && ("更新失败".equals(note) || "请求超时".equals(note));
                    if (ids(this).length > 0) draw(this);
                } finally {
                    if (active.remove(params.getJobId())) jobFinished(params, retry);
                }
            });
            return true;
        }
        @Override public boolean onStopJob(JobParameters params) {
            active.remove(params.getJobId());
            return ids(this).length > 0;
        }
    }
}
