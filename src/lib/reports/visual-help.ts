export const DEFAULT_REPORT_HELP = {
  visible: true,
  image: "",
  imageAlt: "Guía de incidencias",
  instructions: "Verifica personalmente los datos de acceso, comprueba tu conexión a internet y asegúrate de que el servicio realmente presenta una falla. Si eres revendedor, realiza tú la comprobación y toma tu propia captura.",
  steps: "1. Selecciona tu servicio y revisa la guía.\n2. Comprueba la falla y toma una captura propia y reciente.\n3. Describe el problema y adjunta la evidencia.\n4. Envía el reporte y consulta la respuesta en Mis reportes.",
  warning: "Si el proveedor comprueba que la cuenta funciona y el reporte fue injustificado, puede cancelar la garantía. Cualquier decisión requiere revisión administrativa y evidencia, sin perjuicio de los derechos del consumidor.",
};

export type ReportVisualHelp = typeof DEFAULT_REPORT_HELP;

export const INCIDENT_HELP = {
  subscription: ["Sin suscripción", "La plataforma solicita contratar o pagar nuevamente el servicio."],
  credentials: ["Datos incorrectos", "Los datos de acceso proporcionados no permiten iniciar sesión."],
  missing: ["Cuenta inexistente", "La plataforma indica que la cuenta o correo no está registrado."],
  locked: ["Cuenta bloqueada", "La plataforma indica que el acceso está bloqueado."],
  region: ["Geobloqueo", "El servicio indica que no está disponible en tu región."],
  playback: ["Error de reproducción", "Puedes iniciar sesión, pero no reproducir contenido."],
  panel: ["No asignada al panel", "La cuenta no aparece en el panel proporcionado."],
  panelCredentials: ["Datos incorrectos del panel", "Los datos de acceso al panel no funcionan."],
  inviteMissing: ["Invitación no recibida", "No recibiste el correo o enlace de invitación."],
  inviteExpired: ["Invitación vencida", "El enlace de invitación dejó de funcionar."],
  plan: ["Salió del plan", "Perdiste el acceso a la membresía o plan contratado."],
} as const;

export type IncidentKey = keyof typeof INCIDENT_HELP;
const accessIssues = ["credentials", "missing", "locked"] as const;
const inviteIssues = ["inviteMissing", "inviteExpired", "plan"] as const;

export function reportHelpIncidents(service: string): IncidentKey[] {
  const title = service.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!title) return [];
  if (/\bcanva\b/.test(title)) return ["subscription", ...inviteIssues];
  if (/\bspotify\b/.test(title)) return ["subscription", ...accessIssues, ...inviteIssues];
  const panel = /\bpanel\b/.test(title);
  const stream = /\b(netflix|disney|vix|max|hbo|hulu|prime|paramount|crunchyroll|universal|claro video|apple tv|fox|mubi|plex|iptv|youtube|viki|kocowa)\b/.test(title);
  return [
    ...(stream ? ["subscription", ...accessIssues, "region", "playback"] as const : []),
    ...(panel ? ["panel", "panelCredentials"] as const : []),
  ];
}
