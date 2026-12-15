#!/usr/bin/env bash
# Off-device check of the Android widgets' calculations (prayer times, Hijri date, days built
# after the app's snapshot, tasbih merge) against the app's reference results. Needs a JDK only:
#   android/widgets-check/run.sh            (fetches org.json and icu4j from Maven Central once)
#   JSON_JAR=… ICU_JAR=… android/widgets-check/run.sh
# The Android-only class NQHijriIcu is compiled here against com.ibm.icu (the same API as android.icu).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="${TMPDIR:-/tmp}/nq-widgets-check"
mkdir -p "$work/src/net/nuralquran/app/widgets" "$work/out" "$work/lib"
fetch() { # url → file (Maven Central may answer 429: retry)
  [ -s "$2" ] && return 0
  for i in 1 2 3 4 5; do curl -fsSL -o "$2" "$1" && return 0; sleep $((i * 3)); done
  echo "could not download $1" >&2; exit 1
}
JSON_JAR="${JSON_JAR:-$work/lib/json.jar}"
ICU_JAR="${ICU_JAR:-$work/lib/icu4j.jar}"
fetch https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar "$JSON_JAR"
fetch https://repo1.maven.org/maven2/com/ibm/icu/icu4j/77.1/icu4j-77.1.jar "$ICU_JAR"
src="$root/android/app/src/main/java/net/nuralquran/app/widgets"
cp "$src/NQCalc.java" "$src/NQWidgetData.java" "$work/src/net/nuralquran/app/widgets/"
sed 's/android\.icu\./com.ibm.icu./g' "$src/NQHijriIcu.java" > "$work/src/net/nuralquran/app/widgets/NQHijriIcu.java"
cp "$here/NQWidgetsCheck.java" "$work/src/"
cp_="$JSON_JAR:$ICU_JAR"
javac -encoding UTF-8 -nowarn -cp "$cp_" -d "$work/out" "$work"/src/net/nuralquran/app/widgets/*.java "$work/src/NQWidgetsCheck.java"
# the app's reference results were made with the device clock in UTC; also run in a far zone
for tz in UTC Asia/Tokyo America/New_York; do
  java -Dstdout.encoding=UTF-8 -Duser.timezone="$tz" -cp "$work/out:$cp_" NQWidgetsCheck "$root"
done
