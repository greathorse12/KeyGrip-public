// Runs on the onn as the adb shell user (app_process), the way scrcpy does: nothing is installed.
// Usage: CLASSPATH=/data/local/tmp/onnmedia.dex app_process / OnnMedia list
//        ... OnnMedia seek <ms>     (seeks the active playing/paused session)
import android.content.Context;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Looper;

import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.util.List;

public class OnnMedia {
    static Context systemContext() throws Exception {
        Looper.prepareMainLooper();
        Class<?> at = Class.forName("android.app.ActivityThread");
        Constructor<?> c = at.getDeclaredConstructor();
        c.setAccessible(true);
        Object thread = c.newInstance();
        Field f = at.getDeclaredField("sCurrentActivityThread");
        f.setAccessible(true);
        f.set(null, thread);
        // app_process skips the media framework's service setup, so register it by hand
        Class<?> msmClass = Class.forName("android.media.MediaServiceManager");
        Constructor<?> mc = msmClass.getDeclaredConstructor();
        mc.setAccessible(true);
        for (String init : new String[] {"android.media.MediaFrameworkPlatformInitializer", "android.media.MediaFrameworkInitializer"}) {
            try {
                Class.forName(init).getDeclaredMethod("setMediaServiceManager", msmClass).invoke(null, mc.newInstance());
            } catch (ReflectiveOperationException ignored) {
                // one or the other exists, depending on the Android version
            }
        }
        return (Context) at.getDeclaredMethod("getSystemContext").invoke(thread);
    }

    static String q(String s) {
        return s == null ? "null" : "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    // The session the remote controls: the first one playing, else the first one paused or buffering
    static MediaController active(MediaSessionManager msm) {
        MediaController paused = null;
        for (MediaController mc : msm.getActiveSessions(null)) {
            PlaybackState st = mc.getPlaybackState();
            if (st == null) continue;
            if (st.getState() == PlaybackState.STATE_PLAYING) return mc;
            // Buffering counts too: apps buffer for a moment right after a jump
            if (paused == null && (st.getState() == PlaybackState.STATE_PAUSED || st.getState() == PlaybackState.STATE_BUFFERING)) paused = mc;
        }
        return paused;
    }

    // Where playback is right now: the app's last report, moved on by the time since, at its speed
    static long posNow(PlaybackState st) {
        long pos = st.getPosition();
        if (st.getState() == PlaybackState.STATE_PLAYING && st.getLastPositionUpdateTime() > 0)
            pos += (long) ((android.os.SystemClock.elapsedRealtime() - st.getLastPositionUpdateTime()) * st.getPlaybackSpeed());
        return Math.max(0, pos);
    }

    static long duration(MediaController mc) {
        MediaMetadata md = mc.getMetadata();
        return md == null ? 0 : Math.max(0, md.getLong(MediaMetadata.METADATA_KEY_DURATION));
    }

    // One line in, one JSON line out (prefixed @@), until stdin closes. Stays running so each call is
    // a few ms instead of the 1.5 s it takes app_process to start.
    //   state           -> {"pkg","playing","pos","dur","canSeek"}  (dur 0 = the app doesn't share it)
    //   seek <ms>       -> jump to that time
    //   jump <deltaMs>  -> jump by that much from where playback is now
    static void serve(MediaSessionManager msm) throws Exception {
        java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(System.in));
        String line;
        System.out.println("@@{\"ready\":true}");
        while ((line = in.readLine()) != null) {
            String out;
            try {
                String[] a = line.trim().split("\\s+");
                MediaController mc = active(msm);
                if (a[0].equals("ping")) {
                    out = "{\"ok\":true}";
                } else if (mc == null) {
                    out = a[0].equals("state") ? "{}" : "{\"ok\":false,\"error\":\"Nothing is playing\"}";
                } else {
                    PlaybackState st = mc.getPlaybackState();
                    long dur = duration(mc), now = posNow(st);
                    boolean canSeek = (st.getActions() & PlaybackState.ACTION_SEEK_TO) != 0;
                    if (a[0].equals("state")) {
                        out = "{\"pkg\":" + q(mc.getPackageName()) + ",\"playing\":" + (st.getState() == PlaybackState.STATE_PLAYING)
                            + ",\"pos\":" + now + ",\"dur\":" + dur + ",\"canSeek\":" + canSeek + "}";
                    } else if ((a[0].equals("seek") || a[0].equals("jump")) && a.length > 1) {
                        long to = Long.parseLong(a[1]) + (a[0].equals("jump") ? now : 0);
                        to = Math.max(0, dur > 0 ? Math.min(dur - 1000, to) : to);
                        mc.getTransportControls().seekTo(to);
                        out = "{\"ok\":true,\"to\":" + to + "}";
                    } else {
                        out = "{\"ok\":false,\"error\":\"unknown command\"}";
                    }
                }
            } catch (Exception e) {
                out = "{\"ok\":false,\"error\":" + q(String.valueOf(e)) + "}";
            }
            System.out.println("@@" + out);
            System.out.flush();
        }
    }

    public static void main(String[] args) throws Exception {
        MediaSessionManager msm = systemContext().getSystemService(MediaSessionManager.class);
        if (args.length > 0 && args[0].equals("serve")) {
            serve(msm);
            return;
        }
        List<MediaController> list = msm.getActiveSessions(null);
        if (args.length > 1 && args[0].equals("seek")) {
            for (MediaController mc : list) {
                PlaybackState st = mc.getPlaybackState();
                if (st != null && (st.getState() == PlaybackState.STATE_PLAYING || st.getState() == PlaybackState.STATE_PAUSED)) {
                    mc.getTransportControls().seekTo(Long.parseLong(args[1]));
                    System.out.println("{\"ok\":true,\"pkg\":" + q(mc.getPackageName()) + "}");
                    return;
                }
            }
            System.out.println("{\"ok\":false,\"error\":\"nothing playing\"}");
            return;
        }
        StringBuilder sb = new StringBuilder("[");
        for (MediaController mc : list) {
            PlaybackState st = mc.getPlaybackState();
            MediaMetadata md = mc.getMetadata();
            if (sb.length() > 1) sb.append(",");
            sb.append("{\"pkg\":").append(q(mc.getPackageName()));
            if (st != null) {
                sb.append(",\"state\":").append(st.getState())
                  .append(",\"pos\":").append(st.getPosition())
                  .append(",\"speed\":").append(st.getPlaybackSpeed())
                  .append(",\"updated\":").append(st.getLastPositionUpdateTime())
                  .append(",\"canSeek\":").append((st.getActions() & PlaybackState.ACTION_SEEK_TO) != 0);
            }
            if (md != null) {
                sb.append(",\"duration\":").append(md.getLong(MediaMetadata.METADATA_KEY_DURATION))
                  .append(",\"title\":").append(q(md.getString(MediaMetadata.METADATA_KEY_TITLE)));
            }
            sb.append("}");
        }
        System.out.println(sb.append("]"));
        System.out.println("{\"now\":" + android.os.SystemClock.elapsedRealtime() + "}");
    }
}
