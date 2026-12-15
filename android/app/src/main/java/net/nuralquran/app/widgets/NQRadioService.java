package net.nuralquran.app.widgets;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import net.nuralquran.app.NQMediaService;
import net.nuralquran.app.R;

import java.util.HashMap;
import java.util.Map;

/**
 * The radio the home-screen widget plays without opening the app: a media-playback foreground
 * service with its own player, MediaSession and MediaStyle notification (■ stop).
 *
 * Player: android.media.MediaPlayer. It plays the Icecast / SHOUTcast MP3 and AAC streams most
 * stations use, and HLS (the framework's own HTTP Live Streaming source: MPEG-TS and packed-audio
 * segments, the usual live-radio playlists) on every supported version (API 24+), with no new
 * dependency for the build. AndroidX Media3 (ExoPlayer) would also handle fMP4 / CMAF segments,
 * but it adds a dependency tree for one widget button. A station the system player cannot open
 * is remembered (by its URL) and the widget then opens it in the app's own player (hls.js)
 * instead, so ▶ always plays something.
 *
 * Rules: stops when audio focus is lost (a call, another player — the app's page included), when
 * headphones are unplugged (ACTION_AUDIO_BECOMING_NOISY), from the notification / headset / lock
 * screen, and when the app is about to play anything itself (NQWidgetsPlugin.radioStop ←
 * src/native/nativeRadio.js). Before it plays, the app's own audio (NQMediaService, the WebView)
 * is paused, so the two never play together.
 *
 * State (prefs "nq_widgets": radio.state / radio.id / radio.name) is what the radio widget draws;
 * each change redraws it and is sent to the app (NQWidgetsPlugin → event "radio").
 */
public class NQRadioService extends Service implements AudioManager.OnAudioFocusChangeListener {
    static final String ACTION_PLAY = "net.nuralquran.app.radio.PLAY";
    static final String ACTION_STOP = "net.nuralquran.app.radio.STOP";
    static final String EX_ID = "id", EX_NAME = "name", EX_URL = "url", EX_HLS = "hls";

    static final String K_STATE = "radio.state";   // "playing" | "connecting" | ""
    static final String K_ID = "radio.id";
    static final String K_NAME = "radio.name";
    static final String K_URL = "radio.url";
    static final String K_FAIL = "radio.fail";     // the URL the system player could not open

    private static final String CHANNEL_ID = "media_playback_v1";   // shared with NQMediaService
    private static final int NOTIFICATION_ID = 7302;
    private static final long CONNECT_TIMEOUT = 20_000;            // as the app's radio page

