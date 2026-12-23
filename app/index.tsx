import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../supabase";

const welcomeImage = require("../assets/images/welcome-bg.jpg");

type Destination =
  | { pathname: "/login" }
  | { pathname: "/home"; params: { role: string; phone: string } };

export default function IndexScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [destination, setDestination] = useState<Destination | null>(null);
  const [canContinue, setCanContinue] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      try {
        const { data: authData } = await supabase.auth.getSession();
        if (!authData.session) {
          await AsyncStorage.removeItem("user");
          if (active) setDestination({ pathname: "/login" });
          return;
        }

        const { data: profile, error } = await supabase
          .from("user_profiles")
          .select("id, email, phone, role, full_name, avatar_url")
          .eq("id", authData.session.user.id)
          .single();
        if (error || !profile) throw error ?? new Error("Профиль не найден");
        await AsyncStorage.setItem("user", JSON.stringify(profile));
        if (active) {
          setDestination({
            pathname: "/home",
            params: { role: profile.role, phone: profile.phone ?? "" },
          });
        }
      } catch {
        await AsyncStorage.removeItem("user");
        if (active) setDestination({ pathname: "/login" });
      }
    };
    void checkAuth();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) {
      setCanContinue(true);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  useEffect(() => {
    if (canContinue && destination) router.replace(destination as never);
  }, [canContinue, destination, router]);

  const bgHeight = height + insets.bottom + 20;

  return (
    <Pressable style={styles.background} onPress={() => setCanContinue(true)}>
      <Image
        source={welcomeImage}
        style={{
          position: "absolute",
          width,
          height: bgHeight,
          left: 0,
          top: 0,
        }}
        resizeMode="cover"
        pointerEvents="none"
      />
      <View style={styles.dim} pointerEvents="none" />

      <View style={[styles.top, { paddingTop: Math.max(50, insets.top + 24) }]}>
        <Text style={styles.greeting}>Салом!</Text>
        <Text style={styles.title}>Хуш омадед ба</Text>
      </View>

      <View
        style={[
          styles.bottom,
          { paddingBottom: Math.max(16, insets.bottom + 8) },
        ]}
      >
        <Text style={styles.hint}>
          {secondsLeft > 0
            ? `Нажмите, чтобы продолжить · ${secondsLeft}`
            : "Нажмите, чтобы продолжить"}
        </Text>
        {!destination && <Text style={styles.loading}>Подключаемся…</Text>}
      </View>
    </Pressable>
  );
}

const fill = {
  position: "absolute" as const,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: "#17354b" },
  dim: { ...fill, backgroundColor: "rgba(0,0,0,0.12)" },
  top: { alignItems: "center", paddingHorizontal: 24, zIndex: 2 },
  greeting: {
    fontSize: 40,
    color: "#fff",
    fontWeight: "bold",
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 2 },
  },
  title: {
    fontSize: 26,
    color: "#fff",
    fontWeight: "600",
    marginTop: 6,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 2 },
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    paddingHorizontal: 20,
    zIndex: 2,
  },
  hint: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowRadius: 4,
  },
  loading: {
    color: "#fff",
    fontSize: 13,
    marginTop: 6,
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowRadius: 4,
  },
});
