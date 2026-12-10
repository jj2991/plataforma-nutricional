/** "plano-alimentar-joao-silva.pdf" (sem acentos, seguro para cabeçalho HTTP). */
export function pdfFileName(patientName: string) {
  const slug = patientName.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `plano-alimentar${slug ? `-${slug}` : ""}.pdf`;
}
