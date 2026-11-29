# Android device test

The signed test APK opens the live Railway game inside Android System WebView. It uses the question-mark TV artwork for its launcher icon and requires an internet connection. Web releases appear in the app when the game is reloaded.

## Install on your phone

1. On Android 8 or newer, sign in to GitHub with the account that can access this private repository.
2. Open the [Android test release](https://github.com/nabinpatra007/when-the-heck/releases/tag/android-test-v1). Under **Assets**, tap **when-the-heck-android-test.apk**.
3. Open the download. If Android asks, allow your browser or Files app to install this download, then tap **Install** and **Open**.
4. Tap **Beat the Bot** to test your first round. For multiplayer, create a room in the app and open the invitation in a browser on another device.

Keep Android System WebView or Chrome updated on the phone. If Android reports that an existing installation has a different signature, uninstall the older test version before installing this one. Uninstalling clears local game preferences.

## Build another test version

Open the `android` directory in Android Studio with SDK 35 installed. Sync the Gradle project and run the `app` module on a connected device or use **Build APK(s)**. The app uses Android's built-in UI and WebView, and its only requested permission is Internet access. A local debug build uses the developer's own signing key.
