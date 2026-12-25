package com.vibelive.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

public class PartyRoomService extends Service {
    public static final String ACTION_START_OR_UPDATE = "com.vibelive.app.action.PARTY_START";
    public static final String ACTION_STOP = "com.vibelive.app.action.PARTY_STOP";

    public static final String EXTRA_ROOM_ID = "roomId";
    public static final String EXTRA_ROOM_TITLE = "roomTitle";
    public static final String EXTRA_MIC_ACTIVE = "micActive";

    private static final String CHANNEL_ID = "party_room_live";
    private static final int NOTIFICATION_ID = 41001;
    private static final long WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L; // 6 hours safety cap

    public static volatile boolean isRunning = false;

    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopServiceCleanly();
            return START_NOT_STICKY;
        }

        String roomId = intent.getStringExtra(EXTRA_ROOM_ID);
        String roomTitle = intent.getStringExtra(EXTRA_ROOM_TITLE);
        boolean micActive = intent.getBooleanExtra(EXTRA_MIC_ACTIVE, false);

        if (roomId == null) roomId = "";
        roomId = roomId.trim();

        if (roomTitle == null || roomTitle.trim().isEmpty()) {
            roomTitle = "VibeLive Party Room";
        } else {
            roomTitle = roomTitle.trim();
        }

        Notification notification = buildNotification(roomId, roomTitle, micActive);
        boolean started = startForegroundSafe(notification, micActive);
        if (!started) {
            stopServiceCleanly();
            return START_NOT_STICKY;
        }

        isRunning = true;
        acquireCpuWakeLock();
        requestAudioFocus();
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // App swiped away from Recents -> remove ongoing notification & release locks
        stopServiceCleanly();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        releaseAudioFocus();
        releaseCpuWakeLock();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private boolean startForegroundSafe(Notification notification, boolean micActive) {
        boolean hasMicPerm = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;

        int fgsType = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            fgsType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && micActive && hasMicPerm) {
                fgsType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
        }

        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgsType);
            return true;
        } catch (SecurityException | IllegalStateException primaryErr) {
            // Fallback: if OEM/Android blocks microphone FGS upgrade, keep mediaPlayback alive
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    ServiceCompat.startForeground(
                            this,
                            NOTIFICATION_ID,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    );
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }
            return false;
        }
    }

    private void stopServiceCleanly() {
        isRunning = false;
        releaseAudioFocus();
        releaseCpuWakeLock();
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {
        }
        stopSelf();
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Live Party Room Audio",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Keeps party room voice active in the background");
        channel.setShowBadge(false);
        channel.enableVibration(false);
        channel.setSound(null, null);
        nm.createNotificationChannel(channel);
    }

    private Notification buildNotification(String roomId, String roomTitle, boolean micActive) {
        String route = roomId.matches("^\\d{9}$") ? ("/party/" + roomId) : "/home";

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra(MainActivity.EXTRA_ROUTE, route);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                NOTIFICATION_ID,
                openIntent,
                pendingFlags
        );

        String subtitle = micActive
                ? "Mic is live in background • Tap to return"
                : "Listening to party room • Tap to return";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notification)
                .setColor(Color.parseColor("#ff2e93"))
                .setContentTitle(roomTitle)
                .setContentText(subtitle)
                .setOngoing(true)
                .setSilent(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(contentIntent)
                .build();
    }

    private void acquireCpuWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;
            if (wakeLock == null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VibeLive:PartyRoomAudioLock");
                wakeLock.setReferenceCounted(false);
            }
            wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
        } catch (Exception ignored) {
        }
    }

    private void releaseCpuWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null || audioFocusRequest != null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(attrs)
                        .setAcceptsDelayedFocusGain(true)
                        .setWillPauseWhenDucked(false)
                        .build();
                audioManager.requestAudioFocus(audioFocusRequest);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseAudioFocus() {
        if (audioManager == null || audioFocusRequest == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } catch (Exception ignored) {
        } finally {
            audioFocusRequest = null;
        }
    }
}
