# Android TV media helper

`OnnMedia.java` runs on the TV box as the adb shell user through `app_process` (the way scrcpy works), so nothing gets installed. It talks to Android's media sessions to report the play position and length, and to seek. The server pushes `onnmedia.dex` to `/data/local/tmp/` the first time and keeps one copy running (`OnnMedia serve`: a command per line in, a JSON reply per line out).

Commands: `state`, `seek <ms>`, `jump <ms>`. Replies start with `@@`.

## Rebuilding the .dex

You need a JDK 17 and the Android SDK (build-tools 34, platform 34). This recipe hasn't been re-run since the first build, so check the flags against your SDK:

```sh
javac --release 8 -cp <sdk>/platforms/android-34/android.jar -d classes OnnMedia.java
<sdk>/build-tools/34.0.0/d8 --min-api 26 --output . classes/*.class
mv classes.dex onnmedia.dex
```

After a rebuild, delete `/data/local/tmp/onnmedia.dex` on the box (`adb shell rm …`) so the server pushes the new one.
