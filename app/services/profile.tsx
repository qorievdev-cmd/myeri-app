import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Image,
  ImageBackground,
  Modal,
  SafeAreaView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../../supabase";

export default function ProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const [phone, setPhone] = useState((params.phone as string) || "");
  const [role, setRole] = useState((params.role as string) || "");

  const [userData, setUserData] = useState<any>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [legacyModalVisible, setLegacyModalVisible] = useState(false);
  const [legacyPhone, setLegacyPhone] = useState("");
  const [legacyPassword, setLegacyPassword] = useState("");
  const [newName, setNewName] = useState("");
  const [newImage, setNewImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const theme = isDarkMode ? darkTheme : lightTheme;
  const isMaster = role === "master";

  useEffect(() => {
    fetchUserProfile();
  }, []);

  const fetchUserProfile = async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return;
    const { data, error } = await supabase
      .from("user_profiles")
      .select("*")
      .eq("id", authData.user.id)
      .single();
    if (error || !data) return;
    setPhone(data.phone || "");
    setRole(data.role || "client");
    setUserData(data);
    setNewName(data.full_name || "");
    setNewImage(data.avatar_url || null);
    await AsyncStorage.setItem("user", JSON.stringify(data));
  };

  const claimOldAccount = async () => {
    const digits = legacyPhone.replace(/\D/g, "").slice(-9);
    if (digits.length !== 9 || !legacyPassword) {
      Alert.alert("Старый аккаунт", "Введите старый номер и прежний пароль.");
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await supabase.rpc("claim_legacy_profile_by_password", {
        candidate_phone: `+992${digits}`,
        legacy_password: legacyPassword,
      });
      if (error) throw error;
      if (!data) throw new Error("Не удалось подключить старый аккаунт.");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw authError ?? new Error("Войдите повторно.");
      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("id, email, phone, role, full_name, avatar_url")
        .eq("id", authData.user.id)
        .single();
      if (profileError || !profile) throw profileError ?? new Error("Не удалось загрузить профиль.");

      await AsyncStorage.setItem("user", JSON.stringify(profile));
      setPhone(profile.phone || "");
      setRole(profile.role || "client");
      setUserData(profile);
      setLegacyModalVisible(false);
      setLegacyPassword("");
      Alert.alert("Готово", "Старый профиль, объявления и роль подключены.");
      router.replace({ pathname: "/home", params: { role: profile.role, phone: profile.phone || "" } });
    } catch (error: any) {
      Alert.alert("Не удалось подключить аккаунт", error?.message || "Проверьте номер и старый пароль.");
    } finally {
      setIsLoading(false);
    }
  };

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled) setNewImage(result.assets[0].uri);
  };

  const saveProfile = async () => {
    if (!userData) return;
    setIsLoading(true);
    try {
      let finalPhotoUrl = userData.avatar_url;

      if (newImage && !newImage.startsWith("http")) {
        const fileName = `${userData.id}/avatar_${Date.now()}.jpg`;
        const file = new File(newImage);
        const bytes = await file.bytes();

        const { error: uploadError } = await supabase.storage
          .from("photos")
          .upload(fileName, bytes, { contentType: "image/jpeg" });
        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from("photos")
          .getPublicUrl(fileName);
        finalPhotoUrl = urlData.publicUrl;
      }

      const { error } = await supabase
        .from("user_profiles")
        .update({ full_name: newName, avatar_url: finalPhotoUrl })
        .eq("id", userData.id);

      if (error) throw error;

      setUserData({
        ...userData,
        full_name: newName,
        avatar_url: finalPhotoUrl,
      });

      const updatedLocalUser = {
        ...userData,
        full_name: newName,
        avatar_url: finalPhotoUrl,
      };
      await AsyncStorage.setItem("user", JSON.stringify(updatedLocalUser));

      setEditModalVisible(false);
      Alert.alert("Успех", "Профиль обновлен!");
    } catch (e: any) {
      Alert.alert("Ошибка", e.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    await AsyncStorage.removeItem("user");
    router.replace("/login");
  };

  const handleSOS = () => {
    Alert.alert(
      "Экстренная помощь",
      "Скорая: 103\nПолиция: 102\nПожарная: 101\nГазовая служба: 104",
    );
  };

  return (
    <ImageBackground
      source={{
        uri: "https://sgvhkosfqhyjakaxxmwf.supabase.co/storage/v1/object/public/photos/bg-park.jpg",
      }}
      style={styles.bgImage}
    >
      <View style={[styles.overlayBg, { backgroundColor: theme.bg }]}>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()}>
              <Ionicons name="arrow-back" size={24} color={theme.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: theme.text }]}>
              Профиль
            </Text>
            <TouchableOpacity
              onPress={() => setEditModalVisible(true)}
              style={{ marginLeft: "auto" }}
            >
              <Ionicons name="pencil" size={24} color={theme.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.profileInfo}>
            {userData?.avatar_url ? (
              <Image
                source={{ uri: userData.avatar_url }}
                style={styles.avatarImage}
              />
            ) : (
              <Ionicons name="person-circle" size={100} color={theme.primary} />
            )}

            <Text style={[styles.name, { color: theme.text }]}>
              {userData?.full_name || "Без имени"}
            </Text>
            {phone ? (
              <Text style={[styles.phone, { color: theme.subText }]}>+992 {phone}</Text>
            ) : null}
            {userData?.email ? (
              <Text style={[styles.phone, { color: theme.subText }]}>{userData.email}</Text>
            ) : null}
            <Text style={[styles.roleText, { color: theme.subText }]}>
              Роль: {isMaster ? "Мастер" : "Клиент"}
            </Text>
          </View>

          <View style={styles.buttons}>
            <View style={[styles.themeRow, { backgroundColor: theme.card }]}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons
                  name={isDarkMode ? "moon" : "sunny"}
                  size={24}
                  color={theme.primary}
                />
                <Text style={[styles.themeText, { color: theme.text }]}>
                  Темная тема
                </Text>
              </View>
              <Switch value={isDarkMode} onValueChange={setIsDarkMode} />
            </View>

            {isMaster && (
              <TouchableOpacity
                style={[
                  styles.button,
                  { backgroundColor: theme.primary, marginTop: 10 },
                ]}
                onPress={() =>
                  Alert.alert(
                    "Мои объявления",
                    "Здесь будут ваши услуги (в разработке)",
                  )
                }
              >
                <Ionicons name="list" size={24} color="#fff" />
                <Text style={styles.buttonText}>Мои объявления</Text>
              </TouchableOpacity>
            )}

            {!userData?.phone && (
              <TouchableOpacity
                style={[styles.button, { backgroundColor: "#1976d2", marginTop: 10 }]}
                onPress={() => setLegacyModalVisible(true)}
              >
                <Ionicons name="link" size={24} color="#fff" />
                <Text style={styles.buttonText}>Подключить старый аккаунт</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: "#e74c3c", marginTop: 10 },
              ]}
              onPress={handleSOS}
            >
              <Ionicons name="call" size={24} color="#fff" />
              <Text style={styles.buttonText}>Экстренная помощь</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.button,
                { backgroundColor: "#7f8c8d", marginTop: 10 },
              ]}
              onPress={handleLogout}
            >
              <Ionicons name="log-out" size={24} color="#fff" />
              <Text style={styles.buttonText}>Выйти</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>

      <Modal
        visible={editModalVisible}
        transparent={true}
        animationType="slide"
      >
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Редактировать профиль</Text>

            <TouchableOpacity style={styles.imagePicker} onPress={pickImage}>
              {newImage ? (
                <Image
                  source={{ uri: newImage }}
                  style={{ width: "100%", height: "100%", borderRadius: 50 }}
                />
              ) : (
                <View style={{ alignItems: "center" }}>
                  <Ionicons name="camera" size={30} color="#7f8c8d" />
                  <Text style={{ fontSize: 10, color: "#7f8c8d" }}>
                    Добавить фото
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Ваше имя и фамилия"
              value={newName}
              onChangeText={setNewName}
            />

            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                marginTop: 15,
              }}
            >
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#bdc3c7" }]}
                onPress={() => setEditModalVisible(false)}
                disabled={isLoading}
              >
                <Text style={styles.modalBtnText}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={saveProfile}
                disabled={isLoading}
              >
                <Text style={styles.modalBtnText}>
                  {isLoading ? "Загрузка..." : "Сохранить"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={legacyModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Подключить прежний профиль</Text>
            <Text style={styles.legacyHelp}>
              Введите старый номер и пароль от прежнего аккаунта. SMS не потребуется. После подключения старый пароль будет удалён.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Старый номер телефона"
              keyboardType="phone-pad"
              value={legacyPhone}
              onChangeText={setLegacyPhone}
            />
            <TextInput
              style={styles.input}
              placeholder="Старый пароль"
              secureTextEntry
              autoCapitalize="none"
              value={legacyPassword}
              onChangeText={setLegacyPassword}
            />
            <View style={{ flexDirection: "row", marginTop: 8 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: "#bdc3c7" }]}
                onPress={() => setLegacyModalVisible(false)}
                disabled={isLoading}
              >
                <Text style={styles.modalBtnText}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={() => void claimOldAccount()}
                disabled={isLoading}
              >
                <Text style={styles.modalBtnText}>{isLoading ? "Подождите…" : "Подключить"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ImageBackground>
  );
}

