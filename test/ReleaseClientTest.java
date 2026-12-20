package ru.aleshkiss.avstream;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLStreamHandler;
import java.security.cert.Certificate;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.IntConsumer;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Standalone JVM test. Supply org.json:json:20250517 before Android 34 android.jar
 * on the runtime classpath. Run in its own JVM, all HTTPS responses are synthetic.
 * The Android platform must separately validate the signers and package identity.
 */
public final class ReleaseClientTest {
    private static final String CDN = "https://release-assets.githubusercontent.com/asset?dummy=1";
    private static final String APK = "AVStream-1.10.0.apk";
    private static final String ASSET = "https://github.com/aleshkiss-gif/AVStream/releases/download/v1.10.0/" + APK;
    private static final String SHA = "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    private static final String LOCAL = "1.9.9";
    private static final byte[] ABC = {97, 98, 99};
    private static int checked;
    private static final ArrayDeque<Response> responses = new ArrayDeque<>();

    private static JSONObject asset() throws Exception {
        return new JSONObject().put("name", APK).put("browser_download_url", ASSET)
                .put("state", "uploaded").put("size", 3).put("digest", SHA);
    }

    private static JSONObject entry(JSONObject asset) throws Exception {
        return new JSONObject().put("tag_name", "v1.10.0").put("draft", false)
                .put("prerelease", false).put("body", "Первая строка\r\nВторая строка\n\n"
                        + "Исходный код https://github.com/aleshkiss-gif/AVStream/tree/example")
                .put("assets", new JSONArray().put(new JSONObject().put("name", "sources.zip")).put(asset));
    }

    private interface Step { void run() throws Exception; }
    private static void expect(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
        checked++;
    }
    private static void reject(String label, Step step) throws Exception {
        try {
            step.run();
        } catch (IOException expected) {
            checked++;
            return;
        }
        throw new AssertionError("Unexpected success: " + label);
    }

    private static void metadata() throws Exception {
        String text = entry(asset()).toString();
        ReleaseClient.Release r = ReleaseClient.parse(text, LOCAL);
        expect(r.version.equals("1.10.0") && r.size == 3 && r.code == -1, "Version, size, unsigned code");
        expect("Первая строка\nВторая строка".equals(r.notes), "Notes and source footer");
        expect(ReleaseClient.parse(text, "1.10.0") == null, "Current version");
        expect(ReleaseClient.parse(text, "2.0.0") == null, "Older version");
        expect(ReleaseClient.parse(text.replace("v1.10.0", "1.10.0"), LOCAL) != null, "Unprefixed tag");
        expect(ReleaseClient.compareVersions("1.10.0", "1.9.99") > 0, "Numeric order");
        reject("Malformed body", () -> ReleaseClient.parse("not JSON", LOCAL));
        for (String tag : Arrays.asList("../1.10.0", "v1.010.0", "v1.10.0-beta", "1.2", "v1.9.1000000000"))
            reject("Tag " + tag, () -> ReleaseClient.parse(entry(asset()).put("tag_name", tag).toString(), LOCAL));
        for (String key : Arrays.asList("draft", "prerelease"))
            reject(key, () -> ReleaseClient.parse(entry(asset()).put(key, true).toString(), LOCAL));
        reject("Duplicate APK", () -> {
            JSONObject item = entry(asset());
            item.getJSONArray("assets").put(asset());
            ReleaseClient.parse(item.toString(), LOCAL);
        });
        for (Object[] field : new Object[][] {
                {"digest", JSONObject.NULL}, {"digest", "sha256:00"}, {"digest", SHA.replace("sha256", "md5")},
                {"size", 0}, {"size", 1.5}, {"size", "3"}, {"size", 200000000}, {"state", "starter"},
                {"name", "AVStream-1.9.0.apk"}, {"browser_download_url", ASSET + "?redirect=yes"},
                {"browser_download_url", ASSET.replace("/aleshkiss-gif/", "/another/")}
        }) reject("Asset " + field[0], () -> ReleaseClient.parse(
                entry(asset().put((String) field[0], field[1])).toString(), LOCAL));
    }

