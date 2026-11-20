package dev.keygrip.player;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;

/**
 * KeyGrip Player: a black, chrome-free screen that plays a list of video URLs back to back and then stays black.
 *
 * Start (or replace what's playing) from adb:
 *   am start -n dev.keygrip.player/.Player --esa urls http://pc:8765/media/a.mkv,http://pc:8765/media/b.mkv
 *            [--esa titles A%20title,Another]   one per url, URL-encoded (commas split the list); the remote shows them
 *            [--ez append true]                 queue after what's playing instead of replacing it
 * Stop:      am start -n dev.keygrip.player/.Player --ez stop true     (or the Back key)
 *
 * There is no on-screen UI at all: no title, no progress bar, no buffering spinner. A media session reports
 * the title, position and length, so the KeyGrip page can show them and pause, seek or skip.
 * Keys: play/pause or OK pauses; right or next skips to the next clip; Back closes the player.
 */
public class Player extends Activity implements SurfaceHolder.Callback {
    static final long IDLE_CLOSE_MS = 20 * 60 * 1000;   // black screen this long after the last clip, then close

    FrameLayout root;
    SurfaceView surface;
    View cover;
    boolean surfaceReady;
    MediaPlayer mp;
    String[] urls;
    String[] titles;
    int index;
    boolean prepared;
    int videoW, videoH;
    MediaSession session;
    AudioManager audio;
    final Handler handler = new Handler(Looper.getMainLooper());
    final Runnable idleClose = new Runnable() { public void run() { finish(); } };
    final AudioManager.OnAudioFocusChangeListener focus = new AudioManager.OnAudioFocusChangeListener() {
        public void onAudioFocusChange(int change) {
            if (change == AudioManager.AUDIOFOCUS_LOSS) stopAll();
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        overridePendingTransition(0, 0);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        surface = new SurfaceView(this);
        root.addView(surface, new FrameLayout.LayoutParams(1, 1, Gravity.CENTER));
        // An opaque black view over the video: shown between clips and after the last one, so a stale frame
        // never sits on the screen. (Hiding the SurfaceView instead would destroy its surface.)
        cover = new View(this);
        cover.setBackgroundColor(0xFF000000);
        root.addView(cover, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        root.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) { fit(); }
        });
        setContentView(root);
        hideBars();
        surface.getHolder().addCallback(this);
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        session = new MediaSession(this, "KeyGrip Player");
        session.setCallback(new MediaSession.Callback() {
            public void onPlay() { resume(); }
            public void onPause() { pause(); }
            public void onStop() { stopAll(); }
            public void onSkipToNext() { next(); }
            public void onSeekTo(long ms) {
                if (mp == null || !prepared) return;
                mp.seekTo((int) ms);
                report(ms);   // the player reports the old position until the seek completes
            }
        });
        session.setActive(true);
        load(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        load(intent);
    }

