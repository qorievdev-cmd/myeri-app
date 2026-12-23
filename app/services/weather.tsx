import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Button,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export default function WeatherScreen() {
  const router = useRouter();
  const [weather, setWeather] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<any>(null);

  const lat = 39.504733;
  const lon = 67.868923;

  useEffect(() => {
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=temperature_2m,weathercode&daily=weathercode,temperature_2m_max,temperature_2m_min,windspeed_10m_max&timezone=auto`,
    )
      .then((res) => res.json())
      .then((data) => {
        setWeather(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const getWeatherStyle = (code: number, windSpeed: number = 0) => {
    if (windSpeed > 30)
      return { icon: "flag", color: "#00bcd4", name: "Сильный ветер" };
    if (code === 0) return { icon: "sunny", color: "#f1c40f", name: "Ясно" };
    if (code >= 1 && code <= 3)
      return { icon: "partly-sunny", color: "#95a5a6", name: "Облачно" };
    if (code >= 45 && code <= 48)
      return { icon: "cloudy", color: "#7f8c8d", name: "Туман" };
    if (code >= 51 && code <= 67)
      return { icon: "rainy", color: "#2980b9", name: "Дождь" };
    if (code >= 71 && code <= 77)
      return { icon: "snow", color: "#3498db", name: "Снег" };
    if (code >= 80 && code <= 82)
      return { icon: "rainy", color: "#1abc9c", name: "Ливень" };
    if (code >= 95)
      return { icon: "thunderstorm", color: "#9b59b6", name: "Гроза" };
    return { icon: "cloud", color: "#95a5a6", name: "Облачно" };
  };

  const renderHourlyForecast = () => {
    if (!selectedDay || !weather) return null;
    const dayIndex = weather.daily.time.indexOf(selectedDay.time);
    const hours = [];

    for (let i = dayIndex * 24; i < (dayIndex + 1) * 24; i++) {
      if (weather.hourly.time[i]) {
        const timeStr = new Date(weather.hourly.time[i]).toLocaleTimeString(
          "ru-RU",
          { hour: "2-digit", minute: "2-digit" },
        );
        const wStyle = getWeatherStyle(weather.hourly.weathercode[i], 10);
        hours.push(
          <View key={i} style={styles.hourRow}>
            <Text style={styles.hourText}>{timeStr}</Text>
            <Ionicons
              name={wStyle.icon as any}
              size={20}
              color={wStyle.color}
            />
            <Text style={styles.hourTemp}>
              {Math.round(weather.hourly.temperature_2m[i])}°C
            </Text>
          </View>,
        );
      }
    }
    return hours;
  };

  return (
    <View style={styles.container}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#2c3e50" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Обу ҳаво дар Ёрӣ</Text>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#1976d2" />
          </View>
        ) : weather ? (
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.currentBox}>
              <Text style={styles.locationTitle}>Погода в Ёри (Ери)</Text>
              <Ionicons
                name={
                  getWeatherStyle(
                    weather.current_weather.weathercode,
                    weather.current_weather.windspeed,
                  ).icon as any
                }
                size={80}
                color={
                  getWeatherStyle(
                    weather.current_weather.weathercode,
                    weather.current_weather.windspeed,
                  ).color
                }
              />
              <Text style={styles.currentTemp}>
                {Math.round(weather.current_weather.temperature)}°C
              </Text>
              <Text style={styles.currentDesc}>
                {
                  getWeatherStyle(
                    weather.current_weather.weathercode,
                    weather.current_weather.windspeed,
                  ).name
                }
              </Text>
              <Text style={{ color: "#7f8c8d", marginTop: 5 }}>
                Ветер: {weather.current_weather.windspeed} км/ч
              </Text>
            </View>

            <Text style={styles.forecastTitle}>Прогноз на 10 дней</Text>

            {weather.daily.time.map((time: string, index: number) => {
              const maxWind = weather.daily.windspeed_10m_max
                ? weather.daily.windspeed_10m_max[index]
                : 0;
              const wStyle = getWeatherStyle(
                weather.daily.weathercode[index],
                maxWind,
              );

              return (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.dayRow,
                    { borderLeftColor: wStyle.color, borderLeftWidth: 5 },
                  ]}
                  onPress={() =>
                    setSelectedDay({
                      time,
                      index,
                      date: new Date(time).toLocaleDateString("ru-RU", {
                        day: "numeric",
                        month: "long",
                      }),
                    })
                  }
                >
                  <Text style={styles.dayDate}>
                    {new Date(time).toLocaleDateString("ru-RU", {
                      day: "numeric",
                      month: "short",
                    })}
                  </Text>
                  <Ionicons
                    name={wStyle.icon as any}
                    size={24}
                    color={wStyle.color}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      color: "#7f8c8d",
                      flex: 1,
                      textAlign: "center",
                    }}
                  >
                    {wStyle.name}
                  </Text>
                  <View style={styles.tempRange}>
                    <Text style={styles.maxTemp}>
                      {Math.round(weather.daily.temperature_2m_max[index])}°
                    </Text>
                    <Text style={styles.minTemp}>
                      {Math.round(weather.daily.temperature_2m_min[index])}°
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        <Modal visible={!!selectedDay} transparent={true} animationType="slide">
          <View style={styles.modalBg}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{selectedDay?.date}</Text>
              <ScrollView style={{ maxHeight: 400 }}>
                {renderHourlyForecast()}
              </ScrollView>
              <Button title="Закрыть" onPress={() => setSelectedDay(null)} />
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#a2d9ff" },
  header: { flexDirection: "row", alignItems: "center", padding: 20 },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    marginLeft: 15,
    color: "#2c3e50",
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  content: { padding: 20 },
  currentBox: {
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.9)",
    padding: 20,
    borderRadius: 20,
    elevation: 3,
    marginBottom: 20,
  },
  locationTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#2c3e50",
    marginBottom: 10,
  },
  currentTemp: { fontSize: 60, fontWeight: "bold", color: "#2c3e50" },
  currentDesc: { fontSize: 16, color: "#7f8c8d" },
  forecastTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#2c3e50",
    marginBottom: 10,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.9)",
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    elevation: 2,
  },
  dayDate: { fontSize: 16, fontWeight: "bold", color: "#34495e", width: 60 },
  tempRange: {
    flexDirection: "row",
    width: 60,
    justifyContent: "space-between",
  },
  maxTemp: { fontSize: 16, fontWeight: "bold", color: "#e74c3c" },
  minTemp: { fontSize: 16, fontWeight: "bold", color: "#3498db" },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: { backgroundColor: "#fff", borderRadius: 20, padding: 20 },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 15,
    textAlign: "center",
  },
  hourRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  hourText: { fontSize: 16, width: 60 },
  hourTemp: { fontSize: 16, fontWeight: "bold" },
});
