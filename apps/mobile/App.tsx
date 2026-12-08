/**
 * App do paciente (Expo / React Native). Usa a mesma API e o mesmo motor (@porcao/core) do painel.
 * Endereço da API: app.json → expo.extra.apiUrl (use o IP da máquina na rede ao testar no celular).
 * Visual estilo iOS: cabeçalho e barra de abas em vidro fosco (expo-blur) sobre fundo com degradê.
 */
import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, loadToken, setToken } from "./src/api";
import { Btn, ChatScreen, ComprasScreen, DiarioScreen, HojeScreen, PlanoScreen, s, type Today } from "./src/screens";
import { colors, logo, shadow } from "./src/theme";

type Tab = "hoje" | "plano" | "diario" | "compras" | "chat";
type Icon = keyof typeof Ionicons.glyphMap;
const TABS: [Tab, string, Icon][] = [["hoje", "Hoje", "home"], ["plano", "Plano", "book"], ["diario", "Diário", "create"], ["compras", "Compras", "basket"], ["chat", "Chat", "chatbubble"]];

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

function Root() {
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("hoje");
  const insets = useSafeAreaInsets();
  const load = () => api<Today>("/app/today").then(setToday).catch(() => setToday(null));
  useEffect(() => { loadToken().then((t) => (t ? load() : null)).finally(() => setReady(true)); }, []);
  if (!ready) return null;
  if (!today) return <Login onLogged={load} />;
  const data = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <Backdrop />
      {/* Conteúdo rola por baixo do cabeçalho e da barra de abas (efeito vidro) */}
      <View style={{ flex: 1, paddingTop: insets.top + 64 }}>
        {tab === "hoje" && <HojeScreen t={today} reload={load} />}
        {tab === "plano" && <PlanoScreen t={today} />}
        {tab === "diario" && <DiarioScreen t={today} />}
        {tab === "compras" && <ComprasScreen t={today} />}
        {tab === "chat" && <ChatScreen t={today} />}
      </View>

      <BlurView intensity={60} tint="dark" style={[st.header, { paddingTop: insets.top + 10 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image source={logo.green} style={{ width: 48, height: 28 }} resizeMode="contain" />
          <View>
            <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.8 }}>{data}</Text>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>Olá, {today.name.split(" ")[0]}</Text>
          </View>
        </View>
        <Pressable onPress={async () => { await setToken(null); setToday(null); }} style={st.pill}><Text style={{ color: "#fff", fontWeight: "600", fontSize: 13 }}>Sair</Text></Pressable>
      </BlurView>

      <BlurView intensity={80} tint="light" style={[st.tabbar, { bottom: Math.max(insets.bottom, 12) }]}>
        {TABS.map(([k, l, icon]) => {
          const on = tab === k;
          return (
            <Pressable key={k} onPress={() => setTab(k)} style={({ pressed }) => [st.tab, pressed && { transform: [{ scale: 0.94 }] }]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Ionicons name={on ? icon : (`${icon}-outline` as Icon)} size={24} color={on ? colors.brand : colors.muted} />
              <Text style={{ fontSize: 10, fontWeight: "700", color: on ? colors.brand : colors.muted }}>{l}</Text>
            </Pressable>
          );
        })}
      </BlurView>
    </View>
  );
}

/** Fundo com manchas suaves de verde e azul: dá profundidade ao vidro. */
function Backdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={["#E9F3EB", colors.bg, "#E6E8F3"]} style={StyleSheet.absoluteFill} />
      <View style={[st.blob, { top: -80, right: -80, backgroundColor: "rgba(70,157,83,0.22)" }]} />
      <View style={[st.blob, { bottom: 40, left: -120, backgroundColor: "rgba(27,28,56,0.12)" }]} />
    </View>
  );
}

function Login({ onLogged }: { onLogged: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy }}>
      <StatusBar style="light" />
      <View style={[st.blob, { top: -60, right: -80, backgroundColor: "rgba(70,157,83,0.45)" }]} />
      <View style={[st.blob, { bottom: -60, left: -100, backgroundColor: "rgba(99,102,241,0.3)" }]} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "center", padding: 20 }}>
        <BlurView intensity={40} tint="dark" style={st.loginCard}>
          <View style={{ alignItems: "center", gap: 10, marginBottom: 8 }}>
            <Image source={logo.green} style={{ width: 120, height: 68 }} resizeMode="contain" />
            <Text style={{ color: "rgba(255,255,255,0.9)", fontSize: 16, fontWeight: "600" }}>Atendimento nutricional</Text>
          </View>
          <TextInput style={s.input} placeholder="E-mail" placeholderTextColor="#9CA3AF" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
          <TextInput style={s.input} placeholder="Senha" placeholderTextColor="#9CA3AF" secureTextEntry value={password} onChangeText={setPassword} />
          {!!err && <Text style={{ color: "#fecaca" }}>{err}</Text>}
          <Btn primary title="Entrar" onPress={async () => {
            try { const r = await api("/auth/login", { body: { email, password } }); if (r.actor.role !== "patient") throw new Error("Este app é para pacientes"); await setToken(r.token); onLogged(); } catch (e) { setErr((e as Error).message); }
          }} />
        </BlurView>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  header: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "rgba(27,28,56,0.82)", overflow: "hidden" },
  pill: { backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  tabbar: { position: "absolute", left: 12, right: 12, flexDirection: "row", borderRadius: 28, paddingVertical: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.7)", ...shadow },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 2 },
  blob: { position: "absolute", width: 320, height: 320, borderRadius: 160 },
  loginCard: { borderRadius: 32, padding: 22, gap: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.08)" },
});
