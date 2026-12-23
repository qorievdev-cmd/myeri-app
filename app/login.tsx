import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../supabase";

type AuthMode = "login" | "register" | "recovery";
type AuthStep = "credentials" | "emailSent" | "resetPassword";
type Lang = "tj" | "ru";

const AUTH_REDIRECT = Linking.createURL("auth/callback");
const welcomeImage = require("../assets/images/welcome-bg.jpg");

const T = {
  tj: {
    heading: "Салом!\nХуш омадед ба",
    email: "Почтаи электронӣ",
    password: "Парол",
    login: "Даромадан",
    register: "Бақайдгирӣ",
    recovery: "Барқарорсозии парол",
    forgot: "Паролро фаромӯш кардед?",
    haveAccount: "Аккаунт доред? Даромадан",
    noAccount: "Аккаунт надоред? Бақайдгирӣ",
    sendLink: "Фиристодани пайванд",
    back: "Бозгашт",
    sentTitle: "Пайванд фиристода шуд",
    sentText: "Почтаи худро тафтиш кунед ва пайвандро кушоед.",
    newPassword: "Пароли нав",
    savePassword: "Нигоҳ доштани парол",
    errors: {
      empty: "Почта ва паролро ворид кунед.",
      short: "Парол бояд ҳадди ақал 6 аломат дошта бошад.",
      generic: "Хато. Аз нав кӯшиш кунед.",
      invalid: "Почта ё парол нодуруст аст.",
      exists: "Ин почта аллакай ба қайд гирифта шудааст.",
      email: "Почтаи электрониро дуруст ворид кунед.",
    },
  },
  ru: {
    heading: "Здравствуйте!\nДобро пожаловать",
    email: "Электронная почта",
    password: "Пароль",
    login: "Войти",
    register: "Регистрация",
    recovery: "Восстановление пароля",
    forgot: "Забыли пароль?",
    haveAccount: "Уже есть аккаунт? Войти",
    noAccount: "Нет аккаунта? Регистрация",
    sendLink: "Отправить ссылку",
    back: "Назад",
    sentTitle: "Ссылка отправлена",
    sentText: "Проверьте почту и перейдите по ссылке.",
    newPassword: "Новый пароль",
    savePassword: "Сохранить пароль",
    errors: {
      empty: "Введите почту и пароль.",
      short: "Пароль должен быть не менее 6 символов.",
      generic: "Ошибка. Попробуйте ещё раз.",
      invalid: "Неверная почта или пароль.",
      exists: "Эта почта уже зарегистрирована.",
      email: "Введите корректную почту.",
    },
  },
};

function translateError(message: string, lang: Lang) {
  const lower = message.toLowerCase();
  const e = T[lang].errors;
  if (lower.includes("invalid login")) return e.invalid;
  if (lower.includes("already registered") || lower.includes("already been registered")) return e.exists;
  if (lower.includes("email")) return e.email;
  return e.generic;
}

