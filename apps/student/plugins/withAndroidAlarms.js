const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

function withAndroidAlarms(config) {
  // 1. AndroidManifest.xml: Inject declarative flags for lockscreen wakeup
  config = withAndroidManifest(config, async (config) => {
    const androidManifest = config.modResults;
    const mainApplication = androidManifest.manifest.application?.[0];

    if (mainApplication && mainApplication.activity) {
      mainApplication.activity.forEach((activity) => {
        if (activity.$ && activity.$['android:name'] === '.MainActivity') {
          // Allow the activity to wake the screen and display over the Android lock screen
          activity.$['android:showWhenLocked'] = 'true';
          activity.$['android:turnScreenOn'] = 'true';
          activity.$['android:inheritShowWhenLocked'] = 'true';
          activity.$['android:showForAllUsers'] = 'true';
        }
      });
    }

    return config;
  });

  // 2. MainActivity.kt / MainActivity.java: Programmatically call setShowWhenLocked & setTurnScreenOn
  config = withMainActivity(config, async (config) => {
    const contents = config.modResults.contents;

    // Check if code is already injected
    if (contents.includes('setShowWhenLocked(true)')) {
      return config;
    }

    const windowFlagsCode = `
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      window.addFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
        android.view.WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD or
        android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
`;

    // Inject right after super.onCreate
    if (contents.includes('super.onCreate')) {
      config.modResults.contents = contents.replace(
        /super\.onCreate\([^\)]*\)/,
        (match) => `${match}${windowFlagsCode}`
      );
    }

    return config;
  });

  return config;
}

module.exports = withAndroidAlarms;
