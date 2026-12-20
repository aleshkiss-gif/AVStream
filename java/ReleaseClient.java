package ru.aleshkiss.avstream;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.function.IntConsumer;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/** Blocking operations for a worker thread. Neither method starts an installer. */
public final class ReleaseClient {
    private ReleaseClient() {}

    private static final String APP = "ru.aleshkiss.avstream";
    private static final String SIGNER =
            "13145a23f0378c1ab57e9bd4b8aa36cc8b4f9aaa82a6868e0f53fe3a9fc10890";
    private static final String REPO = "aleshkiss-gif/AVStream";
    private static final String LATEST =
            "https://api.github.com/repos/" + REPO + "/releases/latest";
    private static final String ASSETS = "https://github.com/" + REPO + "/releases/download/";
    private static final int MAX_METADATA = 2 * 1024 * 1024;
    private static final int MAX_APK = 160 * 1024 * 1024;
    private static final String PART = "(?:0|[1-9][0-9]{0,8})";
    private static final Pattern VERSION = Pattern.compile(PART + "\\." + PART + "\\." + PART);
    private static final String BAD_RELEASE = "Не удалось проверить данные выпуска AVStream.";

    public static final class Release {
        public final String version;
        public final String notes;
        public final long size;
        // GitHub has no Android version code. Only trust the downloaded, signed APK.
        public volatile int code = -1;
        private final String url;
        private final byte[] digest;

        private Release(String version, String notes, long size, String url, byte[] digest) {
            this.version = version;
            this.notes = notes;
            this.size = size;
            this.url = url;
            this.digest = digest;
        }
    }

    /** Returns null only when a valid published stable release is not newer. */
    public static Release check(Context context) throws IOException {
        PackageInfo current = installed(context);
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        get(LATEST, body, null, null);
        return parse(new String(body.toByteArray(), StandardCharsets.UTF_8), current.versionName);
    }

