import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { supabase } from "../../supabase";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const [message, setMessage] = useState("Подтверждаем почту…");

  useEffect(() => {
    let active = true;
    const completeAuth = async () => {
      try {
        const code = one(params.code as string | string[] | undefined);
        // Supabase's implicit flow returns access/refresh tokens after `#`.
        // Expo Router exposes that whole fragment as the special `#` param,
        // so read both regular search params and the fragment.
        const rawHash = one(params["#"] as string | string[] | undefined) ?? "";
        const fragment = new URLSearchParams(rawHash.replace(/^#/, ""));
        const tokenHash = one(params.token_hash as string | string[] | undefined)
          ?? fragment.get("token_hash")
          ?? undefined;
        const type = one(params.type as string | string[] | undefined)
          ?? fragment.get("type")
          ?? undefined;
        const accessToken = one(params.access_token as string | string[] | undefined)
          ?? fragment.get("access_token")
          ?? undefined;
        const refreshToken = one(params.refresh_token as string | string[] | undefined)
          ?? fragment.get("refresh_token")
          ?? undefined;
        const errorDescription = one(params.error_description as string | string[] | undefined)
          ?? fragment.get("error_description")
          ?? undefined;
        if (errorDescription) throw new Error(errorDescription.replace(/\+/g, " "));

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (tokenHash && (type === "signup" || type === "recovery")) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type,
          });
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        } else {
          throw new Error("Ссылка устарела или повреждена. Запросите новое письмо.");
        }

        if (type === "recovery") {
          const pendingEmail = (await AsyncStorage.getItem("pendingRecoveryEmail")) ?? "";
          await AsyncStorage.removeItem("pendingRecoveryEmail");
          if (active) {
            router.replace({
              pathname: "/login",
              params: { reset: "1", email: pendingEmail },
            });
          }
          return;
        }

        if (active) router.replace("/");
      } catch (error) {
        if (active) {
          const text = error instanceof Error ? error.message : "Откройте письмо ещё раз или запросите новую ссылку.";
          setMessage(`Не удалось подтвердить почту: ${text}`);
        }
      }
    };
    void completeAuth();
    return () => {
      active = false;
    };
  }, [params["#"], params.access_token, params.code, params.error_description, params.refresh_token, params.token_hash, params.type, router]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {!message.startsWith("Не удалось") && <ActivityIndicator size="large" color="#1976d2" />}
        <Text style={styles.message}>{message}</Text>
        {message.startsWith("Не удалось") && (
          <TouchableOpacity style={styles.button} onPress={() => router.replace("/login")}>
            <Text style={styles.buttonText}>Вернуться ко входу</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  content: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  message: { marginTop: 18, color: "#2c3e50", fontSize: 16, textAlign: "center" },
  button: { marginTop: 20, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, backgroundColor: "#1976d2" },
  buttonText: { color: "#fff", fontWeight: "bold" },
});
