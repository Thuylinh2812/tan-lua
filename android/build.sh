#!/usr/bin/env bash
# Đóng gói ứng dụng Android của Tàn Lửa. Không cần Gradle: chỉ dùng aapt, javac, d8 (hoặc dx), zipalign, apksigner của Android SDK.
#   GAME_URL=https://ten.github.io/tan-lua/ VERSION_CODE=3 bash android/build.sh   → android/build/tan-lua-3d.apk
# Khoá ký nằm ở android/build/tanlua-3d.keystore (tự tạo nếu chưa có, không đưa lên git). Đổi khoá thì phải gỡ ứng dụng cũ trước khi cài bản mới.
set -euo pipefail
cd "$(dirname "$0")"
URL=${GAME_URL:?Cần GAME_URL: địa chỉ trang game}
APK_URL=${APK_URL:-}
VC=${VERSION_CODE:-1}; VN=${VERSION_NAME:-2.0.$VC}; OUT=${OUT:-build/tan-lua-3d.apk}; KS=${KEYSTORE:-build/tanlua-3d.keystore}
SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/lib/android-sdk}}
JAR=$(ls -d "$SDK"/platforms/android-*/android.jar | grep -E '/android-[0-9]+/android.jar$' | sort -V | tail -1) # bản ổn định mới nhất, bỏ qua bản thử
BT=$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1 || true)
tool() { if [ -n "$BT" ] && [ -x "$BT/$1" ]; then echo "$BT/$1"; else command -v "$1" || true; fi; }
AAPT=$(tool aapt); ZIPALIGN=$(tool zipalign); APKSIGNER=$(tool apksigner); D8=$(tool d8)
echo "SDK: $JAR · build-tools: ${BT:-hệ thống} · trang game: $URL · phiên bản $VN ($VC)"
rm -rf build/gen build/obj build/res build/dex build/*.apk; mkdir -p build/gen build/obj build/dex
cp -r res build/res
printf '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="game_url" translatable="false">%s</string><string name="apk_url" translatable="false">%s</string></resources>\n' "$URL" "$APK_URL" > build/res/values/config.xml
"$AAPT" package -f -m -J build/gen -M AndroidManifest.xml -S build/res -I "$JAR" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VC" --version-name "$VN" -F build/base.apk
javac -nowarn -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$JAR" -d build/obj $(find src build/gen -name '*.java')
if [ -n "$D8" ]; then "$D8" --min-api 24 --lib "$JAR" --output build/dex $(find build/obj -name '*.class')
else dalvik-exchange --dex --min-sdk-version=24 --output=build/dex/classes.dex build/obj; fi
cp build/base.apk build/unsigned.apk; (cd build/dex && zip -q ../unsigned.apk classes.dex)
"$ZIPALIGN" -f 4 build/unsigned.apk build/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias tanlua3d -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Tan Lua 3D" -noprompt
"$APKSIGNER" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --ks-key-alias tanlua3d --out "$OUT" build/aligned.apk
"$APKSIGNER" verify "$OUT"
echo "Xong: android/$OUT ($(du -h "$OUT" | cut -f1))"
