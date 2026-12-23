import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

export default function ReviewScreen() {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const submit = () => {
    if (!rating) {
      Alert.alert("Баҳо диҳед", "Пеш аз фиристодан ситора интихоб кунед.");
      return;
    }
    Alert.alert("Ташаккур", "Фикри шумо қабул шуд.");
    setRating(0);
    setComment("");
  };
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}><TouchableOpacity onPress={() => router.back()}><Ionicons name="arrow-back" size={24} color="#2c3e50" /></TouchableOpacity><Text style={styles.headerTitle}>Баҳодиҳӣ</Text></View>
      <View style={styles.content}>
        <Text style={styles.title}>Ба кори барнома баҳо диҳед</Text>
        <View style={styles.stars}>{[1, 2, 3, 4, 5].map((value) => <TouchableOpacity key={value} onPress={() => setRating(value)} accessibilityLabel={`${value} ситора`}><Ionicons name={value <= rating ? "star" : "star-outline"} size={38} color="#f1c40f" /></TouchableOpacity>)}</View>
        <TextInput value={comment} onChangeText={setComment} multiline placeholder="Назари худро нависед" style={styles.input} />
        <TouchableOpacity style={styles.button} onPress={submit}><Text style={styles.buttonText}>Фиристодан</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: { flexDirection: "row", alignItems: "center", padding: 20, backgroundColor: "#fff" },
  headerTitle: { fontSize: 20, fontWeight: "bold", marginLeft: 15, color: "#2c3e50" },
  content: { padding: 24 },
  title: { fontSize: 20, fontWeight: "bold", color: "#2c3e50", textAlign: "center" },
  stars: { flexDirection: "row", justifyContent: "center", gap: 8, marginVertical: 24 },
  input: { minHeight: 120, backgroundColor: "#fff", borderRadius: 12, padding: 14, textAlignVertical: "top", fontSize: 16 },
  button: { alignItems: "center", backgroundColor: "#1976d2", padding: 15, borderRadius: 12, marginTop: 18 },
  buttonText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
});
