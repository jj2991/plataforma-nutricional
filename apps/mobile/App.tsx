/**
 * App do paciente (Expo / React Native). Usa a mesma API e o mesmo motor (@porcao/core) do painel.
 * Endereço da API: app.json → expo.extra.apiUrl (use o IP da máquina na rede ao testar no celular).
 */
import { useEffect, useState } from "react";
import { Image, Pressable, SafeAreaView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { api, loadToken, setToken } from "./src/api";
import { Btn, ChatScreen, ComprasScreen, DiarioScreen, HojeScreen, PlanoScreen, s, type Today } from "./src/screens";
import { colors, logo } from "./src/theme";

type Tab = "hoje" | "plano" | "diario" | "compras" | "chat";
const TABS: [Tab, string][] = [["hoje", "Hoje"], ["plano", "Plano"], ["diario", "Diário"], ["compras", "Compras"], ["chat", "Chat"]];

export default function App() {
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("hoje");
  const load = () => api<Today>("/app/today").then(setToday).catch(() => setToday(null));
  useEffect(() => { loadToken().then((t) => (t ? load() : null)).finally(() => setReady(true)); }, []);
  if (!ready) return null;
  if (!today) return <Login onLogged={load} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: colors.navy, padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Image source={logo.green} style={{ width: 52, height: 30 }} resizeMode="contain" /><Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>Olá, {today.name.split(" ")[0]}</Text></View>
        <Pressable onPress={async () => { await setToken(null); setToday(null); }}><Text style={{ color: "#fff" }}>Sair</Text></Pressable>
      </View>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {tab === "hoje" && <HojeScreen t={today} reload={load} />}
        {tab === "plano" && <PlanoScreen t={today} />}
        {tab === "diario" && <DiarioScreen t={today} />}
        {tab === "compras" && <ComprasScreen t={today} />}
        {tab === "chat" && <ChatScreen t={today} />}
      </View>
      <View style={{ flexDirection: "row", borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.bg }}>
        {TABS.map(([k, l]) => <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, padding: 14, alignItems: "center" }}><Text style={{ color: tab === k ? colors.brand : colors.muted, fontWeight: "600" }}>{l}</Text></Pressable>)}
      </View>
    </SafeAreaView>
  );
}

function Login({ onLogged }: { onLogged: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState("");
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: "center", backgroundColor: colors.navy }}>
      <View style={[s.pad, { backgroundColor: "#fff", margin: 16, borderRadius: 16 }]}>
        <View style={{ backgroundColor: colors.navy, borderRadius: 12, padding: 16, alignItems: "center" }}><Image source={logo.green} style={{ width: 120, height: 68 }} resizeMode="contain" /></View>
        <TextInput style={s.input} placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={s.input} placeholder="Senha" secureTextEntry value={password} onChangeText={setPassword} />
        {!!err && <Text style={{ color: "#b91c1c" }}>{err}</Text>}
        <Btn primary title="Entrar" onPress={async () => {
          try { const r = await api("/auth/login", { body: { email, password } }); if (r.actor.role !== "patient") throw new Error("Este app é para pacientes"); await setToken(r.token); onLogged(); } catch (e) { setErr((e as Error).message); }
        }} />
      </View>
    </SafeAreaView>
  );
}
