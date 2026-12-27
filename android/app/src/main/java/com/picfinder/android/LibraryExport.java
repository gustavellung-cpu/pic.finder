package com.picfinder.android;

import android.net.Uri;
import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Acknowledge one small UTF-8 chunk at a time, keeping even multi-GB backups off the UI heap. */
final class LibraryExport {
    private final ComponentActivity activity;
    private final ActivityResultLauncher<String> picker;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private JavaScriptReplyProxy pending;
    private BufferedWriter writer;
    private boolean busy;
    private boolean closed;

    LibraryExport(ComponentActivity activity) {
        this.activity = activity;
        picker = activity.registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"),
            this::open);
    }
    private void open(Uri uri) {
        JavaScriptReplyProxy caller = pending;
        pending = null;
        if (caller == null || closed) return;
        if (uri == null) { done(caller, "cancelled"); return; }
        io.execute(() -> {
            try {
                finish();
                OutputStream stream = activity.getContentResolver().openOutputStream(uri, "wt");
                if (stream == null) throw new IOException();
                writer = new BufferedWriter(new OutputStreamWriter(stream, StandardCharsets.UTF_8));
                done(caller, "ready");
            } catch (Exception e) { failed(caller); }
        });
    }
    void receive(String data, JavaScriptReplyProxy caller) {
        if (closed || data == null || busy) return;
        busy = true;
        if ("start".equals(data)) {
            pending = caller;
            picker.launch("PicFinder-bibliotek.json");
            return;
        }
        io.execute(() -> {
            try {
                if (writer == null) throw new IOException();
                if (data.startsWith("data:") && data.length() <= 196613) {
                    writer.write(data, 5, data.length() - 5);
                    done(caller, "next");
                } else {
                    finish();
                    done(caller, "finish".equals(data) ? "saved" : "cancelled");
                }
            } catch (Exception e) { failed(caller); }
        });
    }
    private void finish() throws IOException {
        BufferedWriter stream = writer;
        writer = null;
        if (stream != null) stream.close();
    }
    private void failed(JavaScriptReplyProxy caller) {
        try { finish(); } catch (Exception ignored) {}
        done(caller, "error");
    }
    private void done(JavaScriptReplyProxy caller, String status) {
        activity.runOnUiThread(() -> {
            busy = false;
            if (!closed && !activity.isDestroyed()) caller.postMessage(status);
        });
    }
    void close() {
        closed = true;
        pending = null;
        io.execute(() -> { try { finish(); } catch (IOException ignored) {} });
        io.shutdown();
    }
}
