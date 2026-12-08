import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { describeQuantity, fmt, referenceOption, shoppingList, sortSlots, type DayPlan, type PlanDocument, type Totals } from "@porcao/core";
import { api, fileUrl, uploadPhoto } from "./api";
import { LinearGradient } from "expo-linear-gradient";
import { colors, shadow } from "./theme";

export interface Today {
  patientId: string; name: string; waterMl: number;
  plan: { id: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> } | null;
  nextAppointment: { startsAt: string; modality: string } | null;
  messages: { text: string; createdAt: string }[];
}

export function todaysDay(doc: PlanDocument, date = new Date()): DayPlan | undefined {
  return doc.days.find((d) => d.weekdays.includes(date.getDay())) ?? doc.days.find((d) => !d.weekdays.length) ?? doc.days[0];
}
const todayISO = () => new Date().toISOString().slice(0, 10);

export function Btn({ title, onPress, primary }: { title: string; onPress: () => void; primary?: boolean }) {
  return <Pressable onPress={onPress} style={({ pressed }) => [s.btn, primary && s.btnPrimary, pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 }]} accessibilityRole="button"><Text style={[s.btnText, primary && { color: "#fff" }]}>{title}</Text></Pressable>;
}

export function HojeScreen({ t, reload }: { t: Today; reload: () => void }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const slots = day ? sortSlots(day.slots) : [];
  const now = new Date().toTimeString().slice(0, 5);
  const next = slots.find((x) => x.time >= now) ?? slots[0];
  const goal = t.plan?.document.waterGoalMl ?? 2000;
  return (
    <ScrollView contentContainerStyle={s.pad}>
      {!t.plan && <Text style={s.muted}>Seu nutricionista ainda não publicou seu plano.</Text>}
      {next && (
        <LinearGradient colors={[colors.green, colors.brand]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.card, { borderColor: "transparent", shadowColor: colors.brand, shadowOpacity: 0.35 }]}>
          <Text style={[s.kicker, { color: "rgba(255,255,255,0.8)" }]}>Próxima refeição · {next.time}</Text>
          <Text style={[s.h2, { color: "#fff" }]}>{next.label}</Text>
          {referenceOption(next)?.items.map((i) => <Text key={i.id} style={[s.row, { color: "#fff" }]}>{i.food.name} — <Text style={s.b}>{describeQuantity(i)}</Text></Text>)}
        </LinearGradient>
      )}
      <View style={s.card}>
        <Text style={s.h3}>Água: {fmt(t.waterMl)} / {fmt(goal)} ml</Text>
        <View style={s.bar}><View style={[s.barFill, { width: `${Math.min(100, (t.waterMl / goal) * 100)}%` }]} /></View>
        <View style={s.rowWrap}>{[200, 300, 500].map((ml) => <Btn key={ml} title={`+${ml} ml`} onPress={async () => { await api(`/patients/${t.patientId}/water`, { body: { ml, date: todayISO() } }); reload(); }} />)}</View>
      </View>
      {t.nextAppointment && <View style={s.card}><Text style={s.h3}>Próxima consulta</Text><Text>{new Date(t.nextAppointment.startsAt).toLocaleString("pt-BR")} ({t.nextAppointment.modality})</Text></View>}
      {t.messages.length > 0 && <View style={s.card}><Text style={s.h3}>Mensagens</Text>{t.messages.map((m, i) => <Text key={i} numberOfLines={1} style={s.muted}>{m.text}</Text>)}</View>}
    </ScrollView>
  );
}

