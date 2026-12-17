/** Piezas comunes de las plantillas de correo. Puras: sin I/O ni reloj. */
export type RenderedEmail = Readonly<{ subject: string; text: string; html: string }>;

const ESCAPES: Readonly<Record<string, string>> = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' });

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** SAF-01: la matriz de compatibilidad es académica. */
export const ACADEMIC_DISCLAIMER = 'Este es un prototipo académico. La compatibilidad que usa es una matriz de referencia académica y no sustituye la evaluación de un profesional de salud.';

/** SAF-02: confirmar solo expresa intención. */
export const INTENT_NOTICE = 'Confirmar significa que tienes la intención de asistir; no es una cita médica ni garantiza una donación.';

const ROUTES = ['/invitaciones', '/verificar-correo', '/activar-cuenta', '/cambiar-correo', '/restablecer-contrasena', '/invitacion-administrador'] as const;
export type ActionRoute = (typeof ROUTES)[number];

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

/**
 * Enlace de acción `APP_PUBLIC_URL/<ruta>#<token>`. El token va en el fragmento para que no viaje en el
 * `Referer` ni en los registros del servidor.
 */
export function actionLink(appPublicUrl: string, route: ActionRoute, token: string): string {
  if (!ROUTES.includes(route) || !TOKEN_PATTERN.test(token)) throw new RangeError('Enlace de acción no válido.');
  return `${appPublicUrl.replace(/\/$/, '')}${route}#${token}`;
}

export type ComposeLink = string | Readonly<{ url: string; label: string; button?: boolean }>;

const BUTTON_STYLE = 'display:inline-block;padding:12px 20px;background-color:#164e63;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600';

function formatLinkText(item: ComposeLink): string {
  if (typeof item === 'string') return item;
  return item.label === item.url ? item.url : `${item.label}: ${item.url}`;
}

function formatLinkHtml(item: ComposeLink): string {
  if (typeof item === 'string') return `<p><a href="${escapeHtml(item)}">${escapeHtml(item)}</a></p>`;
  const href = escapeHtml(item.url);
  const label = escapeHtml(item.label);
  if (item.button) return `<p><a href="${href}" style="${BUTTON_STYLE}">${label}</a></p>`;
  return `<p><a href="${href}">${label}</a></p>`;
}

/** Arma texto y HTML a partir de párrafos y un enlace; escapa todo lo que viene de datos. */
export function compose(
  subject: string,
  paragraphs: readonly string[],
  link: ComposeLink | null,
  extraLinks: readonly ComposeLink[] = [],
): RenderedEmail {
  const links = [...(link === null ? [] : [link]), ...extraLinks];
  const textParts = [...paragraphs, ...links.map(formatLinkText), ACADEMIC_DISCLAIMER];
  const htmlParts = [
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    ...links.map(formatLinkHtml),
    `<p><small>${escapeHtml(ACADEMIC_DISCLAIMER)}</small></p>`,
  ];
  return Object.freeze({ subject, text: textParts.join('\n\n'), html: htmlParts.join('\n') });
}
