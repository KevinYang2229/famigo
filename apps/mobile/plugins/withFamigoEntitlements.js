const { withEntitlementsPlist } = require("expo/config-plugins");

// Run after the share and notification plugins, including non-clean prebuilds.
module.exports = (config, { mode }) =>
  withEntitlementsPlist(config, (mod) => {
    const entitlements = mod.modResults;
    const groups = entitlements["com.apple.security.application-groups"];
    if (Array.isArray(groups)) {
      entitlements["com.apple.security.application-groups"] = [...new Set(groups)];
    }
    entitlements["aps-environment"] = mode;
    return mod;
  });
