"use client";
/** Baixa o PDF e abre o "compartilhar" do aparelho (WhatsApp, e-mail…); sem compartilhar, salva o arquivo. */
export async function sendPdf(url: string, name: string, title: string): Promise<string> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error("Não foi possível gerar o PDF.");
  const file = new File([await res.blob()], name, { type: "application/pdf" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return ""; }
    catch (e) { if ((e as Error).name === "AbortError") return ""; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return "PDF salvo no aparelho. Anexe no WhatsApp ou no e-mail para enviar.";
}
