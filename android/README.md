# When the Heck?! for Android

The Android game runs on Android 8.0 or newer. Solo play uses native Android screens and a built-in trivia deck. Online duels use the same Railway rooms as the browser game.

## Install or update on your phone

1. Sign in to GitHub with an account that can read this private repository. [Download the signed APK](https://github.com/nabinpatra007/when-the-heck/raw/refs/heads/main/android/downloads/when-the-heck-android-test.apk).
2. Open the downloaded APK. If Android prompts you, allow this installation from your browser or Files app.
3. Tap **Install** or **Update**, then **Open**. The app appears in your app drawer as **When the Heck?!** with the question-mark TV icon.

Version 2.0 uses the same application ID and test signing certificate as the earlier Railway wrapper. Native solo records start fresh on this version. Subsequent updates preserve those records when installed over this APK.

## Play

Choose **India** or **Rest of the World** and tap **Play solo**. Hold and drag a year onto an event, or tap a year and then tap the event. Place all four years and tap **Lock it in** before the 40 seconds expire. Each correct match earns one point. Five rounds give a maximum score of 20. The app remembers your best completed score for each pack. Solo play pauses while the app is in the background.

**Music** and **FX** have separate switches. The soundtrack changes for the last ten seconds. Online duels require internet access and follow the server clock while the app is in the background. Open **Play with others online** to find a player or create or join a private room.

## Build from source

Open the repository’s `android` folder in Android Studio with Android SDK 35 and JDK 17 or newer. Sync the project and run the `app` configuration on a device or emulator. Use **Build APK(s)** to create a locally signed debug APK. A local debug build uses your development signing key.

The offline packs live in `app/src/main/assets/offline.tsv`. The app reuses the three original soundtrack files from `client/src/audio`. Online rooms use the Java Socket.IO client and receive the same filtered round snapshots as the web client.
