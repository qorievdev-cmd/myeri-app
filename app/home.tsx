import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ImageBackground,
  Platform,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../supabase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function HomeScreen() {
  const [lang, setLang] = useState("tj");
  const router = useRouter();
  const { role, phone } = useLocalSearchParams();

  const isAdmin = role === "admin";

  useEffect(() => {
    let active = true;
    const prepareNotifications = async () => {
      const { data: authData } = await supabase.auth.getUser();
      const id = authData.user?.id ?? "";
      if (!id || !active) return;
      const permission = await Notifications.getPermissionsAsync();
      const finalStatus = permission.status === "granted"
        ? "granted"
        : (await Notifications.requestPermissionsAsync()).status;
      if (finalStatus === "granted") {
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "Уведомления Ёри-и Ман",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#1976d2",
          });
        }
        const projectId = Constants.expoConfig?.extra?.eas?.projectId;
        if (projectId) {
          try {
            const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
            await supabase.from("user_profiles").update({ push_token: token }).eq("id", id);
          } catch (error) {
            console.log("Не удалось зарегистрировать push-уведомления", error);
          }
        }
      }

    };
    void prepareNotifications();
    return () => {
      active = false;
    };
  }, []);

  const t = {
    tj: {
      title: "Ёри-и Ман",
      services: "Хизматрасониҳо",
      map: "Харитаи Ёрӣ",
      weather: "Обу ҳаво",
      news: "Афиша",
      review: "Баҳодиҳӣ",
      share: "Мубодила",
      ad: "Ҷои реклама",
      bookings: "Сабти қабул",
      support: "Техникӣ",
    },
    ru: {
      title: "Ёри-и Ман",
      services: "Услуги",
      map: "Карта Ёри",
      weather: "Погода",
      news: "Афиша",
      review: "Оценка",
      share: "Поделиться",
      ad: "Место для рекламы",
      bookings: "Записи и уведомления",
      support: "Техподдержка",
    },
  }[lang as "tj" | "ru"];

  const onShare = async () => {
    try {
      await Share.share({
        message: "Скачай приложение Ёри-и Ман! Ссылка: https://myeri.app",
      });
    } catch (error) {
      console.log(error);
    }
  };

  return (
    <ImageBackground
      source={{
        uri: "https://sgvhkosfqhyjakaxxmwf.supabase.co/storage/v1/object/public/photos/bg-park.jpg",
      }}
      style={styles.bgImage}
    >
      <View style={styles.overlayBg}>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.profileIcon}
              onPress={() =>
                router.push({
                  pathname: "/services/profile",
                  params: { role, phone },
                })
              }
            >
              <Ionicons name="person-circle" size={36} color="#2c3e50" />
            </TouchableOpacity>
            <Text style={styles.title}>{t.title}</Text>
            <TouchableOpacity
              style={styles.langSwitch}
              onPress={() => setLang(lang === "tj" ? "ru" : "tj")}
            >
              <Text style={styles.langText}>{lang === "tj" ? "РУ" : "ТҶ"}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.grid}>
              <TouchableOpacity
                style={styles.card}
                onPress={() =>
                  router.push({
                    pathname: "/services/all_services",
                    params: { phone, role },
                  })
                }
              >
                <Ionicons name="grid" size={32} color="#1976d2" />
                <Text style={styles.cardTitle}>{t.services}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push("/services/map")}
              >
                <Ionicons name="map" size={32} color="#e91e63" />
                <Text style={styles.cardTitle}>{t.map}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push("/services/weather")}
              >
                <Ionicons name="partly-sunny" size={32} color="#f39c12" />
                <Text style={styles.cardTitle}>{t.weather}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => alert("Афиша появится позже")}
              >
                <Ionicons name="calendar" size={32} color="#8e44ad" />
                <Text style={styles.cardTitle}>{t.news}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push("/services/review")}
              >
                <Ionicons name="star" size={32} color="#ffc107" />
                <Text style={styles.cardTitle}>{t.review}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.card} onPress={onShare}>
                <Ionicons name="share-social" size={32} color="#00b894" />
                <Text style={styles.cardTitle}>{t.share}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push({ pathname: "/services/bookings" as never, params: { phone, role } })}
              >
                <Ionicons name="calendar" size={32} color="#1976d2" />
                <Text style={styles.cardTitle}>{t.bookings}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push({ pathname: "/services/support" as never, params: { role } })}
              >
                <Ionicons name="chatbubbles" size={32} color="#16a085" />
                <Text style={styles.cardTitle}>{t.support}</Text>
              </TouchableOpacity>
              {isAdmin && (
                <TouchableOpacity
                  style={[styles.card, { backgroundColor: "#ffcccc" }]}
                  onPress={() => router.push("/services/admin")}
                >
                  <Ionicons name="shield-checkmark" size={32} color="#c0392b" />
                  <Text style={[styles.cardTitle, { color: "#c0392b" }]}>
                    Админ панель
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              style={styles.adBanner}
              onPress={() => alert("Здесь будет реклама!")}
            >
              <Text style={styles.adText}>📢 {t.ad}</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bgImage: { flex: 1, width: "100%", height: "100%" },
  overlayBg: { flex: 1, backgroundColor: "rgba(245, 246, 250, 0.7)" },
  container: { flex: 1 },
  header: {
    alignItems: "center",
    paddingTop: 40,
    paddingBottom: 20,
    position: "relative",
  },
  profileIcon: { position: "absolute", left: 20, top: 40 },
  title: { fontSize: 36, fontWeight: "bold", color: "#2c3e50" },
  langSwitch: {
    position: "absolute",
    right: 20,
    top: 40,
    backgroundColor: "#2c3e50",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  langText: { color: "#fff", fontWeight: "bold" },
  scrollContent: { padding: 20, paddingBottom: 40 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  card: {
    width: "48%",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    marginBottom: 15,
    alignItems: "center",
    elevation: 4,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#34495e",
    marginTop: 10,
    textAlign: "center",
  },
  adBanner: {
    backgroundColor: "#f1f2f6",
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#ccc",
    borderStyle: "dashed",
  },
  adText: { fontSize: 16, color: "#7f8c8d", fontWeight: "bold" },
});
