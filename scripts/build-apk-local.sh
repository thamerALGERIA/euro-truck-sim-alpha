#!/usr/bin/env bash
set -euo pipefail

# Standalone zero-dependency Android APK builder using Android SDK build-tools directly.
# Works completely offline (no Maven Central downloads required!).

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${SDK}/build-tools/35.0.0"
PLATFORM_JAR="${SDK}/platforms/android-35/android.jar"

APP_DIR="${ROOT}/android/app/src/main"
BUILD_DIR="${ROOT}/android/app/build/local-apk"
OUT_DIR="${ROOT}/android/app/build/outputs/apk/debug"

rm -rf "${BUILD_DIR}" "${OUT_DIR}"
mkdir -p "${BUILD_DIR}/compiled" "${BUILD_DIR}/gen" "${BUILD_DIR}/classes" "${BUILD_DIR}/dex" "${OUT_DIR}"

echo "[1/6] Compiling resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${APP_DIR}/res" -o "${BUILD_DIR}/compiled/res.zip"

echo "[2/6] Linking APK & bundling dist/ assets..."
"${BUILD_TOOLS}/aapt2" link \
  -o "${BUILD_DIR}/unsigned.apk" \
  -I "${PLATFORM_JAR}" \
  --manifest "${APP_DIR}/AndroidManifest.xml" \
  --java "${BUILD_DIR}/gen" \
  -A "${APP_DIR}/assets" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name "0.1.0-alpha" \
  --rename-manifest-package "com.atlashaul.trucksim.alpha" \
  "${BUILD_DIR}/compiled/res.zip"

echo "[3/6] Compiling Java sources with javac..."
javac \
  --release 17 \
  -cp "${PLATFORM_JAR}" \
  -d "${BUILD_DIR}/classes" \
  "${APP_DIR}/java/com/atlashaul/trucksim/MainActivity.java" \
  "${BUILD_DIR}/gen/com/atlashaul/trucksim/R.java"

echo "[4/6] Dexing classes with d8..."
mapfile -t CLASS_FILES < <(find "${BUILD_DIR}/classes" -name '*.class')
"${BUILD_TOOLS}/d8" \
  --release \
  --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${BUILD_DIR}/dex" \
  "${CLASS_FILES[@]}"

echo "[5/6] Packaging classes.dex & zipaligning..."
python3 - "${BUILD_DIR}/unsigned.apk" "${BUILD_DIR}/dex/classes.dex" <<'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, 'classes.dex')
PY

"${BUILD_TOOLS}/zipalign" -f -p 4 "${BUILD_DIR}/unsigned.apk" "${BUILD_DIR}/aligned.apk"

echo "[6/6] Signing APK with debug keystore..."
KEYSTORE="${ROOT}/android/debug.keystore"
if [[ ! -f "${KEYSTORE}" ]]; then
  keytool -genkeypair -v \
    -keystore "${KEYSTORE}" \
    -storepass android \
    -keypass android \
    -alias androiddebugkey \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Atlas Haul Alpha,O=AtlasHaul,C=DZ" >/dev/null 2>&1
fi

FINAL_APK="${OUT_DIR}/AtlasHaul-Alpha-debug.apk"
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE}" \
  --ks-pass pass:android \
  --ks-key-alias androiddebugkey \
  --key-pass pass:android \
  --out "${FINAL_APK}" \
  "${BUILD_DIR}/aligned.apk"

"${BUILD_TOOLS}/apksigner" verify --print-certs "${FINAL_APK}" | head -n 5
ls -lh "${FINAL_APK}"
echo "SUCCESS: ${FINAL_APK}"
