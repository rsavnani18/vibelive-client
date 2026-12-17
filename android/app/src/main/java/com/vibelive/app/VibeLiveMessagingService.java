package com.vibelive.app;

import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.os.Build;
import android.os.PowerManager;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

public class VibeLiveMessagingService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();

        String title = valueOrEmpty(data.get("title"));
        String body = valueOrEmpty(data.get("body"));
        String route = valueOrEmpty(data.get("route"));
        String imageUrl = valueOrEmpty(data.get("image"));
        String type = valueOrEmpty(data.get("type"));
        String channelId = valueOrEmpty(data.get("channelId"));
        String senderUserId = valueOrEmpty(data.get("senderUserId"));

        // Fallback if a test message comes with a Notification block
        if (remoteMessage.getNotification() != null) {
            if (title.isEmpty()) title = valueOrEmpty(remoteMessage.getNotification().getTitle());
            if (body.isEmpty()) body = valueOrEmpty(remoteMessage.getNotification().getBody());
        }

        if (title.isEmpty() && body.isEmpty()) return;
        if (title.isEmpty()) title = "VibeLive";
        if (route.isEmpty() || !route.startsWith("/")) route = "/home";
        if (channelId.isEmpty()) channelId = "messages";

        // If app is actively open and screen is unlocked, show the in-app heads-up banner
        if (MainActivity.isActivityResumed && !isScreenLocked()) {
            try {
                JSONObject json = new JSONObject();
                json.put("title", title);
                json.put("body", body);
                json.put("route", route);
                json.put("imageUrl", imageUrl);
                json.put("type", type);

                Intent fgIntent = new Intent(getPackageName() + ".FG_PUSH");
                fgIntent.setPackage(getPackageName());
                fgIntent.putExtra("payload", json.toString());
                sendBroadcast(fgIntent);
            } catch (Exception ignored) {
            }
            return;
        }

        // Background / locked / killed state: show compact notification with circular right avatar
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        ensureChannel(channelId);

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launchIntent.putExtra(MainActivity.EXTRA_ROUTE, route);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        int requestCode = route.hashCode() & 0x7fffffff;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, requestCode, launchIntent, pendingFlags);

        Bitmap circularAvatar = imageUrl.startsWith("https://") ? downloadCircularBitmap(imageUrl) : null;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setColor(Color.parseColor("#ff2e93"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_SOUND | NotificationCompat.DEFAULT_VIBRATE)
                .setContentIntent(pendingIntent);

        if (circularAvatar != null) {
            builder.setLargeIcon(circularAvatar);
        }

        int notificationId;
        if ("direct_message".equals(type) && !senderUserId.isEmpty()) {
            notificationId = senderUserId.hashCode() & 0x7fffffff;
        } else {
            notificationId = (int) (System.currentTimeMillis() & 0x7fffffff);
        }

        NotificationManagerCompat.from(this).notify(notificationId, builder.build());
    }

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        // App startup syncs the latest token via FirebaseMessaging.getToken() in notifications.ts
    }

    private boolean isScreenLocked() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        boolean locked = km != null && km.isKeyguardLocked();
        boolean screenOff = pm != null && !pm.isInteractive();
        return locked || screenOff;
    }

    private void ensureChannel(String channelId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(channelId) != null) return;

        String name = "General Alerts";
        if ("messages".equals(channelId)) name = "Direct Messages";
        else if ("live_activity".equals(channelId)) name = "Live Rooms & Friends";
        else if ("rewards".equals(channelId)) name = "Rewards & Games";

        NotificationChannel channel = new NotificationChannel(
                channelId, name, NotificationManager.IMPORTANCE_HIGH
        );
        channel.enableVibration(true);
        nm.createNotificationChannel(channel);
    }

    private Bitmap downloadCircularBitmap(String urlString) {
        HttpURLConnection conn = null;
        InputStream stream = null;
        try {
            URL url = new URL(urlString);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(4000);
            conn.setDoInput(true);
            conn.connect();
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return null;

            stream = conn.getInputStream();
            Bitmap raw = BitmapFactory.decodeStream(stream);
            if (raw == null) return null;

            int size = Math.min(raw.getWidth(), raw.getHeight());
            int x = (raw.getWidth() - size) / 2;
            int y = (raw.getHeight() - size) / 2;

            Bitmap square = Bitmap.createBitmap(raw, x, y, size, size);
            Bitmap scaled = Bitmap.createScaledBitmap(square, 160, 160, true);
            Bitmap circular = toCircularBitmap(scaled);

            if (square != raw && square != scaled) square.recycle();
            if (scaled != raw && scaled != circular) scaled.recycle();
            if (raw != circular) raw.recycle();
            return circular;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (stream != null) {
                try { stream.close(); } catch (Exception ignored) {}
            }
            if (conn != null) conn.disconnect();
        }
    }

    private Bitmap toCircularBitmap(Bitmap bitmap) {
        int size = Math.min(bitmap.getWidth(), bitmap.getHeight());
        Bitmap output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(output);

        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Rect rect = new Rect(0, 0, size, size);

        canvas.drawARGB(0, 0, 0, 0);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        canvas.drawBitmap(bitmap, rect, rect, paint);
        return output;
    }

    private String valueOrEmpty(String value) {
        return value == null ? "" : value.trim();
    }
}
