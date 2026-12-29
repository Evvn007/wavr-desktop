// No-op Windows signer: installers stay unsigned (SmartScreen warning),
// but providing a custom signer makes electron-builder run its signing
// phase, so the afterSign hook fires after signAndEditExecutable has
// edited wavr.exe icon/metadata. scripts/evs-sign.cjs then re-applies
// the castlabs EVS production VMP signature to the final exe; signing
// only in afterPack left the signature invalidated by the exe edit and
// Spotify refused the mirror licence with HTTP 403.
exports.default = async function winSignNoop() {};
