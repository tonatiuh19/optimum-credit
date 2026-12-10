// English / Spanish by browser language (staff use both).
const STRINGS = {
  en: {
    title: "Send report to OFG",
    subtitle: "Credit report → CRM draft, in one click",
    connectedAs: "Connected as {name}",
    notConnected: "Connect this browser to the CRM first.",
    openProfile: "Open my CRM Profile",
    profileHint: "In Profile → Send report to OFG, click Connect this browser. Or paste a connection code:",
    pasteCode: "Paste connection code",
    connect: "Connect",
    disconnect: "Disconnect",
    send: "Send this report to OFG",
    sendHint: "Open the client's credit report page (SmartCredit, IdentityIQ, MyFreeScoreNow…) and click send. Chrome shows a short \"debugging this tab\" bar while the PDF is made.",
    stepLoad: "Loading every account on the page",
    stepPdf: "Saving the page as PDF",
    stepMatch: "Finding the client and round",
    reviewTitle: "Confirm the report",
    roundN: "Round {n}",
    pages: "{n} pages",
    sure: "Sure match",
    notSure: "Not sure — pick the right client",
    noMatch: "No client matched. Search below.",
    search: "Search client by name, email or phone",
    reason_name_in_pdf: "Name in report", reason_last_name_in_pdf: "Last name in report", reason_name_in_file: "Page title",
    reason_partial_name_in_file: "Part of page title", reason_middle_name: "Middle name", reason_middle_initial: "Middle initial", reason_zip: "ZIP matches", reason_birth_year: "Birth year matches", reason_picked_by_staff: "Picked by you",
    incomplete: "This page was saved before every account loaded. Go back to the report, wait until all accounts show, and send again.",
    duplicate: "This exact report was already uploaded for {name} (Round {round}).",
    round1: "Round 1 compares against the enrollment report. Use this report as the starting point only if the client has no earlier report; otherwise upload both PDFs in the client's report wizard (Reports → Generate).",
    useStartingPoint: "Use as starting point (no earlier report)",
    start: "Create Round {n} draft for {name}",
    starting: "Creating the draft (about a minute)…",
    done: "Draft ready for review",
    doneHint: "Nothing was sent to the client. Open the client in the CRM to review and Approve & send.",
    openClient: "Open client in CRM",
    retry: "Capture again",
    close: "Close",
    expired: "This capture expired. Capture the report again.",
    pickedNoCase: "That client has no active case, so a report can't be created. Check the client or pick another one.",
  },
  es: {
    title: "Enviar reporte a OFG",
    subtitle: "Reporte de crédito → borrador en el CRM, con un clic",
    connectedAs: "Conectado como {name}",
    notConnected: "Primero conecta este navegador al CRM.",
    openProfile: "Abrir mi Perfil del CRM",
    profileHint: "En Perfil → Enviar reporte a OFG, haz clic en Conectar este navegador. O pega un código de conexión:",
    pasteCode: "Pegar código de conexión",
    connect: "Conectar",
    disconnect: "Desconectar",
    send: "Enviar este reporte a OFG",
    sendHint: "Abre la página del reporte de crédito del cliente (SmartCredit, IdentityIQ, MyFreeScoreNow…) y haz clic en enviar. Chrome muestra una barra corta de \"depurando esta pestaña\" mientras se crea el PDF.",
    stepLoad: "Cargando todas las cuentas de la página",
    stepPdf: "Guardando la página como PDF",
    stepMatch: "Buscando el cliente y la ronda",
    reviewTitle: "Confirma el reporte",
    roundN: "Ronda {n}",
    pages: "{n} páginas",
    sure: "Coincidencia segura",
    notSure: "No es seguro — elige el cliente correcto",
    noMatch: "Ningún cliente coincide. Busca abajo.",
    search: "Buscar cliente por nombre, email o teléfono",
    reason_name_in_pdf: "Nombre en el reporte", reason_last_name_in_pdf: "Apellido en el reporte", reason_name_in_file: "Título de la página",
    reason_partial_name_in_file: "Parte del título", reason_middle_name: "Segundo nombre", reason_middle_initial: "Inicial del segundo nombre", reason_zip: "ZIP coincide", reason_birth_year: "Año de nacimiento coincide", reason_picked_by_staff: "Elegido por ti",
    incomplete: "La página se guardó antes de que cargaran todas las cuentas. Regresa al reporte, espera a que se vean todas y vuelve a enviar.",
    duplicate: "Este mismo reporte ya se subió para {name} (Ronda {round}).",
    round1: "La Ronda 1 se compara con el reporte de inscripción. Usa este reporte como punto de partida solo si el cliente no tiene un reporte anterior; si no, sube los dos PDFs en el asistente de reportes del cliente (Reportes → Generar).",
    useStartingPoint: "Usar como punto de partida (sin reporte anterior)",
    start: "Crear borrador de Ronda {n} para {name}",
    starting: "Creando el borrador (aprox. un minuto)…",
    done: "Borrador listo para revisar",
    doneHint: "No se envió nada al cliente. Abre el cliente en el CRM para revisar y Aprobar y enviar.",
    openClient: "Abrir cliente en el CRM",
    retry: "Capturar de nuevo",
    close: "Cerrar",
    expired: "Esta captura expiró. Captura el reporte de nuevo.",
    pickedNoCase: "Ese cliente no tiene un caso activo, así que no se puede crear el reporte. Revisa el cliente o elige otro.",
  },
};
const LANG = (navigator.language || "en").toLowerCase().startsWith("es") ? "es" : "en";
export function t(key, vars = {}) {
  const s = STRINGS[LANG][key] ?? STRINGS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
export const send = (msg) => chrome.runtime.sendMessage(msg);
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

/** Replace a node's content, skipping empty parts (null / false / empty arrays). */
export function show(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false));
}