    void hideBars() {
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    void load(Intent intent) {
        if (intent.getBooleanExtra("stop", false)) {
            stopAll();
            finish();
            return;
        }
        String[] list = intent.getStringArrayExtra("urls");
        if (list == null && intent.getData() != null) list = new String[] {intent.getData().toString()};
        if (list == null || list.length == 0) return;
        String[] names = new String[list.length];
        String[] given = intent.getStringArrayExtra("titles");
        for (int i = 0; i < list.length; i++) names[i] = given != null && i < given.length ? Uri.decode(given[i]) : "";
        // urls is null whenever nothing is queued or playing, so this also catches a second tap that lands
        // before the screen (surface) is up on a box that was just woken
        if (intent.getBooleanExtra("append", false) && urls != null) {
            urls = concat(urls, list);
            titles = concat(titles, names);
            return;
        }
        urls = list;
        titles = names;
        index = 0;
        handler.removeCallbacks(idleClose);
        if (surfaceReady) play();
    }

    static String[] concat(String[] a, String[] b) {
        String[] out = new String[a.length + b.length];
        System.arraycopy(a, 0, out, 0, a.length);
        System.arraycopy(b, 0, out, a.length, b.length);
        return out;
    }

    void play() {
        release();
        if (urls == null || index >= urls.length) {
            done();
            return;
        }
        cover.setVisibility(View.VISIBLE);   // black until the next clip draws its first frame
        if (!surfaceReady) return;   // surfaceCreated() starts it once the screen is up
        audio.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        prepared = false;
        mp = new MediaPlayer();
        try {
            mp.setDataSource(this, Uri.parse(urls[index]));
        } catch (Exception e) {
            index++;
            play();
            return;
        }
        mp.setDisplay(surface.getHolder());
        mp.setScreenOnWhilePlaying(true);
        mp.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            public void onPrepared(MediaPlayer p) {
                if (p != mp) return;
                prepared = true;
                p.start();
                publishMeta(p.getDuration());
                report();
            }
        });
        mp.setOnVideoSizeChangedListener(new MediaPlayer.OnVideoSizeChangedListener() {
            public void onVideoSizeChanged(MediaPlayer p, int w, int h) {
                if (w > 0 && h > 0) { videoW = w; videoH = h; fit(); }
            }
        });
        mp.setOnInfoListener(new MediaPlayer.OnInfoListener() {
            public boolean onInfo(MediaPlayer p, int what, int extra) {
                if (p != mp) return false;
                if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) cover.setVisibility(View.GONE);
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START || what == MediaPlayer.MEDIA_INFO_BUFFERING_END) report();
                return false;
            }
        });
        mp.setOnSeekCompleteListener(new MediaPlayer.OnSeekCompleteListener() {
            public void onSeekComplete(MediaPlayer p) { if (p == mp) report(); }
        });
        mp.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
            public void onCompletion(MediaPlayer p) { if (p == mp) next(); }
        });
        mp.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            public boolean onError(MediaPlayer p, int what, int extra) {
                if (p == mp) next();   // a bad clip is skipped, never shown as an error on the big screen
                return true;
            }
        });
        mp.prepareAsync();
    }

    /** Scale the picture to fill the screen without cropping; the rest stays black. */
    void fit() {
        int sw = root.getWidth(), sh = root.getHeight();
        if (sw == 0 || sh == 0 || videoW == 0 || videoH == 0) return;
        int w = sw, h = (int) ((long) sw * videoH / videoW);
        if (h > sh) { h = sh; w = (int) ((long) sh * videoW / videoH); }
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h, Gravity.CENTER);
        surface.setLayoutParams(lp);
    }

    void next() {
        index++;
        play();
    }

    void pause() {
        if (mp != null && prepared && mp.isPlaying()) { mp.pause(); report(); }
    }

    void resume() {
        if (mp != null && prepared && !mp.isPlaying()) { mp.start(); report(); }
    }

    /** Last clip finished: stay black, tell the remote nothing is playing, close after a long idle. */
    void done() {
        urls = null;
        cover.setVisibility(View.VISIBLE);   // the video plane can keep the last frame; this keeps it black
        session.setPlaybackState(new PlaybackState.Builder()
                .setState(PlaybackState.STATE_STOPPED, 0, 0).setActions(0).build());
        audio.abandonAudioFocus(focus);
        handler.removeCallbacks(idleClose);
        handler.postDelayed(idleClose, IDLE_CLOSE_MS);
    }

    void stopAll() {
        urls = null;
        release();
        done();
    }

    void release() {
        if (mp != null) {
            MediaPlayer p = mp;
            mp = null;
            prepared = false;
            try { p.reset(); } catch (Exception ignored) { }
            p.release();
        }
    }

    void publishMeta(int durMs) {
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, titles != null && index < titles.length ? titles[index] : "")
                .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.max(0, durMs)).build());
    }

    void report() {
        if (mp != null && prepared) report(mp.getCurrentPosition());
    }

    void report(long pos) {
        if (mp == null || !prepared) return;
        boolean playing = mp.isPlaying();
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_STOP)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        pos, playing ? 1f : 0f)
                .build());
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent e) {
        switch (code) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
                if (mp != null && prepared && mp.isPlaying()) pause(); else resume();
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY: resume(); return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: pause(); return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (urls != null) next();
                return true;
            case KeyEvent.KEYCODE_MEDIA_STOP: stopAll(); return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) hideBars();
    }

    public void surfaceCreated(SurfaceHolder h) {
        surfaceReady = true;
        if (urls != null && mp == null) play();
    }

    public void surfaceChanged(SurfaceHolder h, int f, int w, int hh) { }

    public void surfaceDestroyed(SurfaceHolder h) {
        surfaceReady = false;
        // The screen is gone (Home pressed, box asleep): stop rather than play audio to nothing, and tell the
        // remote nothing is playing, so it doesn't keep sending seeks and pauses here
        stopAll();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(idleClose);
        release();
        audio.abandonAudioFocus(focus);
        session.release();
        super.onDestroy();
    }

    @Override
    public void finish() {
        super.finish();
        overridePendingTransition(0, 0);
    }
}
