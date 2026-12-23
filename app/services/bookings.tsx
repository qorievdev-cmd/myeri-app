import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../../supabase";

type Booking = {
  id: number;
  master_listing_id: number;
  client_user_id: string;
  master_user_id: string;
  requested_date: string;
  requested_time: string;
  note: string | null;
  status: "pending" | "accepted" | "rejected" | "cancelled" | "completed";
  master?: { name?: string; job?: string } | null;
};

type UserNotification = {
  id: number;
  kind: "booking" | "message" | "support";
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
};

const statusLabels: Record<Booking["status"], string> = {
  pending: "Ожидает ответа",
  accepted: "Подтверждена",
  rejected: "Отклонена",
  cancelled: "Отменена",
  completed: "Завершена",
};

export default function BookingsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    role?: string;
    phone?: string;
    masterId?: string;
    masterName?: string;
    job?: string;
  }>();
  const [role, setRole] = useState(params.role || "client");
  const [userId, setUserId] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [reviewedIds, setReviewedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const [tab, setTab] = useState<"bookings" | "notifications">("bookings");

  const isAdmin = role === "admin";
  const isMaster = role === "master" || isAdmin;
  const masterId = Number(params.masterId);
  const canCreate = Number.isFinite(masterId) && masterId > 0 && !isMaster;

  const loadData = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const currentUserId = authData.user?.id ?? "";
    setUserId(currentUserId);
    if (!currentUserId) {
      setLoading(false);
      return;
    }
    const { data: profile } = await supabase.from("user_profiles").select("role").eq("id", currentUserId).maybeSingle();
    const actualRole = profile?.role || params.role || "client";
    setRole(actualRole);
    const owner = actualRole === "master" || actualRole === "admin";
    const bookingQuery = actualRole === "admin"
      ? supabase.from("service_bookings").select("*, master:masters(name, job)").order("requested_date", { ascending: true }).order("requested_time", { ascending: true })
      : supabase.from("service_bookings").select("*, master:masters(name, job)").eq(owner ? "master_user_id" : "client_user_id", currentUserId).order("requested_date", { ascending: true }).order("requested_time", { ascending: true });
    const [bookingResult, notificationResult, reviewResult] = await Promise.all([
      bookingQuery,
      supabase.from("user_notifications").select("id, kind, title, body, is_read, created_at").eq("user_id", currentUserId).order("created_at", { ascending: false }).limit(40),
      supabase.from("master_reviews").select("booking_id").eq("client_user_id", currentUserId),
    ]);
    if (bookingResult.error) Alert.alert("Записи не загрузились", bookingResult.error.message);
    else setBookings((bookingResult.data || []) as Booking[]);
    if (!notificationResult.error) setNotifications((notificationResult.data || []) as UserNotification[]);
    if (!reviewResult.error) setReviewedIds((reviewResult.data || []).map((item) => Number(item.booking_id)));
    setLoading(false);
  }, [params.role]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      const channel = supabase
        .channel(`booking-updates-${params.masterId || params.role || "user"}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "service_bookings" }, () => void loadData())
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications" }, (payload) => {
          const incoming = payload.new as UserNotification & { user_id?: string };
          if (incoming.user_id !== userId) return;
          setNotifications((current) => [incoming, ...current.filter((item) => item.id !== incoming.id)]);
        })
        .subscribe();
      return () => { void supabase.removeChannel(channel); };
    }, [loadData, params.masterId, params.role, userId]),
  );

  const requestBooking = async () => {
    if (!userId || !canCreate) {
      Alert.alert("Нужен вход", "Войдите в аккаунт пользователя, чтобы записаться.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      Alert.alert("Дата", "Введите дату в формате ГГГГ-ММ-ДД, например 2026-12-28.");
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time.trim())) {
      Alert.alert("Время", "Введите время в формате ЧЧ:ММ, например 10:30.");
      return;
    }
    setBusyId(-1);
    const { data, error } = await supabase
      .from("service_bookings")
      .insert({
        master_listing_id: masterId,
        client_user_id: userId,
        requested_date: date.trim(),
        requested_time: time.trim(),
        note: note.trim(),
      })
      .select("id")
      .single();
    setBusyId(null);
    if (error) {
      Alert.alert("Не удалось отправить заявку", error.message);
      return;
    }
    if (data?.id) {
      void supabase.functions.invoke("send-notification", { body: { event: "booking_created", bookingId: data.id } }).catch(() => undefined);
    }
    setDate("");
    setTime("");
    setNote("");
    await loadData();
    Alert.alert("Заявка отправлена", "Мастер получит уведомление и ответит в приложении.");
  };

  const changeStatus = async (booking: Booking, nextStatus: Booking["status"]) => {
    setBusyId(booking.id);
    const { error } = await supabase.from("service_bookings").update({ status: nextStatus }).eq("id", booking.id);
    setBusyId(null);
    if (error) {
      Alert.alert("Не удалось изменить запись", error.message);
      return;
    }
    void supabase.functions.invoke("send-notification", { body: { event: "booking_updated", bookingId: booking.id } }).catch(() => undefined);
    await loadData();
  };

  const submitReview = async () => {
    if (!reviewBooking || !userId) return;
    setBusyId(reviewBooking.id);
    const { error } = await supabase.from("master_reviews").insert({
      booking_id: reviewBooking.id,
      master_listing_id: reviewBooking.master_listing_id,
      client_user_id: userId,
      rating,
      comment: reviewText.trim(),
    });
    setBusyId(null);
    if (error) {
      Alert.alert("Не удалось сохранить отзыв", error.message);
      return;
    }
    setReviewedIds((current) => [...current, reviewBooking.id]);
    setReviewBooking(null);
    setReviewText("");
    Alert.alert("Спасибо", "Отзыв опубликован.");
  };

  const markRead = async (item: UserNotification) => {
    if (item.is_read || !userId) return;
    setNotifications((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
    await supabase.from("user_notifications").update({ is_read: true }).eq("id", item.id).eq("user_id", userId);
  };

  const renderBooking = ({ item }: { item: Booking }) => (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>{isMaster ? "Запись" : item.master?.name || params.masterName || "Мастер"}</Text>
        <Text style={[styles.status, item.status === "accepted" ? styles.statusAccepted : item.status === "rejected" || item.status === "cancelled" ? styles.statusClosed : null]}>{statusLabels[item.status]}</Text>
      </View>
      {!isMaster && item.master?.job ? <Text style={styles.muted}>{item.master.job}</Text> : null}
      <Text style={styles.dateText}>{item.requested_date} · {item.requested_time.slice(0, 5)}</Text>
      {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
      {isMaster && item.status === "pending" ? (
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionButton, styles.acceptButton]} disabled={busyId === item.id} onPress={() => void changeStatus(item, "accepted")}><Text style={styles.actionText}>Подтвердить</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, styles.rejectButton]} disabled={busyId === item.id} onPress={() => void changeStatus(item, "rejected")}><Text style={styles.actionText}>Отклонить</Text></TouchableOpacity>
        </View>
      ) : null}
      {isMaster && item.status === "accepted" ? <TouchableOpacity style={[styles.actionButton, styles.acceptButton]} disabled={busyId === item.id} onPress={() => void changeStatus(item, "completed")}><Text style={styles.actionText}>Отметить выполненной</Text></TouchableOpacity> : null}
      {!isMaster && ["pending", "accepted"].includes(item.status) ? <TouchableOpacity style={[styles.actionButton, styles.rejectButton]} disabled={busyId === item.id} onPress={() => void changeStatus(item, "cancelled")}><Text style={styles.actionText}>Отменить запись</Text></TouchableOpacity> : null}
      {!isMaster && item.status === "completed" && !reviewedIds.includes(item.id) ? <TouchableOpacity style={[styles.actionButton, styles.reviewButton]} onPress={() => { setReviewBooking(item); setRating(5); }}><Text style={styles.actionText}>Оставить отзыв</Text></TouchableOpacity> : null}
      {!isMaster && item.status === "completed" && reviewedIds.includes(item.id) ? <Text style={styles.reviewed}>Отзыв уже оставлен</Text> : null}
    </View>
  );

  const renderNotification = ({ item }: { item: UserNotification }) => (
    <TouchableOpacity style={[styles.card, !item.is_read && styles.unreadCard]} onPress={() => void markRead(item)}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>{item.title}</Text>
        {!item.is_read ? <View style={styles.unreadDot} /> : null}
      </View>
      <Text style={styles.note}>{item.body}</Text>
      <Text style={styles.muted}>{new Date(item.created_at).toLocaleString()}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}><Ionicons name="arrow-back" size={24} color="#2c3e50" /></TouchableOpacity>
        <Text style={styles.headerTitle}>{isAdmin ? "Управление записями" : isMaster ? "Расписание и заявки" : "Мои записи"}</Text>
      </View>
      {canCreate ? (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
            <Text style={styles.formTitle}>Запись к {params.masterName || "мастеру"}</Text>
            {params.job ? <Text style={styles.muted}>{params.job}</Text> : null}
            <TextInput style={styles.input} placeholder="Дата: ГГГГ-ММ-ДД" value={date} onChangeText={setDate} autoCapitalize="none" />
            <TextInput style={styles.input} placeholder="Время: ЧЧ:ММ" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" />
            <TextInput style={[styles.input, styles.multiline]} placeholder="Что нужно сделать? (необязательно)" value={note} onChangeText={setNote} multiline />
            <TouchableOpacity style={styles.primaryButton} disabled={busyId === -1} onPress={() => void requestBooking()}><Text style={styles.primaryText}>{busyId === -1 ? "Отправляем…" : "Отправить заявку мастеру"}</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}
      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, tab === "bookings" && styles.activeTab]} onPress={() => setTab("bookings")}><Text style={[styles.tabText, tab === "bookings" && styles.activeTabText]}>{isAdmin ? "Все записи" : isMaster ? "Расписание" : "Записи"}</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === "notifications" && styles.activeTab]} onPress={() => setTab("notifications")}><Text style={[styles.tabText, tab === "notifications" && styles.activeTabText]}>Уведомления{notifications.some((item) => !item.is_read) ? " •" : ""}</Text></TouchableOpacity>
      </View>
      {tab === "bookings" ? (
        <FlatList data={bookings} keyExtractor={(item) => String(item.id)} renderItem={renderBooking} contentContainerStyle={styles.list} ListEmptyComponent={<Text style={styles.empty}>{loading ? "Загружаем…" : "Записей пока нет."}</Text>} />
      ) : (
        <FlatList data={notifications} keyExtractor={(item) => String(item.id)} renderItem={renderNotification} contentContainerStyle={styles.list} ListEmptyComponent={<Text style={styles.empty}>{loading ? "Загружаем…" : "Уведомлений пока нет."}</Text>} />
      )}
      <ModalReview visible={!!reviewBooking} rating={rating} reviewText={reviewText} setRating={setRating} setReviewText={setReviewText} onCancel={() => setReviewBooking(null)} onSubmit={() => void submitReview()} />
    </SafeAreaView>
  );
}

function ModalReview({ visible, rating, reviewText, setRating, setReviewText, onCancel, onSubmit }: {
  visible: boolean;
  rating: number;
  reviewText: string;
  setRating: (value: number) => void;
  setReviewText: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.formTitle}>Оцените работу мастера</Text>
          <View style={styles.stars}>{[1, 2, 3, 4, 5].map((star) => <TouchableOpacity key={star} onPress={() => setRating(star)}><Ionicons name={star <= rating ? "star" : "star-outline"} size={34} color="#f1c40f" /></TouchableOpacity>)}</View>
          <TextInput style={[styles.input, styles.multiline]} placeholder="Комментарий (необязательно)" value={reviewText} onChangeText={setReviewText} multiline />
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.actionButton, styles.cancelButton]} onPress={onCancel}><Text style={styles.cancelText}>Назад</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.actionButton, styles.reviewButton]} onPress={onSubmit}><Text style={styles.actionText}>Опубликовать</Text></TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: { flexDirection: "row", alignItems: "center", padding: 18, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e9ef" },
  headerTitle: { fontSize: 20, fontWeight: "bold", color: "#2c3e50", marginLeft: 14 },
  form: { padding: 16, paddingBottom: 8, backgroundColor: "#eef5fb" },
  formTitle: { color: "#2c3e50", fontSize: 19, fontWeight: "bold", marginBottom: 8 },
  input: { backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, marginTop: 10, fontSize: 15 },
  multiline: { minHeight: 75, textAlignVertical: "top" },
  primaryButton: { backgroundColor: "#1976d2", padding: 15, alignItems: "center", borderRadius: 11, marginTop: 12 },
  primaryText: { color: "#fff", fontSize: 15, fontWeight: "bold" },
  tabs: { flexDirection: "row", padding: 12, gap: 10, backgroundColor: "#fff" },
  tab: { flex: 1, alignItems: "center", padding: 11, borderRadius: 10, backgroundColor: "#eef1f5" },
  activeTab: { backgroundColor: "#1976d2" },
  tabText: { fontWeight: "600", color: "#536273" },
  activeTabText: { color: "#fff" },
  list: { padding: 14, paddingBottom: 30 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 15, marginBottom: 12, elevation: 2 },
  unreadCard: { borderLeftWidth: 4, borderLeftColor: "#1976d2" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "bold", color: "#2c3e50", flex: 1 },
  status: { color: "#a66b00", fontSize: 12, fontWeight: "700" },
  statusAccepted: { color: "#15925b" },
  statusClosed: { color: "#7d8792" },
  dateText: { color: "#1976d2", fontSize: 15, fontWeight: "600", marginTop: 10 },
  muted: { color: "#7c8792", marginTop: 4 },
  note: { color: "#536273", marginTop: 8 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionButton: { paddingVertical: 11, paddingHorizontal: 13, borderRadius: 9, alignItems: "center", marginTop: 10 },
  acceptButton: { backgroundColor: "#169b62", flex: 1 },
  rejectButton: { backgroundColor: "#e45151", flex: 1 },
  reviewButton: { backgroundColor: "#1976d2", flex: 1 },
  actionText: { color: "#fff", fontWeight: "bold" },
  reviewed: { color: "#169b62", fontWeight: "600", marginTop: 12 },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#1976d2" },
  empty: { color: "#7c8792", textAlign: "center", marginTop: 40, fontSize: 15 },
  modalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", padding: 20 },
  modalCard: { backgroundColor: "#fff", borderRadius: 18, padding: 20 },
  stars: { flexDirection: "row", justifyContent: "center", gap: 8, marginVertical: 16 },
  cancelButton: { flex: 1, backgroundColor: "#eef1f5" },
  cancelText: { color: "#445464", fontWeight: "700" },
});
