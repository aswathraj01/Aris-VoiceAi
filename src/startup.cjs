'use strict';

// Read and write the identical executable and arguments. Never register a
// development executable or rewrite the login item on a routine launch.
function loginItem(app, executable, offline, enabled) {
  if (!app.isPackaged) return false;
  const target = { path: executable, args: offline ? ['--offline'] : [] };
  if (typeof enabled === 'boolean') {
    app.setLoginItemSettings({ ...target, name: 'com.aris.assistant', openAtLogin: enabled });
  }
  return app.getLoginItemSettings(target).openAtLogin;
}
module.exports = { loginItem };