export default function LoginScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [lang, setLang] = useState<Lang>("tj");
  const [mode, setMode] = useState<AuthMode>("login");
  const [step, setStep] = useState<AuthStep>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const t = T[lang];
  const bgHeight = height + insets.bottom + 20;

  useEffect(() => {
    const sub = Linking.addEventListener("url", async ({ url }) => {
      if (url.includes("auth/callback") || url.includes("reset")) {
        setMode("recovery");
        setStep("resetPassword");
      }
    });
    return () => sub.remove();
  }, []);

  const goHome = (role: string, phone: string) => {
    router.replace({
      pathname: "/home",
      params: { role, phone, email },
    });
  };

  const loadProfile = async (userId: string) => {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("role, phone")
      .eq("id", userId)
      .single();
    if (profile) {
      await AsyncStorage.setItem("user", JSON.stringify(profile));
      goHome(profile.role ?? "user", profile.phone ?? "");
    } else {
      goHome("user", "");
    }
  };

  const onLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t.errors.empty);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      if (data.user) await loadProfile(data.user.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      Alert.alert(translateError(msg, lang));
    } finally {
      setLoading(false);
    }
  };

  const onRegister = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t.errors.empty);
      return;
    }
    if (password.length < 6) {
      Alert.alert(t.errors.short);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: AUTH_REDIRECT },
      });
      if (error) throw error;
      if (data.user) {
        await supabase.from("user_profiles").upsert({
          id: data.user.id,
          email: email.trim(),
          role: "user",
          phone: "",
        });
      }
      Alert.alert("OK", lang === "tj" ? "Почтаи худро тафтиш кунед." : "Проверьте почту для подтверждения.");
      setMode("login");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      Alert.alert(translateError(msg, lang));
    } finally {
      setLoading(false);
    }
  };

  const onRecovery = async () => {
    if (!email.trim()) {
      Alert.alert(t.errors.email);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: AUTH_REDIRECT,
      });
      if (error) throw error;
      setStep("emailSent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      Alert.alert(translateError(msg, lang));
    } finally {
      setLoading(false);
    }
  };

  const onSavePassword = async () => {
    if (newPassword.length < 6) {
      Alert.alert(t.errors.short);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      Alert.alert("OK", lang === "tj" ? "Парол нав шуд." : "Пароль обновлён.");
      setMode("login");
      setStep("credentials");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      Alert.alert(translateError(msg, lang));
    } finally {
      setLoading(false);
    }
  };

  const submit = () => {
    if (mode === "login") return onLogin();
    if (mode === "register") return onRegister();
    if (step === "resetPassword") return onSavePassword();
    return onRecovery();
  };

  const title =
    mode === "login"
      ? t.login
      : mode === "register"
        ? t.register
        : step === "resetPassword"
          ? t.newPassword
          : t.recovery;

  return (
    <View style={styles.background}>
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

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.container, { paddingTop: insets.top }]}>
          <View style={[styles.header, { paddingTop: Math.max(20, insets.top) }]}>
            <TouchableOpacity
              style={styles.langSwitch}
              onPress={() => setLang(lang === "tj" ? "ru" : "tj")}
            >
              <Text style={styles.langText}>{lang === "tj" ? "РУ" : "ТҶ"}</Text>
            </TouchableOpacity>
            <Text style={styles.heading}>{t.heading}</Text>
          </View>

          {step === "emailSent" ? (
            <View style={styles.sentBox}>
              <Ionicons name="mail-open" size={54} color="#fff" />
              <Text style={styles.sentTitle}>{t.sentTitle}</Text>
              <Text style={styles.sentText}>{t.sentText}</Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => {
                  setStep("credentials");
                  setMode("login");
                }}
              >
                <Text style={styles.primaryBtnText}>{t.back}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              {mode !== "recovery" && (
                <>
                  <View style={styles.inputWrap}>
                    <Ionicons name="mail-outline" size={22} color="#7f8c8d" />
                    <TextInput
                      style={styles.input}
                      placeholder={t.email}
                      placeholderTextColor="#7f8c8d"
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      keyboardType="email-address"
                    />
                  </View>

                  {step !== "resetPassword" ? (
                    <View style={styles.inputWrap}>
                      <Ionicons name="lock-closed-outline" size={22} color="#7f8c8d" />
                      <TextInput
                        style={styles.input}
                        placeholder={t.password}
                        placeholderTextColor="#7f8c8d"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                      />
                    </View>
                  ) : (
                    <View style={styles.inputWrap}>
                      <Ionicons name="key-outline" size={22} color="#7f8c8d" />
                      <TextInput
                        style={styles.input}
                        placeholder={t.newPassword}
                        placeholderTextColor="#7f8c8d"
                        value={newPassword}
                        onChangeText={setNewPassword}
                        secureTextEntry
                      />
                    </View>
                  )}
                </>
              )}

              {mode === "recovery" && step !== "resetPassword" && (
                <View style={styles.inputWrap}>
                  <Ionicons name="mail-outline" size={22} color="#7f8c8d" />
                  <TextInput
                    style={styles.input}
                    placeholder={t.email}
                    placeholderTextColor="#7f8c8d"
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                </View>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, loading && { opacity: 0.6 }]}
                onPress={submit}
                disabled={loading}
              >
                <Text style={styles.primaryBtnText}>
                  {mode === "login"
                    ? t.login
                    : mode === "register"
                      ? t.register
                      : step === "resetPassword"
                        ? t.savePassword
                        : t.sendLink}
                </Text>
              </TouchableOpacity>

              {mode === "login" && (
                <>
                  <TouchableOpacity onPress={() => setMode("recovery")}>
                    <Text style={styles.link}>{t.forgot}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setMode("register")}>
                    <Text style={styles.link}>{t.noAccount}</Text>
                  </TouchableOpacity>
                </>
              )}

              {mode === "register" && (
                <TouchableOpacity onPress={() => setMode("login")}>
                  <Text style={styles.link}>{t.haveAccount}</Text>
                </TouchableOpacity>
              )}

              {mode === "recovery" && (
                <TouchableOpacity
                  onPress={() => {
                    setMode("login");
                    setStep("credentials");
                  }}
                >
                  <Text style={styles.link}>{t.back}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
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
  dim: { ...fill, backgroundColor: "rgba(0,0,0,0.22)" },
  container: { flex: 1, paddingHorizontal: 24 },
  header: { alignItems: "center", paddingBottom: 20, position: "relative" },
  langSwitch: {
    position: "absolute",
    right: 0,
    top: 0,
    backgroundColor: "#2c3e50",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    zIndex: 10,
  },
  langText: { color: "#fff", fontWeight: "bold" },
  heading: {
    fontSize: 34,
    color: "#fff",
    fontWeight: "bold",
    textAlign: "center",
    marginTop: 60,
    lineHeight: 42,
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 2 },
  },
  form: { marginTop: 10 },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 16,
    paddingHorizontal: 16,
    marginBottom: 14,
    height: 56,
  },
  input: { flex: 1, fontSize: 16, color: "#2c3e50", marginLeft: 10 },
  primaryBtn: {
    backgroundColor: "#1976d2",
    borderRadius: 16,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    elevation: 3,
  },
  primaryBtnText: { color: "#fff", fontSize: 18, fontWeight: "bold" },
  link: {
    color: "#fff",
    fontSize: 15,
    textAlign: "center",
    marginTop: 16,
    textShadowColor: "rgba(0,0,0,0.7)",
    textShadowRadius: 4,
  },
  sentBox: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  sentTitle: { color: "#fff", fontSize: 24, fontWeight: "bold", marginTop: 16 },
  sentText: { color: "#fff", fontSize: 15, textAlign: "center", marginTop: 8, marginBottom: 24 },
});

