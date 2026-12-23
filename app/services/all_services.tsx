import { FontAwesome5, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

const categories = [
  { id: "masters", title: "Устоҳо (Мастера)", route: "/services/masters", icon: "construct", keywords: "электрик сантехник мастер усто" },
  { id: "medicine", title: "Тиб (Медицина)", route: "/services/medicine", icon: "tooth", keywords: "врач стоматолог тиб духтур" },
  { id: "transport", title: "Нақлиёт (Транспорт)", route: "/services/transport", icon: "truck", keywords: "такси портер камаз наклиёт" },
  { id: "delivery", title: "Расонидан (Доставка)", route: "/services/delivery", icon: "cart", keywords: "доставка продукты мағоза" },
  { id: "tutors", title: "Дарсҳои иловагӣ (Репетиторы)", route: "/services/tutors", icon: "book", keywords: "репетитор английский математика дарс" },
  { id: "events", title: "Ровии маъракаҳо (Ведущие)", route: "/services/events", icon: "people", keywords: "ведущий свадьба тамада рови" },
  { id: "shops", title: "Мағозаҳо (Магазины)", route: "/services/shops", icon: "storefront", keywords: "магазин стройматериалы продукты" },
];

export default function AllServicesScreen() {
  const router = useRouter();
  const { phone, role } = useLocalSearchParams<{ phone?: string; role?: string }>();
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return categories.filter((item) => `${item.title} ${item.keywords}`.toLocaleLowerCase().includes(term));
  }, [search]);

  const renderIcon = (icon: string) => {
    if (icon === "tooth") return <FontAwesome5 name="tooth" size={32} color="#1976d2" />;
    if (icon === "truck") return <MaterialCommunityIcons name="truck-delivery" size={32} color="#1976d2" />;
    return <Ionicons name={icon as never} size={32} color="#1976d2" />;
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Назад"><Ionicons name="arrow-back" size={24} color="#2c3e50" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Ҳамаи хизматрасониҳо</Text>
      </View>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={20} color="#7f8c8d" style={{ marginRight: 10 }} />
        <TextInput style={styles.searchInput} placeholder="Поиск (например: электрик)..." value={search} onChangeText={setSearch} />
      </View>
      <ScrollView contentContainerStyle={styles.grid}>
        {filtered.map((category) => (
          <TouchableOpacity key={category.id} style={styles.card} onPress={() => router.push({ pathname: category.route as never, params: { phone, role } })}>
            {renderIcon(category.icon)}
            <Text style={styles.cardTitle}>{category.title}</Text>
          </TouchableOpacity>
        ))}
        {filtered.length === 0 && <Text style={styles.empty}>Хизматрасонӣ ёфт нашуд.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: { flexDirection: "row", alignItems: "center", padding: 20, backgroundColor: "#fff" },
  headerTitle: { fontSize: 20, fontWeight: "bold", marginLeft: 15, color: "#2c3e50" },
  searchBox: { flexDirection: "row", backgroundColor: "#fff", margin: 20, borderRadius: 12, paddingHorizontal: 15, alignItems: "center", height: 50 },
  searchInput: { flex: 1, fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 24 },
  card: { width: "48%", minHeight: 120, backgroundColor: "#fff", borderRadius: 16, padding: 18, marginBottom: 15, alignItems: "center", justifyContent: "center", elevation: 3 },
  cardTitle: { fontSize: 14, fontWeight: "bold", color: "#34495e", marginTop: 10, textAlign: "center" },
  empty: { width: "100%", textAlign: "center", color: "#7f8c8d", padding: 20 },
});
