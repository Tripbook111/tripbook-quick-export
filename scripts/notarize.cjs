const { notarize } = require("@electron/notarize");

exports.default = async function notarizeApp(context) {
  if (context.electronPlatformName !== "darwin") return;

  const keychainProfile = process.env.NOTARY_KEYCHAIN_PROFILE;
  if (!keychainProfile) {
    console.log(
      "Skipping Apple notarization: NOTARY_KEYCHAIN_PROFILE is not configured.",
    );
    return;
  }

  const { appOutDir, packager } = context;
  const appName = packager.appInfo.productFilename;

  await notarize({
    appPath: `${appOutDir}/${appName}.app`,
    keychainProfile,
  });
};
