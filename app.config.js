module.exports = {
  expo: {
    name: "Ёри-и Ман",
    slug: "myeri",
    version: "1.0.0",
    icon: "./assets/images/icon.png",
    orientation: "portrait",
    scheme: "myeri",
    userInterfaceStyle: "light",
    ios: { supportsTablet: true },
    android: {
      package: "com.anush_0306.myeri",
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#1976d2",
      },
    },
    web: { bundler: "metro", output: "static" },
    plugins: [
      "expo-router",
      "expo-asset",
      ["expo-audio", { microphonePermission: "Ёри-и Ман барои сабти паём ба микрофон дастрасӣ мехоҳад." }],
      "expo-notifications",
    ],
    experiments: { typedRoutes: true },
    extra: { eas: { projectId: "b96cd675-0664-493f-bfd1-f0b3d3dbd522" } },
  },
};