    private static final class Response extends HttpsURLConnection {
        final byte[] data;
        final String redirect;
        final long length;

        Response(String endpoint, int status, String location, byte[] payload, long declaredLength) throws Exception {
            super(new URL(endpoint));
            responseCode = status;
            redirect = location;
            data = payload;
            length = declaredLength;
            responses.add(this);
        }
        public void connect() {}
        public void disconnect() {}
        public boolean usingProxy() {return false;}
        public String getCipherSuite() {return null;}
        public Certificate[] getLocalCertificates() {return null;}
        public Certificate[] getServerCertificates() {return null;}
        public int getResponseCode() {
            expect(!getInstanceFollowRedirects() && getConnectTimeout() > 0 && getReadTimeout() > 0,
                    "Bounded connection and manual redirects");
            expect(getRequestProperty("Authorization") == null, "No credentials");
            return responseCode;
        }
        public String getHeaderField(String name) {return "Location".equals(name) ? redirect : null;}
        public long getContentLengthLong() {return length;}
        public InputStream getInputStream() {return new ByteArrayInputStream(data);}
    }

    private static byte[] transfer(ReleaseClient.Release r, IntConsumer progress) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        Method get = ReleaseClient.class.getDeclaredMethod("get", String.class, OutputStream.class,
                ReleaseClient.Release.class, IntConsumer.class);
        get.setAccessible(true);
        try {
            get.invoke(null, ASSET, bytes, r, progress);
        } catch (InvocationTargetException e) {
            if (e.getCause() instanceof IOException) throw (IOException) e.getCause();
            throw e;
        }
        return bytes.toByteArray();
    }

    private static void transport() throws Exception {
        URL.setURLStreamHandlerFactory(protocol -> {
            if (!"https".equals(protocol) && !"http".equals(protocol)) return null;
            return new URLStreamHandler() {
                @Override protected URLConnection openConnection(URL u) {
                    Response next = responses.remove();
                    expect(next.getURL().toString().equals(u.toString()), "Unexpected endpoint");
                    return next;
                }
            };
        });
        ReleaseClient.Release r = ReleaseClient.parse(entry(asset()).toString(), LOCAL);
        for (String location : Arrays.asList(null, "http://objects.githubusercontent.com/asset", CDN + "#x",
                "https://objects.githubusercontent.com:8443/file", "https://user@objects.githubusercontent.com/file",
                "https://objects.githubusercontent.com.attacker.invalid/a", "//github.com/relative"))
            reject("Unsafe redirect", () -> ReleaseClient.assetRedirect(location));
        new Response(ASSET, 302, CDN, null, -1);
        new Response(CDN, 200, null, ABC, 3);
        List<Integer> progress = new ArrayList<>();
        expect(Arrays.equals(transfer(r, progress::add), ABC), "Verified bytes");
        expect(progress.equals(Arrays.asList(99)), "Final completion reserved for APK verification");
        for (byte[] bytes : new byte[][]{{97, 98, 100}, {97, 98}, {97, 98, 99, 100}}) {
            new Response(ASSET, 200, null, bytes, -1);
            reject("Corrupted, short or oversized bytes", () -> transfer(r, null));
        }
        new Response(ASSET, 200, null, ABC, 4);
        reject("Incorrect length header", () -> transfer(r, null));
        new Response(ASSET, 302, "https://evil.invalid/file", null, -1);
        reject("Redirect denied before connection", () -> transfer(r, null));
        new Response(ASSET, 302, CDN, null, -1);
        for (int i = 0; i < 3; i++) new Response(CDN, 302, CDN, null, -1);
        reject("Redirect loop", () -> transfer(r, null));
        for (int status : new int[]{403, 404, 429, 500}) {
            new Response(ASSET, status, null, null, -1);
            reject("HTTP " + status, () -> transfer(r, null));
        }
        expect(responses.isEmpty(), "All test responses consumed");
    }

    public static void main(String[] args) throws Exception {
        metadata();
        transport();
        System.out.println("ReleaseClient offline checks passed: " + checked);
    }
}