    static int compareVersions(String a, String b) throws IOException {
        if (a == null || b == null || !VERSION.matcher(a).matches() || !VERSION.matcher(b).matches())
            throw new IOException("Не удалось сравнить версии AVStream.");
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int order = Integer.compare(Integer.parseInt(x[i]), Integer.parseInt(y[i]));
            if (order != 0) return order;
        }
        return 0;
    }

    static Release parse(String json, String installedVersion) throws IOException {
        try {
            JSONObject item = new JSONObject(json);
            if (!Boolean.FALSE.equals(item.opt("draft")) || !Boolean.FALSE.equals(item.opt("prerelease")))
                throw new IOException("Выпуск AVStream ещё не готов к установке.");
            String tag = item.getString("tag_name");
            String version = tag.startsWith("v") ? tag.substring(1) : tag;
            if (compareVersions(version, installedVersion) <= 0) return null;
            String name = "AVStream-" + version + ".apk";
            String expectedUrl = ASSETS + tag + "/" + name;
            JSONArray assets = item.getJSONArray("assets");
            JSONObject apk = null;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject a = assets.getJSONObject(i);
                if (!name.equals(a.optString("name"))) continue;
                if (apk != null) throw new IOException(BAD_RELEASE);
                apk = a;
            }
            if (apk == null || !"uploaded".equals(apk.optString("state")))
                throw new IOException("Выпуск найден, но файл обновления пока недоступен.");
            // Construct the exact URL from a fixed repository and a validated numeric tag.
            if (!expectedUrl.equals(apk.getString("browser_download_url"))) throw new IOException(BAD_RELEASE);
            Object sizeValue = apk.opt("size");
            if (!(sizeValue instanceof Integer || sizeValue instanceof Long)) throw new IOException(BAD_RELEASE);
            long size = ((Number) sizeValue).longValue();
            if (size <= 0 || size > MAX_APK) throw new IOException("Недопустимый размер обновления.");
            String sha = apk.optString("digest", "");
            if (!sha.matches("sha256:[0-9A-Fa-f]{64}"))
                throw new IOException("GitHub не предоставил контрольную сумму APK.");
            String notes = item.isNull("body") ? "" : item.optString("body", "");
            // Render as plain text in the TV UI, never as HTML or Markdown.
            notes = notes.replace("\r", "").replaceAll("[\\p{Cf}\\p{Cc}&&[^\\n]]", " ").trim();
            int sources = notes.lastIndexOf("\n\nИсходный код https://github.com/" + REPO + "/tree/");
            if (sources >= 0 && notes.indexOf('\n', sources + 2) < 0) notes = notes.substring(0, sources).trim();
            if (notes.length() > 2000) notes = notes.substring(0, 1999) + "…";
            return new Release(version, notes, size, expectedUrl, unhex(sha.substring(7)));
        } catch (JSONException e) {
            throw new IOException(BAD_RELEASE, e);
        }
    }

    /** Returns a private, verified file. The caller must delete it when installation is staged. */
    public static File download(Context context, Release release, IntConsumer progress) throws IOException {
        if (release == null || compareVersions(release.version, installed(context).versionName) <= 0)
            throw new IOException("Эта версия уже установлена или устарела.");
        File dir = new File(context.getCacheDir(), "updates");
        if ((!dir.isDirectory() && !dir.mkdirs()) || dir.getUsableSpace() < release.size + 8L * 1024 * 1024)
            throw new IOException("Недостаточно места для загрузки обновления.");
        File file = File.createTempFile("AVStream-", ".apk", dir);
        boolean keep = false;
        try {
            if (progress != null) progress.accept(0);
            try (FileOutputStream out = new FileOutputStream(file)) {
                get(release.url, out, release, progress);
                out.getFD().sync();
            }
            if (file.length() != release.size) throw new IOException("Файл загружен не полностью.");
            verify(context, file, release);
            if (progress != null) progress.accept(100);
            keep = true;
            return file;
        } finally {
            if (!keep) file.delete();
        }
    }

    private static PackageInfo installed(Context context) throws IOException {
        if (!APP.equals(context.getPackageName())) throw new IOException("Неизвестное приложение.");
        try {
            return context.getPackageManager().getPackageInfo(APP, PackageManager.GET_SIGNING_CERTIFICATES);
        } catch (PackageManager.NameNotFoundException e) {
            throw new IOException("Не удалось проверить установленную версию.", e);
        }
    }

    private static Signature signer(PackageInfo info) throws IOException {
        Signature[] certs = info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        if (certs == null || certs.length != 1 || certs[0] == null ||
                !MessageDigest.isEqual(unhex(SIGNER), sha256().digest(certs[0].toByteArray())))
            throw new IOException("Подпись APK не совпадает с подписью AVStream.");
        return certs[0];
    }

    private static void verify(Context context, File file, Release release) throws IOException {
        PackageInfo local = installed(context);
        PackageInfo next = context.getPackageManager().getPackageArchiveInfo(
                file.getAbsolutePath(), PackageManager.GET_SIGNING_CERTIFICATES);
        if (next == null || !APP.equals(next.packageName) || !release.version.equals(next.versionName))
            throw new IOException("Загруженный APK не соответствует выпуску AVStream.");
        if (compareVersions(next.versionName, local.versionName) <= 0 ||
                next.getLongVersionCode() <= local.getLongVersionCode() ||
                next.getLongVersionCode() > Integer.MAX_VALUE)
            throw new IOException("Номер новой сборки должен быть выше установленного.");
        if (!signer(local).equals(signer(next))) throw new IOException("Подписи сборок различаются.");
        release.code = (int) next.getLongVersionCode();
    }

    private static byte[] unhex(String hex) {
        byte[] bytes = new byte[hex.length() / 2];
        for (int i = 0; i < bytes.length; i++)
            bytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        return bytes;
    }

    private static MessageDigest sha256() throws IOException {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IOException("Проверка SHA-256 недоступна.", e);
        }
    }

    static URL assetRedirect(String location) throws IOException {
        if (location != null && location.length() <= 16384) {
            try {
                URI u = new URI(location);
                String host = u.getHost();
                if ("https".equalsIgnoreCase(u.getScheme()) && u.getRawUserInfo() == null &&
                        u.getRawFragment() == null && (u.getPort() == -1 || u.getPort() == 443) &&
                        ("release-assets.githubusercontent.com".equalsIgnoreCase(host) ||
                         "objects.githubusercontent.com".equalsIgnoreCase(host) ||
                         "github-releases.githubusercontent.com".equalsIgnoreCase(host)))
                    return u.toURL();
            } catch (URISyntaxException ignored) {
                // Never include signed redirect URLs in user-visible errors.
            }
        }
        throw new IOException("GitHub перенаправил загрузку на неизвестный адрес.");
    }

    private static void ensureTime(long deadline) throws IOException {
        if (Thread.currentThread().isInterrupted()) throw new InterruptedIOException("Загрузка отменена.");
        if (System.nanoTime() - deadline >= 0) throw new IOException("Время ожидания GitHub истекло.");
    }

    private static void get(String url, OutputStream out, Release apk, IntConsumer progress) throws IOException {
        boolean metadata = apk == null;
        long deadline = System.nanoTime() + (metadata ? 25L : 240L) * 1_000_000_000L;
        long limit = metadata ? MAX_METADATA : apk.size;
        URL target = new URL(url);
        for (int hop = 0; hop <= 3; hop++) {
            ensureTime(deadline);
            HttpsURLConnection c = (HttpsURLConnection) target.openConnection();
            try {
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setConnectTimeout(8000);
                c.setReadTimeout(12000);
                c.setRequestProperty("User-Agent", "AVStream-TV");
                c.setRequestProperty("Accept-Encoding", "identity");
                c.setRequestProperty("Accept", metadata ? "application/vnd.github+json" : "application/octet-stream");
                if (metadata) c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
                int status = c.getResponseCode();
                if (!metadata && (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)) {
                    target = assetRedirect(c.getHeaderField("Location"));
                    continue;
                }
                if (status == 404 && metadata)
                    throw new IOException("Канал обновлений пока недоступен. Проверьте позже.");
                if (status == 403 || status == 429)
                    throw new IOException("GitHub временно ограничил доступ. Повторите позже.");
                if (status != 200) throw new IOException("GitHub вернул ошибку " + status + ".");
                long length = c.getContentLengthLong();
                if (length > limit || (!metadata && length >= 0 && length != limit))
                    throw new IOException("Размер ответа GitHub не совпадает с ожидаемым.");
                MessageDigest hash = metadata ? null : sha256();
                try (InputStream input = c.getInputStream()) {
                    byte[] bytes = new byte[65536];
                    long total = 0;
                    int last = 0;
                    while (true) {
                        ensureTime(deadline);
                        int count = input.read(bytes);
                        if (count < 0) break;
                        total += count;
                        if (total > limit) throw new IOException("Превышен допустимый размер файла.");
                        if (hash != null) hash.update(bytes, 0, count);
                        out.write(bytes, 0, count);
                        if (!metadata && progress != null) {
                            int percent = (int) Math.min(99, total * 100 / limit);
                            if (percent > last) progress.accept(last = percent);
                        }
                    }
                    ensureTime(deadline);
                    if (!metadata && (total != limit || !MessageDigest.isEqual(apk.digest, hash.digest())))
                        throw new IOException("Контрольная сумма или размер APK не совпали.");
                }
                return;
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Слишком много перенаправлений при загрузке.");
    }
}
