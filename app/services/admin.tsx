import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../../supabase";

type ListingStatus = "pending" | "approved" | "rejected";
type AdminTab = "overview" | "listings" | "users" | "reviews";

type Listing = {
  id: number | string;
  name: string;
  job?: string | null;
  phone?: string | null;
  category?: string | null;
  description?: string | null;
  photo_url?: string | null;
  created_at?: string | null;
  moderation_status: ListingStatus;
};

type Profile = {
  id: string;
  email?: string | null;
  phone?: string | null;
  full_name?: string | null;
  role: "client" | "master" | "admin";
};

type Review = {
  id: number;
  master_listing_id: number;
  rating: number;
  comment: string;
  created_at: string;
  master?: { name?: string } | null;
};

const statuses: { id: ListingStatus; label: string }[] = [
  { id: "pending", label: "На проверке" },
  { id: "approved", label: "Опубликованы" },
  { id: "rejected", label: "Отклонены" },
];

export default function AdminScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [status, setStatus] = useState<ListingStatus>("pending");
  const [listings, setListings] = useState<Listing[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [bookingCount, setBookingCount] = useState(0);
  const [pendingBookingCount, setPendingBookingCount] = useState(0);
  const [supportCount, setSupportCount] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loadError, setLoadError] = useState("");

  const loadData = useCallback(async () => {
    setLoadError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      setAccessDenied(true);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("role")
      .eq("id", authData.user.id)
      .single();
    if (profileError || profile?.role !== "admin") {
      setAccessDenied(true);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setAccessDenied(false);
    const [listingResult, userResult, reviewResult, bookingResult, pendingResult, supportResult] = await Promise.all([
      supabase
        .from("masters")
        .select("id, name, job, phone, category, description, photo_url, created_at, moderation_status")
        .order("created_at", { ascending: false }),
      supabase
        .from("user_profiles")
        .select("id, email, phone, full_name, role")
        .order("created_at", { ascending: false }),
      supabase
        .from("master_reviews")
        .select("id, master_listing_id, rating, comment, created_at, master:masters(name)")
        .order("created_at", { ascending: false }),
      supabase.from("service_bookings").select("id", { count: "exact", head: true }),
      supabase.from("service_bookings").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("support_messages").select("id", { count: "exact", head: true }),
    ]);
    if (listingResult.error) setLoadError(listingResult.error.message);
    else setListings((listingResult.data ?? []) as Listing[]);
    if (userResult.error) setLoadError((message) => message || userResult.error.message);
    else setUsers((userResult.data ?? []) as Profile[]);
    if (!reviewResult.error) setReviews((reviewResult.data ?? []) as Review[]);
    setBookingCount(bookingResult.count ?? 0);
    setPendingBookingCount(pendingResult.count ?? 0);
    setSupportCount(supportResult.count ?? 0);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const statusCounts = useMemo(
    () => ({
      pending: listings.filter((item) => item.moderation_status === "pending").length,
      approved: listings.filter((item) => item.moderation_status === "approved").length,
      rejected: listings.filter((item) => item.moderation_status === "rejected").length,
    }),
    [listings],
  );

  const normalizedSearch = search.trim().toLowerCase();
  const visibleListings = listings.filter((item) => {
    if (item.moderation_status !== status) return false;
    return !normalizedSearch || [item.name, item.job, item.phone, item.category, item.description]
      .some((value) => value?.toLowerCase().includes(normalizedSearch));
  });
  const visibleUsers = users.filter((item) =>
    !normalizedSearch || [item.full_name, item.email, item.phone, item.role]
      .some((value) => value?.toLowerCase().includes(normalizedSearch)),
  );

  const moderate = async (item: Listing, nextStatus: ListingStatus) => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      Alert.alert("Вход нужен", "Войдите в аккаунт администратора.");
      return;
    }
    setProcessingId(String(item.id));
    const { error } = await supabase
      .from("masters")
      .update({
        moderation_status: nextStatus,
        moderation_note: nextStatus === "rejected" ? "Отклонено администратором" : null,
        moderated_at: new Date().toISOString(),
        moderated_by: authData.user.id,
      })
      .eq("id", item.id);
    setProcessingId(null);
    if (error) {
      Alert.alert("Не удалось сохранить", error.message);
      return;
    }
    setListings((items) => items.map((row) =>
      row.id === item.id ? { ...row, moderation_status: nextStatus } : row,
    ));
  };

  const changeRole = async (item: Profile) => {
    const nextRole = item.role === "master" ? "client" : "master";
    const { error } = await supabase
      .from("user_profiles")
      .update({ role: nextRole })
      .eq("id", item.id);
    if (error) {
      Alert.alert("Не удалось изменить роль", error.message);
      return;
    }
    setUsers((rows) => rows.map((row) => row.id === item.id ? { ...row, role: nextRole } : row));
    Alert.alert("Готово", `Роль пользователя изменена: ${nextRole === "master" ? "мастер" : "клиент"}.`);
  };

  const deleteReview = async (item: Review) => {
    const { error } = await supabase.from("master_reviews").delete().eq("id", item.id);
    if (error) {
      Alert.alert("Не удалось удалить отзыв", error.message);
      return;
    }
    setReviews((current) => current.filter((row) => row.id !== item.id));
  };

  const averageRating = reviews.length
    ? (reviews.reduce((total, item) => total + item.rating, 0) / reviews.length).toFixed(1)
    : "—";

  if (accessDenied) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Админ-панель</Text>
        </View>
        <View style={styles.center}>
          <Ionicons name="lock-closed" size={40} color="#95a5a6" />
          <Text style={styles.message}>Нет доступа. Нужна роль администратора.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Админ-панель</Text>
        <TouchableOpacity onPress={() => void loadData()} style={styles.refreshButton}>
          <Ionicons name="refresh" size={22} color="#fff" />
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {([
          ["overview", "Обзор"],
          ["listings", "Объявления"],
          ["users", "Пользователи"],
          ["reviews", "Отзывы"],
        ] as [AdminTab, string][]).map(([id, label]) => (
          <TouchableOpacity key={id} style={[styles.tab, tab === id && styles.activeTab]} onPress={() => setTab(id)}>
            <Text style={[styles.tabText, tab === id && styles.activeTabText]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {(tab === "listings" || tab === "users") && (
        <View style={styles.searchBox}>
          <Ionicons name="search" size={19} color="#bdc3c7" />
          <TextInput
            style={styles.searchInput}
            placeholder={tab === "listings" ? "Поиск по объявлению или телефону" : "Поиск по имени, email или телефону"}
            placeholderTextColor="#bdc3c7"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      )}

      {tab === "listings" ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            {statuses.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.filterButton, status === item.id && styles.filterButtonActive]}
                onPress={() => setStatus(item.id)}
              >
                <Text style={[styles.filterText, status === item.id && styles.filterTextActive]}>
                  {item.label} · {statusCounts[item.id]}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
          <FlatList
            data={visibleListings}
            keyExtractor={(item) => String(item.id)}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadData();
                }}
                tintColor="#fff"
              />
            }
            renderItem={({ item }) => (
              <View style={styles.card}>
                {item.photo_url ? (
                  <Image source={{ uri: item.photo_url }} style={styles.photo} />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <Ionicons name="image-outline" size={30} color="#95a5a6" />
                  </View>
                )}
                <View style={styles.info}>
                  <Text style={styles.name}>{item.name || "Без названия"}</Text>
                  <Text style={styles.meta}>{item.job || item.category || "Услуга"}</Text>
                  {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
                  {item.phone ? (
                    <TouchableOpacity onPress={() => void Linking.openURL(`tel:${item.phone}`)}>
                      <Text style={styles.phone}>Телефон: {item.phone}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <View style={styles.actions}>
                  {item.moderation_status !== "approved" && (
                    <TouchableOpacity
                      accessibilityLabel="Одобрить объявление"
                      style={[styles.actionButton, styles.approve]}
                      disabled={processingId === String(item.id)}
                      onPress={() => void moderate(item, "approved")}
                    >
                      <Ionicons name="checkmark" size={20} color="#fff" />
                    </TouchableOpacity>
                  )}
                  {item.moderation_status !== "rejected" && (
                    <TouchableOpacity
                      accessibilityLabel="Отклонить объявление"
                      style={[styles.actionButton, styles.reject]}
                      disabled={processingId === String(item.id)}
                      onPress={() => void moderate(item, "rejected")}
                    >
                      <Ionicons name="close" size={20} color="#fff" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.message}>
                {loading ? "Загружаю…" : "Объявлений в этой категории нет."}
              </Text>
            }
            contentContainerStyle={visibleListings.length === 0 ? styles.emptyList : styles.list}
          />
        </>
      ) : tab === "users" ? (
        <FlatList
          data={visibleUsers}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData();
              }}
              tintColor="#fff"
            />
          }
          renderItem={({ item }) => (
            <View style={styles.userCard}>
              <View style={styles.userInfo}>
                <Text style={styles.name}>{item.full_name || "Без имени"}</Text>
                <Text style={styles.userDetail}>{item.email || "Почта не указана"}</Text>
                {item.phone ? <Text style={styles.userDetail}>{item.phone}</Text> : null}
                <Text style={styles.roleLabel}>Роль: {item.role}</Text>
              </View>
              {item.role !== "admin" && (
                <TouchableOpacity style={styles.roleButton} onPress={() => void changeRole(item)}>
                  <Ionicons name="swap-horizontal" size={18} color="#fff" />
                  <Text style={styles.roleButtonText}>{item.role === "master" ? "Клиент" : "Мастер"}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.message}>{loading ? "Загружаю…" : "Пользователей не найдено."}</Text>}
          contentContainerStyle={visibleUsers.length === 0 ? styles.emptyList : styles.list}
        />
      ) : tab === "reviews" ? (
        <FlatList
          data={reviews}
          keyExtractor={(item) => String(item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadData(); }} tintColor="#fff" />}
          renderItem={({ item }) => (
            <View style={styles.reviewCard}>
              <View style={styles.reviewHeading}>
                <Text style={styles.name}>{item.master?.name || `Мастер №${item.master_listing_id}`}</Text>
                <TouchableOpacity style={styles.removeReview} onPress={() => void deleteReview(item)}><Ionicons name="trash-outline" size={19} color="#fff" /></TouchableOpacity>
              </View>
              <Text style={styles.reviewRating}>{"★".repeat(item.rating)}{"☆".repeat(5 - item.rating)} · {item.rating}/5</Text>
              <Text style={styles.userDetail}>{item.comment || "Без комментария"}</Text>
              <Text style={styles.userDetail}>{new Date(item.created_at).toLocaleDateString()}</Text>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.message}>{loading ? "Загружаю…" : "Отзывов пока нет."}</Text>}
          contentContainerStyle={reviews.length === 0 ? styles.emptyList : styles.list}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.overview}>
          <Text style={styles.overviewTitle}>Состояние приложения</Text>
          <View style={styles.metricsGrid}>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{users.length}</Text><Text style={styles.metricLabel}>Аккаунтов</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{statusCounts.pending}</Text><Text style={styles.metricLabel}>Объявлений на проверке</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{bookingCount}</Text><Text style={styles.metricLabel}>Всего записей</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{pendingBookingCount}</Text><Text style={styles.metricLabel}>Записей ждут ответа</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{averageRating}</Text><Text style={styles.metricLabel}>Средняя оценка · {reviews.length} отзывов</Text></View>
            <View style={styles.metricCard}><Text style={styles.metricValue}>{supportCount}</Text><Text style={styles.metricLabel}>Сообщений поддержке</Text></View>
          </View>
          <Text style={styles.overviewTitle}>Управление</Text>
          <TouchableOpacity style={styles.adminLink} onPress={() => setTab("listings")}><Ionicons name="checkmark-done" size={22} color="#fff" /><Text style={styles.adminLinkText}>Проверить объявления</Text><Text style={styles.adminLinkCount}>{statusCounts.pending}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.adminLink} onPress={() => setTab("users")}><Ionicons name="people" size={22} color="#fff" /><Text style={styles.adminLinkText}>Управлять аккаунтами</Text><Ionicons name="chevron-forward" size={19} color="#d5dfe5" /></TouchableOpacity>
          <TouchableOpacity style={styles.adminLink} onPress={() => router.push({ pathname: "/services/bookings" as never, params: { role: "admin" } })}><Ionicons name="calendar" size={22} color="#fff" /><Text style={styles.adminLinkText}>Посмотреть расписание и записи</Text><Text style={styles.adminLinkCount}>{pendingBookingCount}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.adminLink} onPress={() => setTab("reviews")}><Ionicons name="star" size={22} color="#fff" /><Text style={styles.adminLinkText}>Проверить отзывы</Text><Text style={styles.adminLinkCount}>{reviews.length}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.adminLink} onPress={() => router.push({ pathname: "/services/support" as never, params: { role: "admin" } })}><Ionicons name="chatbubbles" size={22} color="#fff" /><Text style={styles.adminLinkText}>Техподдержка</Text><Ionicons name="chevron-forward" size={19} color="#d5dfe5" /></TouchableOpacity>
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#2c3e50" },
  header: { flexDirection: "row", alignItems: "center", padding: 18, backgroundColor: "#1a252f" },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: "bold", marginLeft: 15, color: "#fff" },
  refreshButton: { padding: 4 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, paddingTop: 14, gap: 8 },
  tab: { minWidth: 105, alignItems: "center", backgroundColor: "#34495e", borderRadius: 9, paddingHorizontal: 13, paddingVertical: 11 },
  activeTab: { backgroundColor: "#1976d2" },
  tabText: { color: "#d5dfe5", fontWeight: "600" },
  activeTabText: { color: "#fff" },
  searchBox: { flexDirection: "row", alignItems: "center", margin: 16, marginBottom: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: "#34495e" },
  searchInput: { flex: 1, color: "#fff", padding: 11, fontSize: 14 },
  filters: { paddingHorizontal: 16, paddingVertical: 9, gap: 8 },
  filterButton: { backgroundColor: "#34495e", borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 },
  filterButtonActive: { backgroundColor: "#1976d2" },
  filterText: { color: "#d5dfe5", fontSize: 13, fontWeight: "600" },
  filterTextActive: { color: "#fff" },
  list: { padding: 16, paddingTop: 6 },
  card: { backgroundColor: "#34495e", padding: 12, borderRadius: 12, marginBottom: 12 },
  photo: { width: "100%", height: 170, borderRadius: 9, backgroundColor: "#22313f" },
  photoPlaceholder: { width: "100%", height: 110, borderRadius: 9, backgroundColor: "#2c3e50", alignItems: "center", justifyContent: "center" },
  info: { paddingVertical: 9 },
  name: { fontSize: 17, fontWeight: "bold", color: "#fff" },
  meta: { color: "#f1c40f", marginTop: 3 },
  description: { color: "#ecf0f1", marginTop: 8 },
  phone: { color: "#8ecbff", marginTop: 8, textDecorationLine: "underline" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },
  actionButton: { padding: 11, borderRadius: 24 },
  approve: { backgroundColor: "#27ae60" },
  reject: { backgroundColor: "#c0392b" },
  userCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#34495e", padding: 14, borderRadius: 12, marginBottom: 10 },
  userInfo: { flex: 1, paddingRight: 10 },
  userDetail: { color: "#d5dfe5", marginTop: 4, fontSize: 13 },
  roleLabel: { color: "#f1c40f", marginTop: 7, textTransform: "capitalize" },
  roleButton: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#1976d2", paddingHorizontal: 10, paddingVertical: 9, borderRadius: 9 },
  roleButtonText: { color: "#fff", fontWeight: "bold", fontSize: 12 },
  overview: { padding: 16, paddingBottom: 32 },
  overviewTitle: { fontSize: 18, fontWeight: "bold", color: "#fff", marginTop: 8, marginBottom: 12 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10, marginBottom: 20 },
  metricCard: { width: "48%", minHeight: 94, justifyContent: "center", backgroundColor: "#34495e", borderRadius: 13, padding: 13 },
  metricValue: { color: "#fff", fontSize: 25, fontWeight: "bold" },
  metricLabel: { color: "#c4d0d9", fontSize: 12, marginTop: 5 },
  adminLink: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, backgroundColor: "#34495e", borderRadius: 11, marginBottom: 9 },
  adminLinkText: { flex: 1, color: "#fff", fontWeight: "600", fontSize: 14 },
  adminLinkCount: { color: "#8ecbff", fontWeight: "bold" },
  reviewCard: { backgroundColor: "#34495e", padding: 14, borderRadius: 12, marginBottom: 10 },
  reviewHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  reviewRating: { color: "#f1c40f", fontWeight: "bold", marginTop: 7, fontSize: 15 },
  removeReview: { padding: 8, backgroundColor: "#c0392b", borderRadius: 18 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 25 },
  emptyList: { flexGrow: 1, justifyContent: "center", padding: 20 },
  message: { color: "#bdc3c7", textAlign: "center", marginTop: 18 },
  error: { color: "#ff8f8f", marginHorizontal: 16, marginBottom: 8 },
});