const lightTheme = {
  bg: "rgba(245, 246, 250, 0.9)",
  text: "#2c3e50",
  subText: "#7f8c8d",
  primary: "#1976d2",
  card: "#fff",
};
const darkTheme = {
  bg: "rgba(30, 30, 30, 0.95)",
  text: "#ecf0f1",
  subText: "#bdc3c7",
  primary: "#3498db",
  card: "#34495e",
};

const styles = StyleSheet.create({
  bgImage: { flex: 1, width: "100%", height: "100%" },
  overlayBg: { flex: 1 },
  container: { flex: 1, padding: 20 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 30 },
  headerTitle: { fontSize: 20, fontWeight: "bold", marginLeft: 15 },
  profileInfo: { alignItems: "center", marginBottom: 30 },
  avatarImage: { width: 100, height: 100, borderRadius: 50, marginBottom: 10 },
  name: { fontSize: 24, fontWeight: "bold", marginTop: 10 },
  phone: { fontSize: 16, marginBottom: 10 },
  roleText: { fontSize: 16, fontWeight: "600" },
  buttons: { width: "100%" },
  themeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 15,
    borderRadius: 12,
    marginBottom: 15,
  },
  themeText: { fontSize: 16, fontWeight: "bold", marginLeft: 10 },
  button: {
    flexDirection: "row",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
    marginLeft: 10,
  },
  modalBg: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    padding: 20,
  },
  modalContent: { backgroundColor: "#fff", borderRadius: 20, padding: 20 },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 15,
    textAlign: "center",
  },
  imagePicker: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "#f5f6fa",
    alignSelf: "center",
    marginBottom: 15,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ddd",
    borderStyle: "dashed",
  },
  input: {
    backgroundColor: "#f5f6fa",
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
  },
  legacyHelp: { color: "#566573", lineHeight: 20, marginBottom: 14 },
  modalBtn: {
    flex: 1,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginHorizontal: 5,
  },
  modalBtnText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
});
