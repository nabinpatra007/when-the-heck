# When the Heck?! for Android

The Android game runs on Android 8.0 or newer. Solo play uses native Android screens and a built-in trivia deck. Online duels use the same Railway rooms as the browser game.

## Install or update on your phone

1. Sign in to GitHub with an account that can read this private repository. [Download the signed APK](https://github.com/nabinpatra007/when-the-heck/raw/refs/heads/main/android/downloads/when-the-heck-android-test.apk).
2. Open the downloaded APK. If Android prompts you, allow this installation from your browser or Files app.
3. Tap **Install** or **Update**, then **Open**. The app appears in your app drawer as **When the Heck?!** with the question-mark TV icon.

Version 2.1 installs over the signed 2.0 APK and keeps your native solo records and audio preferences.

## Play

Tap **How to play** on the home screen to try the web game’s untimed practice round. Match all four years and lock in to see the answer timeline. Practice leaves personal bests unchanged.

For a scored game, choose **India** or **Rest of the World**, select **Single Player**, and tap **Start solo run**. Hold and drag a year onto an event, or tap a year and then tap the event. Place all four years and tap **Lock it in** before the 40 seconds expire. Each correct match earns one point. Five rounds give a maximum score of 20. The app remembers your best completed score for each pack. Solo play pauses while the app is in the background.

**Music** and **FX** have separate switches. The soundtrack changes for the last ten seconds. Online duels require internet access and follow the server clock while the app is in the background. Choose **Quick Clash** to find a rival, or **Beat Your Buddy** to create or join a private room.

## Build from source

Open the repository’s `android` folder in Android Studio with Android SDK 35 and JDK 17 or newer. Sync the project and run the `app` configuration on a device or emulator. Use **Build APK(s)** to create a locally signed debug APK. A local debug build uses your development signing key.

The offline packs live in `app/src/main/assets/offline.tsv`. The app reuses the three original soundtrack files from `client/src/audio`. Online rooms use the Java Socket.IO client and receive the same filtered round snapshots as the web client.

Online rooms default to https://whentheheck.online. Override the host at build time with `gradle :app:assembleDebug -PgameHost=https://example.org` from this directory.
