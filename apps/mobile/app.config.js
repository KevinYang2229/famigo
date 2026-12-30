// Keep local-only builds usable without remote notification entitlements.
module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PUBLIC_FAMIGO_EAS_PROJECT_ID || config.extra?.eas?.projectId;
  if (!projectId) return config;
  if (config.extra?.eas?.projectId && config.extra.eas.projectId !== projectId) {
    throw new Error("Famigo EAS project ID differs from app.json");
  }
  const profile = process.env.EAS_BUILD_PROFILE;
  const mode = profile === "preview" || profile === "production" ? "production" : "development";
  return {
    ...config,
    extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
    ios: { ...config.ios, entitlements: { ...config.ios?.entitlements, "aps-environment": mode } },
    plugins: [
      ["./plugins/withFamigoEntitlements", { mode }],
      ...config.plugins.map((plugin) =>
        Array.isArray(plugin) && plugin[0] === "expo-notifications"
          ? [plugin[0], { ...plugin[1], enableRemoteNotifications: true, mode }]
          : plugin,
      ),
    ],
  };
};