export function PlanoScreen({ t }: { t: Today }) {
  if (!t.plan) return <Text style={[s.pad, s.muted]}>Plano ainda não publicado.</Text>;
  const doc = t.plan.document;
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.muted}>Versão {t.plan.versionNumber} · desde {new Date(t.plan.validFrom + "T12:00").toLocaleDateString("pt-BR")}</Text>
      {doc.days.map((d) => (
        <View key={d.id}>
          <Text style={s.h2}>{d.name}</Text>
          {doc.showNutrientsToPatient && t.plan!.totalsByDay[d.id] && <Text style={s.muted}>{fmt(t.plan!.totalsByDay[d.id].energy_kcal.value)} kcal</Text>}
          {sortSlots(d.slots).map((sl) => (
            <View key={sl.id} style={s.card}>
              <Text style={s.h3}>{sl.time} · {sl.label}</Text>
              {sl.options.map((o, idx) => (
                <View key={o.id} style={idx ? s.alt : undefined}>
                  {sl.options.length > 1 && <Text style={s.kicker}>{idx === 0 ? "Opção 1" : `ou Opção ${idx + 1} (substituição)`}: {o.name}</Text>}
                  {o.items.map((i) => <View key={i.id} style={s.itemRow}><Text style={{ flex: 1 }}>{i.food.name}{i.food.brand ? ` (${i.food.brand})` : ""}</Text><Text style={s.b}>{describeQuantity(i)}</Text></View>)}
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
      {doc.guidance ? <View style={s.card}><Text style={s.h3}>Orientações</Text><Text>{doc.guidance}</Text></View> : null}
    </ScrollView>
  );
}

interface Entry { id: string; date: string; time: string; slotLabel: string | null; text: string; photoFileId: string | null; comments: { id: string; text: string }[] }

export function DiarioScreen({ t }: { t: Today }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const [slotId, setSlotId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const load = async () => {
    const e: Entry[] = await api(`/patients/${t.patientId}/diary`);
    setEntries(e);
    const u: Record<string, string> = {};
    for (const x of e) if (x.photoFileId) u[x.photoFileId] = await fileUrl(x.photoFileId);
    setUrls(u);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function pick(camera: boolean) {
    const fn = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    if (camera) await ImagePicker.requestCameraPermissionsAsync();
    const r = await fn({ mediaTypes: ["images"], quality: 0.6 });
    if (!r.canceled) setPhoto(r.assets[0].uri);
  }
  async function send() {
    const f = photo ? await uploadPhoto(photo, t.patientId) : null;
    const sl = day?.slots.find((x) => x.id === slotId);
    await api(`/patients/${t.patientId}/diary`, { body: { date: todayISO(), time: new Date().toTimeString().slice(0, 5), slotId: sl?.id ?? null, slotLabel: sl?.label ?? null, text, photoFileId: f?.id ?? null } });
    setText(""); setPhoto(null); load();
  }
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={s.card}>
        <Text style={s.h3}>Registrar refeição</Text>
        <View style={s.rowWrap}>
          <Pressable onPress={() => setSlotId(null)} style={[s.chip, !slotId && s.chipOn]}><Text>Fora do plano</Text></Pressable>
          {day?.slots.map((x) => <Pressable key={x.id} onPress={() => setSlotId(x.id)} style={[s.chip, slotId === x.id && s.chipOn]}><Text>{x.time} {x.label}</Text></Pressable>)}
        </View>
        <TextInput style={s.input} placeholder="O que comeu? Como se sentiu?" value={text} onChangeText={setText} multiline />
        {photo && <Image source={{ uri: photo }} style={s.photo} />}
        <View style={s.rowWrap}><Btn title="Câmera" onPress={() => pick(true)} /><Btn title="Galeria" onPress={() => pick(false)} /><Btn primary title="Enviar" onPress={send} /></View>
      </View>
      {entries.map((e) => (
        <View key={e.id} style={s.card}>
          <Text style={s.b}>{new Date(e.date + "T12:00").toLocaleDateString("pt-BR")} {e.time} · {e.slotLabel ?? "Fora do plano"}</Text>
          {e.photoFileId && urls[e.photoFileId] && <Image source={{ uri: urls[e.photoFileId] }} style={s.photo} />}
          {!!e.text && <Text>{e.text}</Text>}
          {e.comments.map((c) => <Text key={c.id} style={s.comment}>Nutricionista: {c.text}</Text>)}
        </View>
      ))}
    </ScrollView>
  );
}

export function ComprasScreen({ t }: { t: Today }) {
  const doc = t.plan?.document;
  const list = useMemo(() => (doc ? shoppingList(doc, Object.fromEntries(doc.days.map((d) => [d.id, d.weekdays.length || 7]))) : []), [doc]);
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.h2}>Lista de compras (1 semana)</Text>
      {list.map((l) => <View key={l.foodId} style={s.itemRow}><Text style={{ flex: 1 }}>{l.name}</Text><Text style={s.b}>{l.grams >= 1000 ? `${fmt(l.grams / 1000, 2)} kg` : `${fmt(l.grams)} g`}</Text></View>)}
    </ScrollView>
  );
}

export function ChatScreen({ t }: { t: Today }) {
  const [msgs, setMsgs] = useState<{ id: string; text: string; authorId: string }[]>([]);
  const [me, setMe] = useState("");
  const [text, setText] = useState("");
  const load = () => api(`/patients/${t.patientId}/messages`).then(setMsgs);
  useEffect(() => { load(); api("/me").then((a) => setMe(a.id)); const i = setInterval(load, 8000); return () => clearInterval(i); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.pad}>{msgs.map((m) => <View key={m.id} style={[s.bubble, m.authorId === me ? s.mine : null]}><Text style={m.authorId === me ? { color: "#fff" } : undefined}>{m.text}</Text></View>)}</ScrollView>
      <View style={[s.rowWrap, s.pad]}><TextInput style={[s.input, { flex: 1 }]} value={text} onChangeText={setText} placeholder="Mensagem" /><Btn primary title="Enviar" onPress={async () => { if (!text.trim()) return; await api(`/patients/${t.patientId}/messages`, { body: { text } }); setText(""); load(); }} /></View>
    </View>
  );
}

export const s = StyleSheet.create({
  pad: { padding: 16, gap: 14, paddingBottom: 120 },
  card: { borderWidth: 1, borderColor: colors.glassBorder, borderRadius: 22, padding: 16, gap: 6, backgroundColor: colors.glass, ...shadow },
  kicker: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", color: colors.brand },
  h2: { fontSize: 22, fontWeight: "800", color: colors.text, marginTop: 4, letterSpacing: -0.3 },
  h3: { fontSize: 16, fontWeight: "700", color: colors.text },
  row: { fontSize: 15, color: colors.text },
  b: { fontWeight: "700" },
  muted: { color: colors.muted },
  itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 3 },
  alt: { borderTopWidth: StyleSheet.hairlineWidth, borderStyle: "dashed", borderColor: "rgba(27,28,56,0.2)", marginTop: 8, paddingTop: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  btn: { borderWidth: 1, borderColor: "rgba(27,28,56,0.08)", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, backgroundColor: "rgba(255,255,255,0.85)", alignItems: "center", ...shadow, shadowOpacity: 0.06, shadowRadius: 8 },
  btnPrimary: { backgroundColor: colors.brand, borderColor: colors.brand, shadowColor: colors.brand, shadowOpacity: 0.35 },
  btnText: { fontWeight: "700", fontSize: 15, color: colors.text },
  bar: { height: 8, backgroundColor: "rgba(27,28,56,0.07)", borderRadius: 999, marginVertical: 8 },
  barFill: { height: 8, backgroundColor: colors.water, borderRadius: 999 },
  input: { borderWidth: 1, borderColor: "rgba(27,28,56,0.08)", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 46, fontSize: 16, backgroundColor: "rgba(255,255,255,0.9)", color: colors.text },
  chip: { borderWidth: 1, borderColor: "rgba(27,28,56,0.08)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(255,255,255,0.7)" },
  chipOn: { backgroundColor: colors.brandLight, borderColor: colors.green },
  photo: { width: "100%", height: 200, borderRadius: 16, marginVertical: 6 },
  comment: { borderLeftWidth: 3, borderColor: colors.green, paddingLeft: 10, marginTop: 6 },
  bubble: { maxWidth: "80%", backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, ...shadow, shadowOpacity: 0.05 },
  mine: { alignSelf: "flex-end", backgroundColor: colors.brand },
});
