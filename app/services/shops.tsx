import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Button,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from "react-native";
import { supabase } from "../../supabase";
import { isSamePhone } from "../phone";
import { ownPhotoPath, storagePathFromPublicUrl } from "../storage";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function ShopsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const [currentPhone, setCurrentPhone] = useState((params.phone as string) || "");
  const [currentRole, setCurrentRole] = useState(params.role as string);
  const [currentUserId, setCurrentUserId] = useState("");

  const [shops, setShops] = useState<any[]>([]);
  const [modalVisible, setModalVisible] = useState(false);

  const [chatVisible, setChatVisible] = useState(false);
  const [selectedShop, setSelectedShop] = useState<any>(null);
  const [selectedRecipientId, setSelectedRecipientId] = useState("");
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [isTyping, setIsTyping] = useState(false);

  const [recording, setRecording] = useState(false);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [workingHours, setWorkingHours] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busyUntil, setBusyUntil] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);

  const appState = useRef(AppState.currentState);

  useEffect(() => {
    async function registerForPushNotifications() {
      try {
        const { status: existingStatus } =
          await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== "granted") {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== "granted") return;

        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "default",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#FF231F7C",
          });
        }

        const token = (
          await Notifications.getExpoPushTokenAsync({
            projectId: Constants.expoConfig?.extra?.eas?.projectId,
          })
        ).data;

        const { data: authData } = await supabase.auth.getUser();
        if (authData.user) {
          await supabase
            .from("user_profiles")
            .update({ push_token: token })
            .eq("id", authData.user.id);
        }
      } catch (error) {
        console.log("Ошибка пуша:", error);
      }
    }

    if (currentUserId) registerForPushNotifications();
  }, [currentUserId]);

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
            .eq("category", "shops");
        }
        if (isActive) fetchShops();
      };
      updateStatusAndFetch();
      return () => {
        isActive = false;
        if (currentRole === "master" && currentUserId) {
          supabase
            .from("masters")
            .update({ is_online: false })
            .eq("owner_user_id", currentUserId)
            .eq("category", "shops");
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
            .eq("category", "shops");
        }
        if (
          appState.current?.match(/inactive|background/) &&
          nextAppState === "active"
        ) {
          supabase
            .from("masters")
            .update({ is_online: true })
            .eq("owner_user_id", currentUserId)
            .eq("category", "shops");
          fetchShops();
        }
      }
      appState.current = nextAppState;
    });
    return () => subscription.remove();
  }, [currentPhone, currentRole, currentUserId]);

  useEffect(() => {
    if (!chatVisible || !selectedShop) return;

    const channel = supabase
      .channel("chat-room")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `master_id=eq.${selectedShop.id}`,
        },
        (payload) => {
          const newMsg = payload.new as any;
          setMessages((prev) => [...prev, newMsg]);

          if (newMsg.sender_user_id !== currentUserId) {
            if (currentRole === "master") setSelectedRecipientId(newMsg.sender_user_id);
            Vibration.vibrate(500);
            Alert.alert(
              "Новое сообщение",
              newMsg.message_type === "text" ? newMsg.message : "Медиафайл",
            );
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chatVisible, selectedShop, currentPhone, currentUserId]);

  const fetchShops = async () => {
    const { data } = await supabase
      .from("masters")
      .select("*")
      .eq("category", "shops")
      .order("created_at", { ascending: false });
    setShops(data || []);
  };

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.5,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const openAddModal = () => {
    setEditingId(null);
    setExistingPhotoUrl(null);
    setName("");
    setDesc("");
    setPhoneInput("");
    setWorkingHours("");
    setImage(null);
    setBusyUntil("");
    setModalVisible(true);
  };

  const openEditModal = (shop: any) => {
    setEditingId(shop.id);
    setExistingPhotoUrl(shop.photo_url);
    setName(shop.name);
    setDesc(shop.description || "");
    setPhoneInput(shop.phone);
    setWorkingHours(shop.working_hours || "");
    setImage(shop.photo_url);
    setBusyUntil(shop.busy_until || "");
    setModalVisible(true);
  };

  const deleteShop = (id: number, photoUrl: string) => {
    Alert.alert("Удаление", "Вы уверены?", [
      { text: "Отмена", style: "cancel" },
      {
        text: "Удалить",
        style: "destructive",
        onPress: async () => {
          const { error: dbError } = await supabase
            .from("masters")
            .delete()
            .eq("id", id);
          if (!dbError) {
            if (photoUrl) {
              const fileName = storagePathFromPublicUrl(photoUrl);
              if (fileName)
                await supabase.storage.from("photos").remove([fileName]);
            }
            fetchShops();
          }
        },
      },
    ]);
  };

  const saveShop = async () => {
    if (!image) {
      Alert.alert("Ошибка", "Выберите фото");
      return;
    }
    if (!name || !phoneInput) {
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
        await supabase.storage
          .from("photos")
          .upload(fileName, bytes, { contentType: "image/jpeg" });
        finalPhotoUrl = supabase.storage.from("photos").getPublicUrl(fileName)
          .data.publicUrl;
        if (editingId && existingPhotoUrl) {
          const oldFileName = storagePathFromPublicUrl(existingPhotoUrl);
          if (oldFileName)
            await supabase.storage.from("photos").remove([oldFileName]);
        }
      }
      const shopData: any = {
        name,
        job: "Магазин",
        phone: phoneInput,
        whatsapp: phoneInput,
        description: desc,
        category: "shops",
        moderation_status: "pending",
        photo_url: finalPhotoUrl,
        busy_until: busyUntil,
        working_hours: workingHours,
      };
      if (!editingId) {
        shopData.author_phone = currentPhone || phoneInput;
        shopData.owner_user_id = currentUserId;
      }
      if (editingId)
        await supabase.from("masters").update(shopData).eq("id", editingId);
      else await supabase.from("masters").insert([shopData]);
      setModalVisible(false);
      fetchShops();
      Alert.alert("Отправлено на проверку", "После одобрения администратором объявление станет видно всем.");
    } catch (e: any) {
      Alert.alert("ОШИБКА", e.message);
    } finally {
      setIsLoading(false);
    }
  };

  const openChat = async (shop: any) => {
    setSelectedShop(shop);
    setChatVisible(true);
    setSelectedRecipientId(currentRole === "master" ? "" : String(shop.owner_user_id || ""));
    const loaded = await fetchMessages(shop.id);
    if (currentRole === "master") {
      const latestClientMessage = [...loaded].reverse().find((item) => item.sender_user_id && item.sender_user_id !== currentUserId);
      setSelectedRecipientId(latestClientMessage?.sender_user_id || "");
    }
  };

  const fetchMessages = async (shopId: number) => {
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("master_id", shopId)
      .order("created_at", { ascending: true });
    setMessages(data || []);
    return data || [];
  };

  const sendMessage = async (
    type: "text" | "image" | "audio" = "text",
    uri: string | null = null,
  ) => {
    if (type === "text" && !newMessage.trim()) return;
    if (!selectedShop || !currentUserId) return;
    setIsTyping(true);
    let mediaUrl = null;
    try {
      if (uri && type !== "text") {
        const fileName = await ownPhotoPath(`chat_${Date.now()}_${type}.${type === "image" ? "jpg" : "m4a"}`);
        const file = new File(uri);
        const bytes = await file.bytes();
        const contentType = type === "image" ? "image/jpeg" : "audio/m4a";
        await supabase.storage
          .from("photos")
          .upload(fileName, bytes, { contentType });
        mediaUrl = supabase.storage.from("photos").getPublicUrl(fileName)
          .data.publicUrl;
      }
      const msgData: any = {
        master_id: selectedShop.id,
        sender_user_id: currentUserId,
        sender_phone: currentPhone || "",
        sender_role: currentRole,
        message_type: type,
        message: type === "text" ? newMessage.trim() : null,
        media_url: mediaUrl,
        recipient_user_id: currentRole === "master" ? selectedRecipientId || null : selectedShop.owner_user_id || null,
      };
      if (currentRole === "master" && !selectedRecipientId) {
        Alert.alert("Выберите диалог", "Чтобы ответить пользователю, сначала откройте чат с его сообщением.");
        return;
      }
      if (type === "text") setNewMessage("");
      const { data: sentMessage, error } = await supabase.from("messages").insert([msgData]).select("id").single();
      if (error) throw error;
      if (sentMessage?.id) {
        void supabase.functions.invoke("send-notification", { body: { event: "message_created", messageId: sentMessage.id } }).catch(() => undefined);
      }
    } catch (e: any) {
      Alert.alert("Ошибка отправки", e.message);
    } finally {
      setIsTyping(false);
    }
  };

  const pickChatImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.5,
    });
    if (!result.canceled) sendMessage("image", result.assets[0].uri);
  };

  const startRecording = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Нет доступа", "Разрешите доступ к микрофону для записи.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecording(true);
    } catch (err) {
      console.error("Не удалось начать запись:", err);
      Alert.alert("Ошибка", "Не удалось начать запись аудио.");
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = audioRecorder.uri;
      setRecording(false);
      if (uri) await sendMessage("audio", uri);
    } catch (err) {
      console.error("Не удалось остановить запись:", err);
      setRecording(false);
      Alert.alert("Ошибка", "Не удалось сохранить запись аудио.");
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
        <Text style={styles.headerTitle}>Магозаҳо (Магазины)</Text>
      </View>

      <FlatList
        data={shops}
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
                  <Ionicons name="storefront" size={50} color="#bdc3c7" />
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
              {item.working_hours ? (
                <View style={styles.busyBadge}>
                  <Ionicons name="time-outline" size={16} color="#e67e22" />
                  <Text style={styles.busyText}>
                    Часы работы: {item.working_hours}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.descText}>
                {item.description || "Нет описания"}
              </Text>
              <View style={styles.buttonsRow}>
                <TouchableOpacity
                  style={styles.whatsappBtn}
                  onPress={() =>
                    Linking.openURL(
                      `whatsapp://send?phone=${item.whatsapp || item.phone}`,
                    )
                  }
                >
                  <Ionicons name="logo-whatsapp" size={20} color="#fff" />
                  <Text style={styles.btnText}>WhatsApp</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => Linking.openURL(`tel:${item.phone}`)}
                >
                  <Ionicons name="call" size={20} color="#fff" />
                  <Text style={styles.btnText}>Звонок</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.chatBtn}
                  onPress={() => openChat(item)}
                >
                  <Ionicons name="chatbubbles" size={20} color="#fff" />
                  <Text style={styles.btnText}>Чат</Text>
                </TouchableOpacity>
              </View>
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
                  onPress={() => deleteShop(item.id, item.photo_url)}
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
              placeholder="Название магазина"
              value={name}
              onChangeText={setName}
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
              placeholder="Часы работы (например 9:00-20:00)"
              value={workingHours}
              onChangeText={setWorkingHours}
            />
            <TextInput
              style={styles.input}
              placeholder="Свободен с..."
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
                onPress={saveShop}
                disabled={isLoading}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={chatVisible} transparent={true} animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalBg}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.chatContent}>
            <View style={styles.chatHeader}>
              <Text style={styles.chatTitle}>
                Чат с {selectedShop?.name || ""}
              </Text>
              <TouchableOpacity onPress={() => setChatVisible(false)}>
                <Ionicons name="close" size={24} color="#2c3e50" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={messages}
              keyExtractor={(i) => i.id.toString()}
              contentContainerStyle={{ padding: 10 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  activeOpacity={currentRole === "master" && item.sender_user_id !== currentUserId ? 0.75 : 1}
                  onPress={() => {
                    if (currentRole === "master" && item.sender_user_id !== currentUserId) setSelectedRecipientId(item.sender_user_id);
                  }}
                  style={[
                    styles.messageBubble,
                    item.sender_user_id === currentUserId
                      ? styles.myMessage
                      : styles.theirMessage,
                    currentRole === "master" && selectedRecipientId === item.sender_user_id && styles.selectedRecipientBubble,
                  ]}
                >
                  {item.message_type === "text" ? (
                    <Text style={styles.messageText}>{item.message}</Text>
                  ) : item.message_type === "image" ? (
                    <Image
                      source={{ uri: item.media_url }}
                      style={{ width: 150, height: 150, borderRadius: 8 }}
                    />
                  ) : (
                    <Text style={styles.messageText}>🎤 Аудио</Text>
                  )}
                </TouchableOpacity>
              )}
            />
            <View style={styles.chatInputRow}>
              <TouchableOpacity onPress={pickChatImage}>
                <Ionicons name="image" size={24} color="#1976d2" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={recording ? stopRecording : startRecording}
              >
                <Ionicons
                  name={recording ? "stop-circle" : "mic"}
                  size={24}
                  color={recording ? "#e74c3c" : "#1976d2"}
                />
              </TouchableOpacity>
              <TextInput
                style={styles.chatInput}
                placeholder="Сообщение..."
                value={newMessage}
                onChangeText={setNewMessage}
              />
              <TouchableOpacity
                onPress={() => sendMessage("text")}
                disabled={isTyping}
              >
                <Ionicons name="send" size={24} color="#1976d2" />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
  buttonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 5,
  },
  whatsappBtn: {
    flex: 1,
    backgroundColor: "#2ecc71",
    flexDirection: "row",
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  callBtn: {
    flex: 1,
    backgroundColor: "#1976d2",
    flexDirection: "row",
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  chatBtn: {
    flex: 1,
    backgroundColor: "#8e44ad",
    flexDirection: "row",
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  btnText: { color: "#fff", fontSize: 13, fontWeight: "bold", marginLeft: 5 },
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
  chatContent: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 15,
    height: "80%",
  },
  chatHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  chatTitle: { fontSize: 18, fontWeight: "bold" },
  messageBubble: {
    padding: 10,
    borderRadius: 12,
    marginBottom: 8,
    maxWidth: "80%",
  },
  myMessage: { backgroundColor: "#d1e7ff", alignSelf: "flex-end" },
  theirMessage: { backgroundColor: "#f1f2f6", alignSelf: "flex-start" },
  selectedRecipientBubble: { borderWidth: 2, borderColor: "#1976d2" },
  messageText: { fontSize: 15 },
  chatInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#eee",
    paddingTop: 10,
    gap: 10,
  },
  chatInput: {
    flex: 1,
    backgroundColor: "#f5f6fa",
    padding: 10,
    borderRadius: 10,
  },
});
