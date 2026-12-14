/** Chave do tema no aparelho (ver lib/theme.ts). Sem "use client": o layout (servidor) usa o script abaixo. */
export const THEME_KEY = "porcao:tema";
export const OLD_KEY = "porcao:tema-app";
/** Roda no <head> antes de pintar a página, para o tema escuro não piscar branco. */
export const THEME_BOOT = `(function(){try{var k="porcao:tema",p=localStorage.getItem(k)||localStorage.getItem("porcao:tema-app")||"escuro";var d=p==="escuro"||(p==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("tema-escuro",d);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",d?"#0b0c18":"#1B1C38")}catch(e){}})()`;
