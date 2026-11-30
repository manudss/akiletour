package app.akiletour;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Log;

/** Coque minimale : une WebView qui charge l'application hors ligne (assets/index.html). */
public class MainActivity extends Activity {
    private WebView web;

    /** Pont JavaScript : copier, partager, garder l'écran allumé. */
    public class Bridge {
        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(new Runnable() { public void run() {
                android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_SEND);
                i.setType("text/plain"); i.putExtra(android.content.Intent.EXTRA_TEXT, text);
                startActivity(android.content.Intent.createChooser(i, "Exporter Akiletour?"));
            }});
        }
        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(new Runnable() { public void run() {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                cm.setPrimaryClip(android.content.ClipData.newPlainText("Akiletour", text));
            }});
        }

        /** Enregistre l'état tout de suite dans un fichier privé (écriture complète puis renommage). */
        @JavascriptInterface
        public synchronized boolean saveState(String json) {
            try {
                java.io.File dir = getFilesDir(), tmp = new java.io.File(dir, "state.json.tmp"), dst = new java.io.File(dir, "state.json");
                java.io.FileOutputStream o = new java.io.FileOutputStream(tmp);
                try { o.write(json.getBytes("UTF-8")); o.flush(); o.getFD().sync(); } finally { o.close(); }
                return tmp.renameTo(dst);
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public synchronized String loadState() {
            try {
                java.io.File f = new java.io.File(getFilesDir(), "state.json");
                if (!f.exists()) return "";
                java.io.FileInputStream in = new java.io.FileInputStream(f);
                try {
                    java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                    return b.toString("UTF-8");
                } finally { in.close(); }
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(new Runnable() {
                public void run() {
                    Window w = getWindow();
                    if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#FFF3D6"));
        getWindow().setNavigationBarColor(Color.parseColor("#FFF3D6"));
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#FFF3D6"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Android");
        SyncBridge pont = new SyncBridge(this);
        pont.setEmetteur(new SyncBridge.Emetteur() {
            public void envoyer(final String js) { web.post(new Runnable() { public void run() { web.evaluateJavascript(js, null); } }); }
        });
        web.addJavascriptInterface(pont, "AndroidSync");
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) {
                /* Trace de (re)chargement : un espion de test qui se tait sans que la page
                   ait ete rechargee volontairement indique une reinstanciation du moteur. */
                Log.i("akiletour", "page chargee : " + url);
            }
        });
        /* Android 15+ (cible 35 et plus) dessine l'application sous les barres système :
           on réserve la place des barres, de l'encoche et du clavier avec un conteneur crème. */
        final FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#FFF3D6"));
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                int l, t, r, bt, kb = 0;
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    android.graphics.Insets k = in.getInsets(WindowInsets.Type.ime());
                    l = i.left; t = i.top; r = i.right; bt = i.bottom;
                    kb = Math.max(0, k.bottom - i.bottom);
                    /* Le clavier ne redimensionne pas la WebView : la page réserve elle-même la place. */
                    final float d = getResources().getDisplayMetrics().density;
                    final int kbCss = Math.round(kb / d);
                    /* Android 15+ (bord à bord) : la page réserve la place du clavier. Avant : la fenêtre se redimensionne, la page ne réserve rien. */
                    web.evaluateJavascript("window.__kb && window.__kb(" + (Build.VERSION.SDK_INT >= 35 ? kbCss : 0) + ")", null);
                } else {
                    l = in.getSystemWindowInsetLeft(); t = in.getSystemWindowInsetTop();
                    r = in.getSystemWindowInsetRight(); bt = in.getSystemWindowInsetBottom();
                }
                v.setPadding(l, t, r, bt);
                return in;
            }
        });
        if (Build.VERSION.SDK_INT >= 35) getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        else getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setContentView(root);
        /* Android 13+ : le geste retour passe par ce rappel (onBackPressed n'est plus appelé avec la cible 36). */
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new android.window.OnBackInvokedCallback() { public void onBackInvoked() { goBack(); } });
        }
        web.loadUrl("file:///android_asset/index.html");
    }

    private void goBack() {
        web.evaluateJavascript("window.__back ? window.__back() : false", new ValueCallback<String>() {
            public void onReceiveValue(String v) {
                if (!"true".equals(v)) finish();
            }
        });
    }

    @Override
    public void onBackPressed() { goBack(); }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }
}

