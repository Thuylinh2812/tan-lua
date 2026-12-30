package vn.tanlua.d3d;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Rect;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * Tàn Lửa trên Android: mở trang game toàn màn hình, cầm ngang. Lượt chơi lưu theo tài khoản nên máy nào đăng nhập cũng chơi tiếp.
 * Số sau TanLuaApp/ trong User-Agent là phiên bản vỏ này: trang game dựa vào đó để mời người dùng bản cũ tải bản mới.
 */
public class MainActivity extends Activity {
    private static final int PICK = 7;
    private WebView web;
    private String home;
    private ValueCallback<Uri[]> pick;
    private boolean offline;
    private boolean paused;
    private final Handler pauseHandler = new Handler(Looper.getMainLooper());
    private final Runnable pauseWeb = new Runnable() {
        @Override
        public void run() { if (paused && web != null) web.onPause(); }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        home = getString(R.string.game_url);
        web = new WebView(this);
        web.setBackgroundColor(0xFF101A17);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // giao diện game có cài đặt cỡ chữ riêng; không để cỡ chữ hệ thống phóng to làm tràn màn hình
        int vc = 0;
        try { vc = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { /* bỏ qua */ }
        s.setUserAgentString(s.getUserAgentString() + " TanLuaApp/2 TanLuaBuild/" + vc);
        web.addJavascriptInterface(new Updater(this, web), "TanLuaNative"); // trang game dùng để tự tải và mở hộp cài bản APK mới, không cần mở trình duyệt
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.equals("tanlua:retry")) { open(); return true; }
                if (url.startsWith(home)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { /* không có ứng dụng mở được */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, int code, String desc, String url) {
                // Có mạng nhưng tải lỗi (Wi-Fi công cộng chặn, mạng chập chờn): thử bản đã lưu trong máy một lần trước khi báo mất mạng.
                WebSettings ws = v.getSettings();
                if (ws.getCacheMode() == WebSettings.LOAD_DEFAULT) { ws.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK); v.loadUrl(home); return; }
                offline = true;
                v.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pick != null) pick.onReceiveValue(null);
                pick = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Chọn file lưu"), PICK); } catch (Exception e) { pick = null; return false; }
                return true;
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF101A17);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        hideBars();
        fitKeyboard(root);
        if (state != null) web.restoreState(state);
        else open();
    }

    /**
     * Cửa sổ toàn màn hình làm Android bỏ qua adjustResize: bàn phím đè lên ô nhập (nhất là khi cầm ngang).
     * Tự thu WebView lại vừa phần màn hình phía trên bàn phím; trang game sẽ đưa ô đang nhập vào chỗ thấy được.
     */
    private void fitKeyboard(final FrameLayout root) {
        root.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener() {
            private final Rect r = new Rect();
            private final int[] at = new int[2];
            private int last = Integer.MIN_VALUE;

            @Override
            public void onGlobalLayout() {
                int full = root.getHeight();
                if (full <= 0) return;
                root.getWindowVisibleDisplayFrame(r);
                root.getLocationOnScreen(at);
                int seen = Math.min(full, r.bottom - at[1]);
                boolean kb = full - seen > full * 0.18f;
                int h = kb ? Math.max(seen, 1) : ViewGroup.LayoutParams.MATCH_PARENT;
                if (h == last) return;
                last = h;
                ViewGroup.LayoutParams lp = web.getLayoutParams();
                lp.height = h;
                web.setLayoutParams(lp);
                if (!kb) hideBars();
            }
        });
    }

    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                return;
            }
        }
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    /** Có mạng thì tải bản mới nhất, mất mạng thì dùng bản đã lưu trong máy. */
    private void open() {
        offline = false;
        web.getSettings().setCacheMode(online() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        web.loadUrl(home);
    }

    private boolean online() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        NetworkInfo n = cm == null ? null : cm.getActiveNetworkInfo();
        return n != null && n.isConnected();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.tanluaBack ? window.tanluaBack() : false)", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == PICK && pick != null) { pick.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); pick = null; return; }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) hideBars();
    }

    @Override
    protected void onPause() {
        paused = true;
        pauseHandler.removeCallbacks(pauseWeb);
        web.evaluateJavascript(
            "(function(){try{if(window.__game){__game.save&&__game.save.auto();__game.cloud&&__game.cloud.flush();}}catch(e){}return 'ok';})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String v) {
                    if (paused) { pauseHandler.removeCallbacks(pauseWeb); pauseHandler.postDelayed(pauseWeb, 120); }
                }
            }
        );
        // Chốt tối đa 380ms nếu WebView bận để không kéo dài vòng đời onPause.
        pauseHandler.postDelayed(pauseWeb, 380);
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        paused = false;
        pauseHandler.removeCallbacks(pauseWeb);
        web.onResume();
        hideBars();
        if (!online()) return;
        // Mở app lúc mất mạng thì đang dùng bản lưu trong máy: có mạng lại thì về tải bình thường (trang game tự nối lại tài khoản).
        web.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
        if (offline) open();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        paused = false;
        pauseHandler.removeCallbacks(pauseWeb);
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web); // destroy() khi còn gắn vào cây view có thể để lại view chết
        web.destroy();
        super.onDestroy();
    }

    private static final String OFFLINE = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
        + "<body style='margin:0;height:100vh;display:grid;place-items:center;background:#101a17;color:#f4ecd8;font:600 17px sans-serif;text-align:center'>"
        + "<div style='padding:24px'><h1 style='color:#ffb347;font-size:34px;margin:0 0 12px'>Tàn Lửa 3D</h1>"
        + "<p>Chưa tải được game. Lần đầu mở cần có mạng (Wi-Fi hoặc 4G).</p>"
        + "<p><a href='tanlua:retry' style='display:inline-block;margin-top:12px;padding:14px 26px;border-radius:12px;background:#ff9a3d;color:#2a1306;text-decoration:none;font-weight:800'>Thử lại</a></p></div>";
}
