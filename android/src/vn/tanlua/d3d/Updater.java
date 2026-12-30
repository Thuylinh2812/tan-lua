package vn.tanlua.d3d;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Cầu nối JS -> native để cập nhật APK ngay trong app (window.TanLuaNative.update()), không cần mở trình duyệt.
 * Chỉ tải ĐÚNG địa chỉ đã đóng gói sẵn lúc build (R.string.apk_url, trang Releases của chính kho này) -
 * JS không truyền được địa chỉ khác vào, để không ai lợi dụng bắt app tải/cài file khác.
 * Luôn phải người dùng tự bấm "Cài đặt" ở hộp thoại hệ thống của Android; bản vỏ này không tự cài được và không nên tự cài.
 */
public class Updater {
    private final Activity act;
    private final WebView web;
    private volatile boolean busy;

    Updater(Activity act, WebView web) { this.act = act; this.web = web; }

    static File apkFile(android.content.Context ctx) { return new File(ctx.getFilesDir(), "update.apk"); }

    // Không dùng biểu thức lambda: dự án biên dịch bằng -source 8 với bootclasspath chỉ có android.jar (không có lớp
    // java.lang.invoke của JDK), lambda/method reference cần invokedynamic nên có thể làm trình biên dịch lỗi tuỳ máy dựng.
    private void js(final String code) { act.runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(code, null); } }); }
    private void progress(int pct) { js("window.__apkProgress && window.__apkProgress(" + pct + ")"); }
    private void error(String why) { js("window.__apkError && window.__apkError(" + org.json.JSONObject.quote(why) + ")"); }

    /**
     * Android 8 (API 26)+ mới có canRequestPackageInstalls(). Bản SDK lúc biên dịch không chắc đủ mới
     * (javac dùng android.jar của máy dựng), nên gọi bằng phản chiếu (reflection) thay vì gọi thẳng,
     * để luôn biên dịch được trên mọi bản SDK; máy thật cứ theo android.os.Build.VERSION.SDK_INT mà quyết định có gọi hay không.
     */
    private boolean canInstall() {
        if (Build.VERSION.SDK_INT < 26) return true;
        try { return (Boolean) act.getPackageManager().getClass().getMethod("canRequestPackageInstalls").invoke(act.getPackageManager()); }
        catch (Exception e) { return true; } // không gọi được thì cứ thử tải/cài, Android tự chặn và tự báo nếu thật sự chưa được phép
    }

    @android.webkit.JavascriptInterface
    public void update() {
        if (busy) return;
        // Android 8+: mỗi app phải được người dùng tự bật "Cho phép cài đặt ứng dụng không rõ nguồn gốc" một lần.
        // Kiểm tra trước khi tải để khỏi tốn dữ liệu mạng nếu chưa bật được.
        if (!canInstall()) {
            js("window.__apkNeedPerm && window.__apkNeedPerm()");
            try { act.startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.parse("package:" + act.getPackageName()))); }
            catch (Exception e) { error("Máy này không mở được màn hình cấp quyền cài đặt."); }
            return;
        }
        busy = true;
        new Thread(new Runnable() { public void run() { download(); } }, "tanlua-updater").start();
    }

    private void download() {
        File dst = apkFile(act), tmp = new File(dst.getParentFile(), dst.getName() + ".part");
        HttpURLConnection c = null;
        try {
            String url = act.getString(R.string.apk_url);
            if (url == null || url.isEmpty()) throw new IOException("Bản này chưa gắn địa chỉ tải cập nhật.");
            c = open(url, 0);
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("Máy chủ trả lỗi " + code);
            long total = c.getContentLength(); // int (đủ dùng, APK không bao giờ tới 2GB); getContentLengthLong() cần API 24 trở lên, tránh để luôn biên dịch được
            InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(tmp);
            try {
                byte[] buf = new byte[64 * 1024]; long got = 0; int n, lastPct = -1;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n); got += n;
                    int pct = total > 0 ? (int) Math.min(99, got * 100 / total) : -1;
                    if (pct != lastPct) { lastPct = pct; progress(pct); }
                }
            } finally { in.close(); out.close(); }
            if (tmp.length() < 1024) throw new IOException("File tải về rỗng hoặc quá nhỏ.");
            dst.delete(); if (!tmp.renameTo(dst)) throw new IOException("Không ghi được file vào bộ nhớ app.");
            progress(100);
            act.runOnUiThread(new Runnable() { public void run() { install(); } });
        } catch (Exception e) {
            tmp.delete();
            error("Tải cập nhật lỗi: " + (e.getMessage() == null ? e.toString() : e.getMessage()));
        } finally { if (c != null) c.disconnect(); busy = false; }
    }

    /** HttpURLConnection đôi khi không tự theo được chuyển hướng khác máy chủ (GitHub Releases -> kho lưu file nhị phân); tự theo tối đa vài lần. */
    private HttpURLConnection open(String url, int hop) throws IOException {
        if (hop > 5) throw new IOException("Chuyển hướng quá nhiều lần.");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true); c.setConnectTimeout(15000); c.setReadTimeout(20000);
        int code = c.getResponseCode();
        if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
            String loc = c.getHeaderField("Location"); c.disconnect();
            if (loc == null) throw new IOException("Thiếu địa chỉ chuyển hướng.");
            return open(loc, hop + 1);
        }
        return c;
    }

    private void install() {
        try {
            Uri uri = Uri.parse("content://" + act.getPackageName() + ".fileprovider/" + apkFile(act).getName());
            Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Exception e) { error("Không mở được hộp thoại cài đặt. Hãy tải lại ứng dụng bằng trình duyệt."); }
    }
}
