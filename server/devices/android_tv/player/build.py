r"""Build KeyGrip Player (keygrip-player.apk) without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.

  python build.py --sdk <android-sdk> --jdk <jdk-17> [--keystore local/player.jks]

Needs build-tools 34.0.0 and platform android-34. The signing key is made on the first build and kept in the
keystore folder (default: local/, never committed). Keep it: Android refuses an update signed by another key.
Install:  adb -s <box> install -r keygrip-player.apk
"""
import argparse, glob, os, secrets, shutil, subprocess, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sdk", default=os.environ.get("ANDROID_HOME", ""))
    ap.add_argument("--jdk", default=os.environ.get("JAVA_HOME", ""))
    ap.add_argument("--keystore", default=os.path.join(REPO, "local", "player-keystore"))
    ap.add_argument("--out", default=os.path.join(HERE, "keygrip-player.apk"))
    a = ap.parse_args()
    bt = os.path.join(a.sdk, "build-tools", "34.0.0")
    jar = os.path.join(a.sdk, "platforms", "android-34", "android.jar")
    if not (os.path.isdir(bt) and os.path.isfile(jar) and os.path.isdir(a.jdk)):
        sys.exit("Need --sdk (with build-tools 34.0.0 and platforms/android-34) and --jdk (JDK 17).")
    exe = ".exe" if os.name == "nt" else ""
    bat = ".bat" if os.name == "nt" else ""
    env = dict(os.environ, JAVA_HOME=a.jdk, PATH=os.path.join(a.jdk, "bin") + os.pathsep + os.environ["PATH"])

    def run(*args):
        r = subprocess.run([str(x) for x in args], capture_output=True, text=True, env=env)
        if r.returncode:
            sys.exit(f"FAILED: {os.path.basename(str(args[0]))}\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}")

    b = os.path.join(HERE, "build")
    shutil.rmtree(b, ignore_errors=True)
    os.makedirs(os.path.join(b, "dex"))
    run(os.path.join(bt, "aapt2" + exe), "compile", "--dir", os.path.join(HERE, "res"), "-o", os.path.join(b, "res.zip"))
    run(os.path.join(bt, "aapt2" + exe), "link", "-I", jar, "--manifest", os.path.join(HERE, "AndroidManifest.xml"),
        "--java", os.path.join(b, "gen"), "--min-sdk-version", "24", "--target-sdk-version", "34",
        "-o", os.path.join(b, "base.apk"), os.path.join(b, "res.zip"))
    srcs = glob.glob(os.path.join(HERE, "src", "**", "*.java"), recursive=True) + \
        glob.glob(os.path.join(b, "gen", "**", "*.java"), recursive=True)
    run(os.path.join(a.jdk, "bin", "javac" + exe), "-nowarn", "-source", "8", "-target", "8", "-bootclasspath", jar,
        "-d", os.path.join(b, "classes"), *srcs)
    classes = glob.glob(os.path.join(b, "classes", "**", "*.class"), recursive=True)
    run(os.path.join(bt, "d8" + bat), "--release", "--min-api", "24", "--lib", jar, "--output", os.path.join(b, "dex"), *classes)
    shutil.copy(os.path.join(b, "base.apk"), os.path.join(b, "unsigned.apk"))
    with zipfile.ZipFile(os.path.join(b, "unsigned.apk"), "a") as z:
        z.write(os.path.join(b, "dex", "classes.dex"), "classes.dex")
    run(os.path.join(bt, "zipalign" + exe), "-f", "-p", "4", os.path.join(b, "unsigned.apk"), os.path.join(b, "aligned.apk"))
    os.makedirs(a.keystore, exist_ok=True)
    jks, pw = os.path.join(a.keystore, "player.jks"), os.path.join(a.keystore, "pass.txt")
    if not os.path.exists(jks):
        with open(pw, "w") as f:
            f.write(secrets.token_urlsafe(18))
        p = open(pw).read()
        run(os.path.join(a.jdk, "bin", "keytool" + exe), "-genkeypair", "-keystore", jks, "-storepass", p, "-keypass", p,
            "-alias", "player", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000", "-dname", "CN=KeyGrip Player")
    run(os.path.join(bt, "apksigner" + bat), "sign", "--ks", jks, "--ks-pass", "file:" + pw, "--out", a.out,
        os.path.join(b, "aligned.apk"))
    run(os.path.join(bt, "apksigner" + bat), "verify", a.out)
    shutil.rmtree(b, ignore_errors=True)
    print(f"OK {a.out} ({os.path.getsize(a.out) // 1024} KB)")


if __name__ == "__main__":
    main()
