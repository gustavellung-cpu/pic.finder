package com.picfinder.android;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Only the trusted, bundled main frame can use this listener. Never accepts paths or URIs. */
final class PhotoLibraryBridge {
    private static final Uri IMAGES = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL);
    private static final String ID = MediaStore.Images.Media._ID;
    private static final int PAGE = 80;
    private static final int SDK = Build.VERSION.SDK_INT;
    private static final String READ = SDK >= 33 ? Manifest.permission.READ_MEDIA_IMAGES
        : Manifest.permission.READ_EXTERNAL_STORAGE;
    private final ComponentActivity activity;
    private final ContentResolver resolver;
    private final ActivityResultLauncher<String[]> permission;
    private final ThreadPoolExecutor io = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(4));
    private volatile boolean closed;
    private Pending pending;

    PhotoLibraryBridge(ComponentActivity activity) {
        this.activity = activity;
        resolver = activity.getContentResolver();
        permission = activity.registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(),
            ignored -> {
                Pending caller = pending;
                pending = null;
                if (caller != null) caller.send("access", access());
            });
    }
    private String access() {
        if (activity.checkSelfPermission(READ) == PackageManager.PERMISSION_GRANTED) return "full";
        if (SDK >= 34 && activity.checkSelfPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
                == PackageManager.PERMISSION_GRANTED) return "partial";
        return "denied";
    }
    private final class Pending {
        final JavaScriptReplyProxy reply;
        final String request;
        Pending(JavaScriptReplyProxy reply, String request) { this.reply = reply; this.request = request; }
        void send(String key, Object value) {
            try {
                String json = new JSONObject().put("request", request).put(key, value).toString();
                activity.runOnUiThread(() -> {
                    if (!closed && !activity.isDestroyed()) reply.postMessage(json);
                });
            } catch (JSONException ignored) { /* Only serializable values can reach this point. */ }
        }
    }
    void receive(String data, JavaScriptReplyProxy reply) {
        if (data == null || data.length() > 1024 || closed) return;
        final JSONObject message;
        try { message = new JSONObject(data); } catch (JSONException bad) { return; }
        String id = message.optString("request");
        if (!id.matches("[0-9a-z-]{1,64}")) return;
        Pending caller = new Pending(reply, id);
        String action = message.optString("action");
        if ("status".equals(action)) { caller.send("access", access()); return; }
        if ("settings".equals(action)) {
            try {
                activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + activity.getPackageName())));
                caller.send("access", access());
            } catch (RuntimeException e) { caller.send("error", "settings"); }
            return;
        }
        if ("authorize".equals(action)) {
            if ("full".equals(access())) { caller.send("access", "full"); return; }
            if (pending != null) { caller.send("error", "busy"); return; }
            pending = caller;
            permission.launch(SDK >= 34 ? new String[]{READ, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED}
                : new String[]{READ});
            return;
        }
        try {
            io.execute(() -> {
                try {
                    if ("denied".equals(access())) { caller.send("error", "permission"); return; }
                    if ("list".equals(action)) caller.send("page", page(message.optLong("before", 0)));
                    else if ("read".equals(action)) read(message.getLong("id"), caller);
                    else caller.send("error", "invalid");
                } catch (SecurityException denied) { caller.send("error", "permission"); }
                  catch (Exception | OutOfMemoryError error) { caller.send("error", "unreadable"); }
            });
        } catch (RejectedExecutionException full) { caller.send("error", "busy"); }
    }

    // Seek by ID instead of offset so new photos do not shift page boundaries.
    private JSONObject page(long before) throws Exception {
        String[] columns = {ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_MODIFIED, MediaStore.MediaColumns.DATE_ADDED,
            SDK >= 30 ? MediaStore.MediaColumns.GENERATION_MODIFIED : MediaStore.MediaColumns.DATE_TAKEN,
            MediaStore.MediaColumns.VOLUME_NAME};
        Bundle query = new Bundle();
        if (before > 0) {
            query.putString(ContentResolver.QUERY_ARG_SQL_SELECTION, ID + " < ?");
            query.putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, new String[]{Long.toString(before)});
        }
        query.putStringArray(ContentResolver.QUERY_ARG_SORT_COLUMNS, new String[]{ID});
        query.putInt(ContentResolver.QUERY_ARG_SORT_DIRECTION, ContentResolver.QUERY_SORT_DIRECTION_DESCENDING);
        query.putInt(ContentResolver.QUERY_ARG_LIMIT, PAGE);
        JSONArray rows = new JSONArray();
        try (Cursor c = resolver.query(IMAGES, columns, query, null)) {
            if (c == null) throw new IOException();
            while (rows.length() < PAGE && c.moveToNext()) {
                String id = c.getString(0);
                String stamp = c.getLong(2) + "-" + c.getLong(3) + "-" + c.getLong(4) + "-" + c.getLong(5);
                rows.put(new JSONObject().put("id", id).put("key", c.getString(6) + ":" + id)
                    .put("stamp", stamp).put("name", c.getString(1)).put("date", c.getLong(4) * 1000L));
            }
        }
        JSONObject result = new JSONObject().put("rows", rows).put("more", rows.length() == PAGE);
        if (before == 0) {
            try (Cursor count = resolver.query(IMAGES, new String[]{ID}, null, null, null)) {
                if (count != null) result.put("total", count.getCount());
            }
        }
        return result;
    }

    private void read(long id, Pending caller) throws Exception {
        if (id <= 0) throw new IOException();
        Uri source = ContentUris.withAppendedId(IMAGES, id);
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        try (InputStream input = resolver.openInputStream(source)) {
            if (input == null) throw new IOException();
            byte[] buffer = new byte[65536];
            int length;
            while ((length = input.read(buffer)) != -1) {
                if (closed) return;
                sha.update(buffer, 0, length);
            }
        }
        StringBuilder hash = new StringBuilder(64);
        for (byte b : sha.digest()) hash.append(Integer.toHexString((b & 255) + 256).substring(1));
        Bitmap bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, source), (decoder, info, src) -> {
            int w = info.getSize().getWidth(), h = info.getSize().getHeight();
            double scale = Math.min(1.0, 2048.0 / Math.max(w, h));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            decoder.setTargetSize(Math.max(1, (int)Math.round(w * scale)), Math.max(1, (int)Math.round(h * scale)));
        });
        try {
            // Re-encode pixels only. Neither GPS, EXIF nor the original URI leaves this process.
            int w = bitmap.getWidth(), h = bitmap.getHeight();
            double factor = Math.min(1.0, 360.0 / Math.max(w, h));
            Bitmap thumb = Bitmap.createScaledBitmap(bitmap, Math.max(1, (int)(w * factor)),
                Math.max(1, (int)(h * factor)), true);
            String preview;
            try { preview = jpeg(thumb, 76); } finally { if (thumb != bitmap) thumb.recycle(); }
            String full = jpeg(bitmap, 90);
            if ("denied".equals(access())) { caller.send("error", "permission"); return; }
            for (int i = 0; i < full.length() && !closed; i += 196608)
                caller.send("chunk", full.substring(i, Math.min(full.length(), i + 196608)));
            caller.send("photo", new JSONObject().put("hash", hash.toString()).put("width", w)
                .put("height", h).put("thumbnail", preview));
        } finally { bitmap.recycle(); }
    }
    private static String jpeg(Bitmap bitmap, int quality) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, bytes)) throw new IOException();
        return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
    }
    void close() {
        closed = true;
        io.shutdownNow();
        pending = null;
    }
}
