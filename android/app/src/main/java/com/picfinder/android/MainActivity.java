package com.picfinder.android;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.*;
import java.util.Collections;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends ComponentActivity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME = ORIGIN + "/assets/index.html";
    private static final String PHOTOS = "https://picfinder-gfiq.onrender.com/v1/photos/";
    private WebView gallery;
    private ValueCallback<Uri[]> pending;
    private String backup;
    private PhotoLibraryBridge library;

    private final ActivityResultLauncher<PickVisualMediaRequest> picker =
        registerForActivityResult(new ActivityResultContracts.PickMultipleVisualMedia(100), uris -> {
            if (pending == null) return;
            Uri[] photos = uris.stream().filter(u -> "content".equals(u.getScheme())).limit(100).toArray(Uri[]::new);
            pending.onReceiveValue(photos.length == 0 ? null : photos);
            pending = null;
        });
    private final ActivityResultLauncher<String> save =
        registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"), uri -> {
            String content = backup;
            backup = null;
            if (uri == null || content == null) return;
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new java.io.IOException();
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                } catch (Exception ex) {
                    runOnUiThread(() -> Toast.makeText(this, "Kunde inte spara kopian", Toast.LENGTH_LONG).show());
                }
            }).start();
        });

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        gallery = new WebView(this);
        gallery.setBackgroundColor(0xff090d20);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xff090d20);
        frame.addView(gallery);
        ViewCompat.setOnApplyWindowInsetsListener(frame, (v, bars) -> {
            Insets safe = bars.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(frame);
        WebSettings settings = gallery.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        gallery.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("data".equals(u.getScheme()) || "blob".equals(u.getScheme())) return null;
                if ("appassets.androidplatform.net".equals(u.getHost()) && "https".equals(u.getScheme()))
                    return loader.shouldInterceptRequest(u);
                // Allow only the JSON API and its CORS preflight. Navigation is
                // still blocked and requests never need third-party cookies.
                if (!request.isForMainFrame()
                    && ("POST".equals(request.getMethod()) || "OPTIONS".equals(request.getMethod()))
                    && ((PHOTOS + "session").equals(u.toString()) || (PHOTOS + "describe").equals(u.toString())
                        || (PHOTOS + "result").equals(u.toString()) || (PHOTOS + "match").equals(u.toString()))) return null;
                if ("https".equals(u.getScheme()) && "GET".equals(request.getMethod())
                   && ("cdn.jsdelivr.net".equals(u.getHost()) || "storage.googleapis.com".equals(u.getHost())))
                    return null;
                return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", Collections.emptyMap(), null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return true;
                Uri url = request.getUrl();
                if (HOME.equals(url.toString())) return false;
                if (request.hasGesture() && "https://picfinder-gfiq.onrender.com/".equals(url.toString())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (android.content.ActivityNotFoundException ignored) {
                        Toast.makeText(MainActivity.this,"Ingen webbläsare hittades",Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            library = new PhotoLibraryBridge(this);
            WebViewCompat.addWebMessageListener(gallery, "PicFinderPhotos", Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (mainFrame && HOME.equals(view.getUrl()) && ORIGIN.equals(origin.toString()))
                        library.receive(message.getData(), reply);
                });
            WebViewCompat.addWebMessageListener(gallery, "PicFinderExport", Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (!mainFrame || backup != null || !HOME.equals(view.getUrl())) return;
                    backup = message.getData();
                    if (backup != null) save.launch("PicFinder-bibliotek.json");
                });
        }
        gallery.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (!HOME.equals(view.getUrl()) || pending != null) { cb.onReceiveValue(null); return true; }
                pending = cb;
                picker.launch(new PickVisualMediaRequest.Builder()
                    .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build());
                return true;
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                gallery.evaluateJavascript("window.picFinderBack?.() === true", consumed -> {
                    if (!"true".equals(consumed)) finish();
                });
            }
        });
        gallery.loadUrl(HOME);
    }

    @Override protected void onDestroy() {
        if (pending != null) pending.onReceiveValue(null);
        pending = null;
        if (library != null) library.close();
        gallery.destroy();
        super.onDestroy();
    }
}
