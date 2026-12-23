import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../../supabase";

type SupportMessage = { id: number; user_id: string; sender_user_id: string; body: string; created_at: string };
type Thread = { id: string; label: string; lastMessage: string; createdAt: string };

export default function SupportScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const [userId, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(async (threadId = selectedUserId) => {
    const { data: authData } = await supabase.auth.getUser();
    const currentId = authData.user?.id ?? "";
    setUserId(currentId);
    if (!currentId) { setLoading(false); return; }
    const { data: profile } = await supabase.from("user_profiles").select("role").eq("id", currentId).maybeSingle();
    const admin = profile?.role === "admin" || params.role === "admin";
    setIsAdmin(admin);
    if (admin) {
      const { data, error } = await supabase.from("support_messages").select("id, user_id, sender_user_id, body, created_at").order("created_at", { ascending: true }).limit(1000);
      if (error) Alert.alert("Не удалось загрузить обращения", error.message);
      const rows = (data || []) as SupportMessage[];
      const grouped = new Map<string, SupportMessage>();
      for (const row of rows) grouped.set(row.user_id, row);
      const userIds = [...grouped.keys()];
      const { data: profiles } = userIds.length ? await supabase.from("user_profiles").select("id, full_name, email").in("id", userIds) : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
      const profileMap = new Map((profiles || []).map((item) => [item.id, item]));
      const nextThreads = [...grouped.entries()].map(([id, last]) => {
        const who = profileMap.get(id);
        return { id, label: who?.full_name || who?.email || `Пользователь ${id.slice(0, 8)}`, lastMessage: last.body, createdAt: last.created_at };
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setThreads(nextThreads);
      const validSelection = threadId && userIds.includes(threadId) ? threadId : "";
      setSelectedUserId(validSelection);
      setMessages(validSelection ? rows.filter((item) => item.user_id === validSelection) : []);
    } else {
      const { data, error } = await supabase.from("support_messages").select("id, user_id, sender_user_id, body, created_at").eq("user_id", currentId).order("created_at", { ascending: true });
      if (error) Alert.alert("Не удалось загрузить сообщения", error.message);
      setMessages((data || []) as SupportMessage[]);
      setThreads([]);
    }
    setLoading(false);
  }, [params.role, selectedUserId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const channel = supabase.channel("support-inbox")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, (payload) => {
          const incoming = payload.new as SupportMessage;
          if (incoming.sender_user_id === userId) return;
          if (!isAdmin && incoming.user_id !== userId) return;
          if (isAdmin && selectedUserId && incoming.user_id !== selectedUserId) return;
          setMessages((current) => [...current.filter((row) => row.id !== incoming.id), incoming]);
          void load();
        }).subscribe();
      return () => { void supabase.removeChannel(channel); };
    }, [isAdmin, load, selectedUserId, userId]),
  );

  const send = async () => {
    const text = draft.trim();
    const recipientId = isAdmin ? selectedUserId : userId;
    if (!text || !recipientId || !userId) return;
    setSending(true);
    const { data, error } = await supabase.from("support_messages").insert({
      user_id: recipientId,
      sender_user_id: userId,
      body: text,
    }).select("id").single();
    setSending(false);
    if (error) { Alert.alert("Не удалось отправить", error.message); return; }
    setDraft("");
    if (data?.id) void supabase.functions.invoke("send-notification", { body: { event: "support_message", supportMessageId: data.id } }).catch(() => undefined);
    await load(recipientId);
  };

  const selectedThread = threads.find((item) => item.id === selectedUserId);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => isAdmin && selectedUserId ? (setSelectedUserId(""), setMessages([])) : router.back()}><Ionicons name={isAdmin && selectedUserId ? "arrow-back" : "arrow-back"} size={24} color="#2c3e50" /></TouchableOpacity>
        <Text style={styles.headerTitle}>{isAdmin ? selectedThread?.label || "Обращения в поддержку" : "Техподдержка"}</Text>
      </View>
      {isAdmin && !selectedUserId ? (
        <FlatList
          data={threads}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.thread} onPress={() => { setSelectedUserId(item.id); void load(item.id); }}>
              <View style={styles.threadIcon}><Ionicons name="person" size={22} color="#1976d2" /></View>
              <View style={styles.threadText}><Text style={styles.threadTitle}>{item.label}</Text><Text style={styles.threadPreview} numberOfLines={1}>{item.lastMessage}</Text></View>
              <Ionicons name="chevron-forward" size={20} color="#99a4b0" />
            </TouchableOpacity>
          )}
          ListEmptyComponent={<Text style={styles.empty}>{loading ? "Загружаем…" : "Обращений пока нет."}</Text>}
        />
      ) : (
        <KeyboardAvoidingView style={styles.chat} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <FlatList
            data={messages}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.messages}
            renderItem={({ item }) => {
              const mine = item.sender_user_id === userId;
              return <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}><Text style={[styles.messageText, mine && styles.mineText]}>{item.body}</Text><Text style={[styles.time, mine && styles.mineTime]}>{new Date(item.created_at).toLocaleString()}</Text></View>;
            }}
            ListEmptyComponent={<Text style={styles.empty}>{loading ? "Загружаем…" : "Здравствуйте! Напишите, чем мы можем помочь."}</Text>}
          />
          <View style={styles.composer}>
            <TextInput style={styles.input} placeholder="Напишите сообщение…" value={draft} onChangeText={setDraft} multiline maxLength={2000} />
            <TouchableOpacity style={[styles.sendButton, (!draft.trim() || sending) && styles.disabled]} onPress={() => void send()} disabled={!draft.trim() || sending}><Ionicons name="send" size={21} color="#fff" /></TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f6fa" },
  header: { flexDirection: "row", alignItems: "center", padding: 18, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e7ebef" },
  headerTitle: { fontSize: 19, fontWeight: "bold", color: "#2c3e50", marginLeft: 14, flex: 1 },
  list: { padding: 14 },
  thread: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: "#fff", borderRadius: 13, marginBottom: 10 },
  threadIcon: { width: 42, height: 42, borderRadius: 22, backgroundColor: "#e8f2fc", alignItems: "center", justifyContent: "center" },
  threadText: { flex: 1, marginHorizontal: 12 },
  threadTitle: { color: "#2c3e50", fontSize: 15, fontWeight: "bold" },
  threadPreview: { color: "#768493", marginTop: 3 },
  chat: { flex: 1 },
  messages: { padding: 14, flexGrow: 1, justifyContent: "flex-end" },
  bubble: { maxWidth: "86%", padding: 12, borderRadius: 14, marginBottom: 9 },
  mine: { alignSelf: "flex-end", backgroundColor: "#1976d2", borderBottomRightRadius: 4 },
  theirs: { alignSelf: "flex-start", backgroundColor: "#fff", borderBottomLeftRadius: 4 },
  messageText: { color: "#2c3e50", fontSize: 15 },
  mineText: { color: "#fff" },
  time: { color: "#8a96a2", fontSize: 10, marginTop: 6, alignSelf: "flex-end" },
  mineTime: { color: "#d4e7fb" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 12, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#e7ebef" },
  input: { flex: 1, maxHeight: 120, backgroundColor: "#f0f2f5", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#1976d2" },
  disabled: { opacity: 0.5 },
  empty: { color: "#7c8792", textAlign: "center", marginTop: 40, paddingHorizontal: 20 },
});
