package ru.aleshkiss.avstream;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import java.util.function.Consumer;

/** One user-initiated installation. Only the foreground UI may open the system prompt. */
public final class InstallBridge extends BroadcastReceiver {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static Request current;

    private static final class Request {
        final Activity activity;
        final PackageInstaller installer;
        final Consumer<String> status;
        final String action;
        final Runnable timeout = () -> finish(this, false, "Время установки истекло");
        int sessionId = -1;
        PendingIntent callback;
        boolean prompted;

        Request(Activity activity, Consumer<String> status) {
            this.activity = activity;
            this.installer = activity.getPackageManager().getPackageInstaller();
            this.status = status;
            this.action = activity.getPackageName() + ".INSTALL." + UUID.randomUUID();
        }

        boolean foreground() {
            return !activity.isFinishing() && !activity.isDestroyed() && activity.hasWindowFocus();
        }
    }

    /** Called on the main thread with a verified private APK after explicit confirmation. */
    public static void install(Activity activity, File apk, Consumer<String> status) {
        if (apk == null || !new File(activity.getCacheDir(), "updates").equals(apk.getParentFile())
                || !apk.getName().startsWith("AVStream-") || !apk.getName().endsWith(".apk")) {
            status.accept("Неверный файл обновления");
            return;
        }
        if (current != null) {
            apk.delete();
            status.accept("Установка уже выполняется");
            return;
        }
        try {
            Request request = new Request(activity, status);
            current = request;
            new Thread(() -> stage(request, apk), "AVStream-install").start();
        } catch (RuntimeException error) {
            current = null;
            apk.delete();
            status.accept("Не удалось запустить установщик");
        }
    }

    private static void stage(Request request, File apk) {
        int id = -1;
        try {
            long size = apk.length();
            if (size <= 0) throw new IOException();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                    PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(request.activity.getPackageName());
            params.setSize(size);
            if (Build.VERSION.SDK_INT >= 31) {
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            }
            id = request.installer.createSession(params);
            try (PackageInstaller.Session session = request.installer.openSession(id);
                 FileInputStream in = new FileInputStream(apk);
                 OutputStream out = session.openWrite("base.apk", 0, size)) {
                byte[] buffer = new byte[65536];
                long copied = 0;
                int count;
                while ((count = in.read(buffer)) != -1) {
                    out.write(buffer, 0, count);
                    copied += count;
                }
                if (copied != size) throw new IOException();
                session.fsync(out);
            }
        } catch (IOException | RuntimeException error) {
            abandon(request, id);
            MAIN.post(() -> finish(request, false, "Не удалось подготовить обновление"));
            return;
        } finally {
            apk.delete();
        }
        final int sessionId = id;
        MAIN.post(() -> commit(request, sessionId));
    }

    private static void commit(Request request, int id) {
        if (current != request) {
            abandon(request, id);
            return;
        }
        request.sessionId = id;
        try (PackageInstaller.Session session = request.installer.openSession(id)) {
            if (!request.foreground() || !request.activity.getPackageManager().canRequestPackageInstalls()) {
                finish(request, false, "Установка отменена");
                return;
            }
            Intent target = new Intent(request.activity, InstallBridge.class).setAction(request.action);
            // Android fills in the status twice, first for confirmation and then for completion.
            int flags = PendingIntent.FLAG_CANCEL_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            request.callback = PendingIntent.getBroadcast(request.activity, id, target, flags);
            session.commit(request.callback.getIntentSender());
            MAIN.postDelayed(request.timeout, 180000);
        } catch (IOException | RuntimeException error) {
            finish(request, false, "Не удалось запустить установщик");
        }
    }

    @Override public void onReceive(Context context, Intent intent) {
        Request request = current;
        if (request == null || request.callback == null || !request.action.equals(intent.getAction())
                || intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, request.sessionId) != request.sessionId) {
            return;
        }
        int result = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (result == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            if (request.prompted) return;
            try {
                Intent prompt = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (!request.foreground() || prompt == null
                        || (prompt.getPackage() == null && prompt.getComponent() == null)
                        || prompt.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, request.sessionId) != request.sessionId) {
                    finish(request, false, "Установка отменена");
                    return;
                }
                request.prompted = true;
                request.activity.startActivity(prompt);
            } catch (RuntimeException error) {
                finish(request, false, "Не удалось открыть подтверждение Android");
            }
            return;
        }
        String message;
        switch (result) {
            case PackageInstaller.STATUS_SUCCESS: message = "Обновление установлено"; break;
            case PackageInstaller.STATUS_FAILURE_ABORTED: message = "Установка отменена"; break;
            case PackageInstaller.STATUS_FAILURE_STORAGE: message = "Недостаточно места"; break;
            case PackageInstaller.STATUS_FAILURE_BLOCKED: message = "Android заблокировал установку"; break;
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
            case PackageInstaller.STATUS_FAILURE_INVALID: message = "Обновление несовместимо"; break;
            default: message = "Не удалось установить обновление";
        }
        finish(request, result == PackageInstaller.STATUS_SUCCESS, message);
    }

    private static void abandon(Request request, int id) {
        if (id < 0) return;
        try { request.installer.abandonSession(id); } catch (RuntimeException ignored) {}
    }

    private static void finish(Request request, boolean success, String message) {
        if (current != request) return;
        current = null;
        MAIN.removeCallbacks(request.timeout);
        if (request.callback != null) request.callback.cancel();
        if (!success) abandon(request, request.sessionId);
        request.status.accept(message);
    }
}
