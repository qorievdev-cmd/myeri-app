import { FontAwesome, Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Button,
  FlatList,
  Image,
  Linking,
  Modal,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../../supabase";
import { isSamePhone } from "../phone";
import { ownPhotoPath, storagePathFromPublicUrl } from "../storage";

export default function MastersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const [currentPhone, setCurrentPhone] = useState((params.phone as string) || "");
  const [currentRole, setCurrentRole] = useState(params.role as string);
  const [currentUserId, setCurrentUserId] = useState("");

  const [masters, setMasters] = useState<any[]>([]);
  const [modalVisible, setModalVisible] = useState(false);

  const [name, setName] = useState("");
  const [job, setJob] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [desc, setDesc] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busyUntil, setBusyUntil] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);

  const appState = useRef(AppState.currentState);

  useEffect(() => {
    const loadUser = async () => {
      const { data: authData } = await supabase.auth.getUser();
      setCurrentUserId(authData.user?.id ?? "");
      const userStr = await AsyncStorage.getItem("user");
      if (userStr) {
        const user = JSON.parse(userStr);
        setCurrentPhone(user.phone || "");
        setCurrentRole(user.role || "client");
      }
    };
    loadUser();
  }, []);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      const updateStatusAndFetch = async () => {
        if (currentRole === "master" && currentUserId) {
          await supabase
            .from("masters")
            .update({ is_online: true })
            .eq("owner_user_id", currentUserId)
            .eq("category", "masters");
        }
        if (isActive) fetchMasters();
      };
      updateStatusAndFetch();
      return () => {
        isActive = false;
        if (currentRole === "master" && currentUserId) {
          supabase
            .from("masters")
            .update({ is_online: false })
            .eq("owner_user_id", currentUserId)
            .eq("category", "masters");
        }
      };
    }, [currentPhone, currentRole, currentUserId]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (currentRole === "master" && currentUserId) {
        if (
          appState.current?.match(/active/) &&
          nextAppState === "background"
        ) {
          supabase
            .from("masters")
            .update({ is_online: false })
            .eq("owner_user_id", currentUserId)
            .eq("category", "masters");
        }
        if (
          appState.current?.match(/inactive|background/) &&
          nextAppState === "active"
        ) {
          supabase
            .from("masters")
            .update({ is_online: true })
            .eq("owner_user_id", currentUserId)
            .eq("category", "masters");
          fetchMasters();
        }
      }
      appState.current = nextAppState;
    });
    return () => subscription.remove();
  }, [currentPhone, currentRole, currentUserId]);

  const fetchMasters = async () => {
    const { data, error } = await supabase
      .from("masters")
      .select("*")
      .eq("category", "masters")
      .order("created_at", { ascending: false });
    if (error) return;
    const listings = data || [];
    if (!listings.length) { setMasters([]); return; }
    const { data: reviews } = await supabase
      .from("master_reviews")
      .select("master_listing_id, rating")
      .in("master_listing_id", listings.map((item) => item.id));
    const stats = new Map<number, { total: number; count: number }>();
    for (const review of reviews || []) {
      const key = Number(review.master_listing_id);
      const current = stats.get(key) || { total: 0, count: 0 };
      current.total += review.rating;
      current.count += 1;
      stats.set(key, current);
    }
    setMasters(listings.map((item) => {
      const summary = stats.get(Number(item.id));
      return { ...item, average_rating: summary ? summary.total / summary.count : 0, review_count: summary?.count || 0 };
    }));
  };

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const openAddModal = () => {
    setEditingId(null);
    setExistingPhotoUrl(null);
    setName("");
    setJob("");
    setPhoneInput("");
    setDesc("");
    setImage(null);
    setBusyUntil("");
    setModalVisible(true);
  };

  const openEditModal = (master: any) => {
    setEditingId(master.id);
    setExistingPhotoUrl(master.photo_url);
    setName(master.name);
    setJob(master.job);
    setPhoneInput(master.phone);
    setDesc(master.description || "");
    setImage(master.photo_url);
    setBusyUntil(master.busy_until || "");
    setModalVisible(true);
  };

  const deleteMaster = (id: number, photoUrl: string) => {
    Alert.alert("Удаление", "Вы уверены?", [
      { text: "Отмена", style: "cancel" },
      {
        text: "Удалить",
        style: "destructive",
        onPress: async () => {
          try {
            const { error: dbError } = await supabase
              .from("masters")
              .delete()
              .eq("id", id);
            if (dbError) throw dbError;
            if (photoUrl) {
              const fileName = storagePathFromPublicUrl(photoUrl);
              if (fileName)
                await supabase.storage.from("photos").remove([fileName]);
            }
            Alert.alert("Успех", "Удалено");
            fetchMasters();
          } catch (error: any) {
            Alert.alert("Ошибка", error.message);
          }
        },
      },
    ]);
  };

  const saveMaster = async () => {
    if (!image) {
      Alert.alert("Ошибка", "Выберите фото");
      return;
    }
    if (!name || !job || !phoneInput) {
      Alert.alert("Ошибка", "Заполните поля");
      return;
    }
    if (!currentUserId) {
      Alert.alert("Вход нужен", "Войдите в свой аккаунт.");
      return;
    }

    setIsLoading(true);
    try {
      let finalPhotoUrl = existingPhotoUrl;
      if (image && !image.startsWith("http")) {
        const fileName = await ownPhotoPath(`${Date.now()}.jpg`);
        const file = new File(image);
        const bytes = await file.bytes();
        const { error: uploadError } = await supabase.storage
          .from("photos")
          .upload(fileName, bytes, { contentType: "image/jpeg" });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage
          .from("photos")
          .getPublicUrl(fileName);
        finalPhotoUrl = urlData.publicUrl;
        if (editingId && existingPhotoUrl) {
          const oldFileName = storagePathFromPublicUrl(existingPhotoUrl);
          if (oldFileName)
            await supabase.storage.from("photos").remove([oldFileName]);
        }
      }

      const masterData: any = {
        name,
        job,
        phone: phoneInput,
        whatsapp: phoneInput,
        description: desc,
        category: "masters",
        moderation_status: "pending",
        photo_url: finalPhotoUrl,
        busy_until: busyUntil,
      };
      if (!editingId) {
        masterData.author_phone = currentPhone || phoneInput;
        masterData.owner_user_id = currentUserId;
      }

      if (editingId) {
        const { error: dbError } = await supabase
          .from("masters")
          .update(masterData)
          .eq("id", editingId);
        if (dbError) throw dbError;
      } else {
        const { error: dbError } = await supabase
          .from("masters")
          .insert([masterData]);
        if (dbError) throw dbError;
      }
      setModalVisible(false);
      await fetchMasters();
      Alert.alert("Отправлено на проверку", "После одобрения администратором объявление станет видно всем.");
    } catch (e: any) {
      Alert.alert("ОШИБКА", e.message);
    } finally {
      setIsLoading(false);
    }
  };

  const canManage = (item: { owner_user_id?: string | null; author_phone?: string | null }) =>
    currentRole === "admin" ||
    (currentRole === "master" && (
      item.owner_user_id === currentUserId || isSamePhone(currentPhone, item.author_phone)
    ));

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#000" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Устоҳо (Мастера)</Text>
      </View>

      <FlatList
        data={masters}
        keyExtractor={(i) => i.id.toString()}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardImageContainer}>
              {item.photo_url ? (
                <Image
                  source={{ uri: item.photo_url }}
                  style={styles.cardImage}
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Ionicons name="person" size={50} color="#bdc3c7" />
                </View>
              )}
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      item.is_online === true ? "#2ecc71" : "#95a5a6",
                  },
                ]}
              >
                <View style={styles.statusDot} />
                <Text style={styles.statusText}>
                  {item.is_online === true ? "В сети" : "Не в сети"}
                </Text>
              </View>
            </View>

            <View style={styles.cardContent}>
              <View style={styles.titleRow}>
                <Text style={styles.nameText}>{item.name}</Text>
                <Text style={styles.jobText}>{item.job}</Text>
              </View>
              {item.busy_until ? (
                <View style={styles.busyBadge}>
                  <Ionicons name="time-outline" size={16} color="#e67e22" />
                  <Text style={styles.busyText}>
                    Принимает заказы с: {item.busy_until}
                  </Text>
                </View>
              ) : (
                <View style={styles.busyBadge}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={16}
                    color="#2ecc71"
                  />
                  <Text style={[styles.busyText, { color: "#2ecc71" }]}>
                    Принимает заказы
                  </Text>
                </View>
              )}
              <Text style={styles.descText}>
                {item.description || "Нет описания"}
              </Text>
              <View style={styles.ratingRow}>
                <Ionicons name={item.review_count ? "star" : "star-outline"} size={17} color="#f1c40f" />
                <Text style={styles.ratingText}>{item.review_count ? `${Number(item.average_rating).toFixed(1)} · ${item.review_count} отзывов` : "Пока без отзывов"}</Text>
              </View>
              <View style={styles.buttonsRow}>
                <TouchableOpacity
                  style={styles.whatsappBtn}
                  onPress={() =>
                    Linking.openURL(
                      `whatsapp://send?phone=${item.whatsapp || item.phone}`,
                    )
                  }
                >
                  <FontAwesome name="whatsapp" size={20} color="#fff" />
                  <Text style={styles.btnText}>WhatsApp</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => Linking.openURL(`tel:${item.phone}`)}
                >
                  <Ionicons name="call" size={20} color="#fff" />
                  <Text style={styles.btnText}>Звонок</Text>
                </TouchableOpacity>
              </View>
              {currentRole === "client" && item.owner_user_id ? (
                <TouchableOpacity
                  style={styles.bookButton}
                  onPress={() => router.push({
                    pathname: "/services/bookings" as never,
                    params: { role: currentRole, phone: currentPhone, masterId: String(item.id), masterName: item.name, job: item.job },
                  })}
                >
                  <Ionicons name="calendar" size={18} color="#fff" />
                  <Text style={styles.bookButtonText}>Записаться</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {canManage(item) && (
              <View style={styles.actionButtonsContainer}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => openEditModal(item)}
                >
                  <Ionicons name="pencil" size={20} color="#1976d2" />
                  <Text style={styles.actionBtnText}>Редактировать</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => deleteMaster(item.id, item.photo_url)}
                >
                  <Ionicons name="trash" size={20} color="#e74c3c" />
                  <Text style={[styles.actionBtnText, { color: "#e74c3c" }]}>
                    Удалить
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
        ListFooterComponent={
          currentRole !== "client" ? (
            <TouchableOpacity style={styles.addButton} onPress={openAddModal}>
              <Text style={styles.addButtonText}>+ Добавить себя</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )
        }
      />

      <Modal visible={modalVisible} transparent={true} animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingId ? "Редактировать" : "Добавить"}
            </Text>
            <TouchableOpacity style={styles.imagePicker} onPress={pickImage}>
              {image ? (
                <Image
                  source={{ uri: image }}
                  style={{ width: "100%", height: "100%", borderRadius: 50 }}
                />
              ) : (
                <View style={{ alignItems: "center" }}>
                  <Ionicons name="camera" size={30} color="#7f8c8d" />
                  <Text style={{ fontSize: 10, color: "red" }}>
                    * Обязательно
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder="Имя"
              value={name}
              onChangeText={setName}
            />
            <TextInput
              style={styles.input}
              placeholder="Профессия"
              value={job}
              onChangeText={setJob}
            />
            <TextInput
              style={styles.input}
              placeholder="Телефон"
              keyboardType="phone-pad"
              value={phoneInput}
              onChangeText={setPhoneInput}
            />
            <TextInput
              style={styles.input}
              placeholder="Описание"
              value={desc}
              onChangeText={setDesc}
              multiline
            />
            <TextInput
              style={styles.input}
              placeholder="Принимаю заказы с..."
              value={busyUntil}
              onChangeText={setBusyUntil}
            />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                marginTop: 15,
              }}
            >
              <Button
                title="Отмена"
                color="red"
                onPress={() => setModalVisible(false)}
                disabled={isLoading}
              />
              <Button
                title={isLoading ? "..." : "Сохранить"}
                onPress={saveMaster}
                disabled={isLoading}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 20,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  headerTitle: { fontSize: 20, fontWeight: "bold", marginLeft: 15 },
  list: { padding: 15 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    marginBottom: 20,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    overflow: "hidden",
  },
  cardImageContainer: {
    height: 180,
    backgroundColor: "#f9f9f9",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  cardImage: { width: "100%", height: "100%", resizeMode: "cover" },
  avatarPlaceholder: { justifyContent: "center", alignItems: "center" },
  statusBadge: {
    position: "absolute",
    top: 15,
    right: 15,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    elevation: 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#fff",
    marginRight: 6,
  },
  statusText: { color: "#fff", fontSize: 12, fontWeight: "bold" },
  cardContent: { padding: 20, paddingBottom: 10 },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 5,
  },
  nameText: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#000",
    flex: 1,
    marginRight: 10,
  },
  jobText: { fontSize: 14, fontWeight: "bold", color: "#2ecc71" },
  busyBadge: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  busyText: {
    fontSize: 13,
    color: "#e67e22",
    marginLeft: 5,
    fontWeight: "600",
  },
  descText: { fontSize: 14, color: "#7f8c8d", marginBottom: 15 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 12 },
  ratingText: { color: "#596875", fontSize: 13, fontWeight: "600" },
  bookButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#1976d2", borderRadius: 10, paddingVertical: 12, marginTop: 11 },
  bookButtonText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  buttonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  whatsappBtn: {
    flex: 1,
    backgroundColor: "#2ecc71",
    flexDirection: "row",
    paddingVertical: 12,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  callBtn: {
    flex: 1,
    backgroundColor: "#1976d2",
    flexDirection: "row",
    paddingVertical: 12,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "bold", marginLeft: 8 },
  actionButtonsContainer: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: "space-between",
    backgroundColor: "#fafafa",
  },
  actionBtn: { flexDirection: "row", alignItems: "center", padding: 5 },
  actionBtnText: {
    marginLeft: 5,
    fontSize: 14,
    fontWeight: "600",
    color: "#1976d2",
  },
  addButton: {
    backgroundColor: "#1976d2",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 10,
    marginBottom: 30,
  },
  addButtonText: { fontSize: 16, fontWeight: "bold", color: "#fff" },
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
});
