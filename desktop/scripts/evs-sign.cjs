// castlabs EVS production VMP signing (electron-builder afterPack).
//
// The castlabs Electron fork ships development-VMP-signed; Spotify's
// licence server can reject that with HTTP 403 (the mirror then never
// lands). EVS re-signs the packaged app with a production signature.
// Signing must happen after packaging (electron-builder rewrites the
// binary) and before the installers are made from it — exactly what
// afterPack is. Needs a free castlabs EVS account:
//   python3 -m pip install castlabs-evs
//   python3 -m castlabs_evs.account signup
// CI passes the account via EVS_ACCOUNT_NAME / EVS_PASSWD secrets.
// Without them this warns and skips, so unsigned preview builds still
// work; with them, a signing failure fails the build loudly.
const { execFileSync } = require('node:child_process');

exports.default = async function evsSign(context) {
  const platform = context.electronPlatformName;
  if (platform !== 'win32' && platform !== 'darwin') return;
  const account = process.env.EVS_ACCOUNT_NAME;
  const passwd = process.env.EVS_PASSWD;
  if (!account || !passwd) {
    console.warn(
      '::warning::EVS_ACCOUNT_NAME/EVS_PASSWD not set; skipping production VMP signing (Spotify mirror licence may be refused with HTTP 403)',
    );
    return;
  }
  const python = process.platform === 'win32' ? 'python' : 'python3';
  console.log(`EVS: production VMP signing ${context.appOutDir}`);
  execFileSync(
    python,
    [
      '-m', 'castlabs_evs.vmp', '--no-ask', 'sign-pkg',
      '-A', account, '-P', passwd,
      context.appOutDir,
    ],
    { stdio: 'inherit', env: { ...process.env, EVS_NO_ASK: '1' } },
  );
  execFileSync(
    python,
    ['-m', 'castlabs_evs.vmp', '--no-ask', 'verify-pkg', context.appOutDir],
    { stdio: 'inherit', env: { ...process.env, EVS_NO_ASK: '1' } },
  );
  console.log('EVS: production VMP signing done and verified');
};