    private static volatile NQRadioService running;

    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private MediaSession session;
    private AudioManager audio;
    private AudioFocusRequest focusRequest;
    private boolean noisyRegistered;
    private String id = "", name = "", url = "";
    private boolean connecting, playing, foreground;
    private int token;

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (i != null && AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction())) halt();
        }
    };

    // ── what the widget and the app ask ─────────────────────────────────────────

    /** the player's state as the widget draws it (stopped when the service is not running) */
    public static final class Status {
        public final boolean playing, connecting;
        public final String id, name;
        Status(boolean playing, boolean connecting, String id, String name) {
            this.playing = playing; this.connecting = connecting; this.id = id; this.name = name;
        }
        public boolean active() { return playing || connecting; }
    }

    public static Status status(Context ctx) {
        SharedPreferences p = NQWidgets.prefs(ctx);
        String st = p.getString(K_STATE, "");
        if (running == null) {
            // the process was restarted since: nothing plays
            if (!st.isEmpty()) p.edit().putString(K_STATE, "").apply();
            return new Status(false, false, "", "");
        }
        return new Status("playing".equals(st), "connecting".equals(st), p.getString(K_ID, ""), p.getString(K_NAME, ""));
    }

    /** the system player could not open this stream before (the widget then opens the app's player) */
    static boolean failed(Context ctx, String url) {
        return url != null && !url.isEmpty() && url.equals(NQWidgets.prefs(ctx).getString(K_FAIL, ""));
    }

    /** ▶ on the widget: a foreground-service start (allowed from a widget tap on Android 12+) */
    static PendingIntent playIntent(Context ctx, String id, String name, String url, boolean hls) {
        Intent i = new Intent(ctx, NQRadioService.class).setAction(ACTION_PLAY)
            .putExtra(EX_ID, id).putExtra(EX_NAME, name).putExtra(EX_URL, url).putExtra(EX_HLS, hls);
        return service(ctx, 7310, i);
    }

    /** ■ on the widget or in the notification */
    static PendingIntent stopIntent(Context ctx) {
        return service(ctx, 7311, new Intent(ctx, NQRadioService.class).setAction(ACTION_STOP));
    }

    private static PendingIntent service(Context ctx, int code, Intent i) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return PendingIntent.getForegroundService(ctx, code, i, flags);
        return PendingIntent.getService(ctx, code, i, flags);
    }

    /** stop now (main thread): the app is about to play something itself */
    public static void stopNow(Context ctx) {
        NQRadioService svc = running;
        if (svc != null) svc.halt();
        else if (!NQWidgets.prefs(ctx).getString(K_STATE, "").isEmpty()) NQWidgets.prefs(ctx).edit().putString(K_STATE, "").apply();
    }

    // ── lifecycle ──────────────────────────────────────────────────────────────

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        createChannel();
        session = new MediaSession(this, "NurAlQuranRadio");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onStop() { halt(); }
            @Override public void onPause() { halt(); }
            @Override public void onPlay() { if (!url.isEmpty() && !connecting && !playing) start(id, name, url); }
        });
        session.setSessionActivity(openApp());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // started with startForegroundService (the widget, the notification): be in the foreground
        // at once, whatever comes next
        promote();
        String a = intent == null ? null : intent.getAction();
        if (ACTION_PLAY.equals(a)) {
            String u = intent.getStringExtra(EX_URL);
            if (u == null || !u.startsWith("https://")) { halt(); return START_NOT_STICKY; }
            start(str(intent.getStringExtra(EX_ID)), str(intent.getStringExtra(EX_NAME)), u);
        } else {
            halt();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        release();
        if (running == this) running = null;
        if (session != null) { session.setActive(false); session.release(); session = null; }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIFICATION_ID);
        super.onDestroy();
    }

    private static String str(String s) { return s == null ? "" : s; }

    // ── playing ────────────────────────────────────────────────────────────────

    private void start(String id, String name, String url) {
        release();
        this.id = id; this.name = name; this.url = url;
        // the app's own audio (recitation, the radio page) pauses first: never two at once
        NQMediaService.pauseForNativeRadio();
        if (!requestFocus()) { halt(); return; }
        registerNoisy();
        final int t = ++token;
        MediaPlayer mp = new MediaPlayer();
        player = mp;
        mp.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build());
        mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
        mp.setOnPreparedListener(p -> {
            if (t != token) return;
            try { p.start(); } catch (Exception e) { fail(t); return; }
            NQWidgets.prefs(this).edit().remove(K_FAIL).apply();
            setState(true, false);
        });
        mp.setOnErrorListener((p, what, extra) -> { fail(t); return true; });
        mp.setOnInfoListener((p, what, extra) -> {
            if (t != token) return false;
            if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) setState(false, true);
            else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) setState(true, false);
            return false;
        });
        mp.setOnCompletionListener(p -> { if (t == token) halt(); });   // a live stream that ended
        try {
            Map<String, String> headers = new HashMap<>();
            headers.put("Icy-MetaData", "0");
            mp.setDataSource(this, Uri.parse(url), headers);
            mp.prepareAsync();
        } catch (Exception e) {
            fail(t);
            return;
        }
        setState(false, true);
        main.postDelayed(() -> { if (t == token && connecting && !playing) fail(t); }, CONNECT_TIMEOUT);
    }

    /** the stream could not be played: remember it (the widget opens the app for it) and stop */
    private void fail(int t) {
        if (t != token) return;
        if (!url.isEmpty()) NQWidgets.prefs(this).edit().putString(K_FAIL, url).apply();
        halt();
    }

    /** stop playing and leave the foreground (the service ends) */
    @SuppressWarnings("deprecation")
    void halt() {
        if (Looper.myLooper() != Looper.getMainLooper()) { main.post(this::halt); return; }
        token++;
        release();
        setState(false, false);
        if (session != null) session.setActive(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        foreground = false;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIFICATION_ID);
        stopSelf();
    }

    private void release() {
        main.removeCallbacksAndMessages(null);
        MediaPlayer mp = player;
        player = null;
        if (mp != null) {
            try { mp.reset(); } catch (Exception ignored) {}
            try { mp.release(); } catch (Exception ignored) {}
        }
        abandonFocus();
        if (noisyRegistered) {
            try { unregisterReceiver(noisy); } catch (Exception ignored) {}
            noisyRegistered = false;
        }
    }

    private void registerNoisy() {
        if (noisyRegistered) return;
        IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, f);
        noisyRegistered = true;
    }

    // ── audio focus ────────────────────────────────────────────────────────────

    @SuppressWarnings("deprecation")
    private boolean requestFocus() {
        if (audio == null) return true;
        int r;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build())
                .setOnAudioFocusChangeListener(this, main)
                .setWillPauseWhenDucked(false)
                .build();
            r = audio.requestAudioFocus(focusRequest);
        } else {
            r = audio.requestAudioFocus(this, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        return r == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    @SuppressWarnings("deprecation")
    private void abandonFocus() {
        if (audio == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focusRequest != null) audio.abandonAudioFocusRequest(focusRequest);
            focusRequest = null;
        } else {
            audio.abandonAudioFocus(this);
        }
    }

    @Override
    public void onAudioFocusChange(int change) {
        MediaPlayer mp = player;
        switch (change) {
            case AudioManager.AUDIOFOCUS_LOSS:
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                halt();   // a call, another player: a live stream is not resumed later
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                if (mp != null) try { mp.setVolume(0.2f, 0.2f); } catch (Exception ignored) {}
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                if (mp != null) try { mp.setVolume(1f, 1f); } catch (Exception ignored) {}
                break;
            default: break;
        }
    }

    // ── state → prefs, widget, app, session, notification ──────────────────────

    private void setState(boolean playing, boolean connecting) {
        boolean wasActive = this.playing || this.connecting;
        boolean changed = playing != this.playing || connecting != this.connecting;
        this.playing = playing;
        this.connecting = connecting;
        boolean active = playing || connecting;
        NQWidgets.prefs(this).edit()
            .putString(K_STATE, playing ? "playing" : connecting ? "connecting" : "")
            .putString(K_ID, id).putString(K_NAME, name).putString(K_URL, url)
            .apply();
        if (active) {
            publish();
            promote();
        }
        if (changed) NQWidgets.updateKind(this, NQWidgets.Kind.RADIO);
        if (active != wasActive) NQWidgetsPlugin.emitRadio(active, active ? id : "");
    }

    private void publish() {
        if (session == null) return;
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, name.isEmpty() ? getString(R.string.nq_w_radio) : name)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, getString(R.string.app_name))
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_STOP | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_CONNECTING,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f, SystemClock.elapsedRealtime())
            .build());
        session.setActive(true);
    }

    private void promote() {
        Notification n = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIFICATION_ID, n);
            foreground = true;
        } catch (Exception e) {
            // not allowed from the background (should not happen from a widget tap): no silent player
            if (!foreground && (playing || connecting)) main.post(this::halt);
        }
    }

    private PendingIntent openApp() {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("nuralquran://radio"));
        i.setPackage(getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(this, 7312, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    private Notification buildNotification() {
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        String sub = connecting || !playing ? getString(R.string.nq_radio_connecting) : getString(R.string.nq_radio_playing);
        b.setSmallIcon(R.drawable.ic_stat_nq)
            .setContentTitle(name.isEmpty() ? getString(R.string.nq_w_radio) : name)
            .setContentText(sub)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true)
            .setContentIntent(openApp())
            .addAction(new Notification.Action.Builder(
                android.graphics.drawable.Icon.createWithResource(this, R.drawable.nq_ic_stop),
                getString(R.string.nq_radio_stop), stopIntent(this)).build());
        Notification.MediaStyle style = new Notification.MediaStyle().setShowActionsInCompactView(0);
        if (session != null) style.setMediaSession(session.getSessionToken());
        b.setStyle(style);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, getString(R.string.media_channel_name), NotificationManager.IMPORTANCE_LOW);
        ch.setDescription(getString(R.string.media_channel_description));
        ch.setShowBadge(false);
        ch.setSound(null, null);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }
}
