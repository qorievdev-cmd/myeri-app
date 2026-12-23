import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Linking, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const latitude = 39.504733;
const longitude = 67.868923;

export default function MapScreen() {
  const router = useRouter();
  const openMap = async () => {
    const url = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
    try {
      await Linking.openURL(url);
    } catch {
      // The coordinate remains visible if the device has no map app or browser.
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Назад"><Ionicons name="arrow-back" size={24} color="#2c3e50" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Харитаи Ёрӣ</Text>
      </View>
      <View style={styles.content}>
        <Ionicons name="map" size={68} color="#1976d2" />
        <Text style={styles.title}>Маркази Ёрӣ</Text>
        <Text style={styles.coords}>{latitude}, {longitude}</Text>
        <Text style={styles.description}>Нуқтаи марказӣ дар харитаҳои дастгоҳ кушода мешавад.</Text>
        <TouchableOpacity style={styles.button} onPress={openMap}>
          <Ionicons name="navigate" size={20} color="#fff" />
          <Text style={styles.buttonText}>Кушодан дар харита</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: { flexDirection: "row", alignItems: "center", padding: 20, backgroundColor: "#fff" },
  headerTitle: { fontSize: 20, fontWeight: "bold", marginLeft: 15, color: "#2c3e50" },
  content: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  title: { fontSize: 22, fontWeight: "bold", color: "#2c3e50", marginTop: 18 },
  coords: { color: "#59636e", marginTop: 8, fontSize: 16 },
  description: { color: "#7f8c8d", textAlign: "center", marginTop: 12 },
  button: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#1976d2", paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, marginTop: 24 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "bold" },
});
