import { Stack } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { supabase } from "../supabase";

export default function RootLayout() {
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    });
    if (AppState.currentState === "active") supabase.auth.startAutoRefresh();
    return () => {
      subscription.remove();
      supabase.auth.stopAutoRefresh();
    };
  }, []);

  return (
    <Stack id="root" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="login" />
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="home" />
      <Stack.Screen name="services/all_services" />
      <Stack.Screen name="services/masters" />
      <Stack.Screen name="services/medicine" />
      <Stack.Screen name="services/transport" />
      <Stack.Screen name="services/delivery" />
      <Stack.Screen name="services/tutors" />
      <Stack.Screen name="services/map" />
      <Stack.Screen name="services/shops" />
      <Stack.Screen name="services/review" />
      <Stack.Screen name="services/events" />
      <Stack.Screen name="services/profile" />
      <Stack.Screen name="services/admin" />
      <Stack.Screen name="services/bookings" />
      <Stack.Screen name="services/support" />
      <Stack.Screen name="services/weather" />
    </Stack>
  );
}
