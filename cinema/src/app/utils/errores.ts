const FALLBACK_DEFAULT = 'Ocurrió un inconveniente inesperado. Intentá nuevamente.';

const INDICADORES_TECNICOS_INGLES =
  /\b(violates|constraint|syntax error|cannot read|undefined|typeerror|referenceerror|unexpected token|postgrest|supabase|pg_|sqlstate|relation|column|schema|failed to|unable to|invalid input|invalid_grant|bad request|internal server|network|fetch|timeout|econnrefused|status \d{3}|\[object)\b/i;

const PALABRAS_ESPANOL =
  /[áéíóúñü¡¿]|\b(no|se|la|el|los|las|un|una|para|por|con|sin|tu|tus|debe|deben|debes|puedes|podés|tenés|tienes|verificá|verifica|ingresá|ingresa|intentá|intenta|función|película|cupón|saldo|entrada|butaca|permiso|usuario|correo|contraseña|propuesta|lista|espera|cancelada|inválido|válido)\b/i;

function extraerCodigoYMensaje(error: unknown): { codigo: string; mensaje: string } {
  if (!error) return { codigo: '', mensaje: '' };

  if (typeof error === 'string') {
    return { codigo: '', mensaje: error.trim() };
  }

  if (error instanceof Error) {
    const rec = error as unknown as Record<string, unknown>;
    return {
      codigo: rec['code'] ? String(rec['code']).trim() : '',
      mensaje: error.message?.trim() || ''
    };
  }

  if (typeof error === 'object') {
    const rec = error as Record<string, unknown>;
    const codigo = rec['code'] ? String(rec['code']).trim() : rec['status'] ? String(rec['status']).trim() : '';
    const mensajeRaw =
      rec['message'] ??
      rec['error_description'] ??
      rec['error'] ??
      rec['details'] ??
      '';
    const mensaje = typeof mensajeRaw === 'string' ? mensajeRaw.trim() : '';
    return { codigo, mensaje };
  }

  return { codigo: '', mensaje: String(error).trim() };
}

export function formatearErrorAmigable(
  error: unknown,
  fallback: string = FALLBACK_DEFAULT
): string {
  const { codigo, mensaje } = extraerCodigoYMensaje(error);
  if (!codigo && !mensaje) {
    return fallback;
  }

  const codigoLower = codigo.toLowerCase();
  const msgLower = mensaje.toLowerCase();

  if (
    codigoLower === '42501' ||
    msgLower.includes('row-level security') ||
    msgLower.includes('permission denied') ||
    msgLower.includes('insufficient_privilege') ||
    msgLower.includes('not authorized')
  ) {
    return 'No tenés permisos para realizar esta acción. Verificá tu sesión.';
  }

  if (
    codigoLower === '23505' ||
    msgLower.includes('duplicate key') ||
    msgLower.includes('already exists') ||
    msgLower.includes('unique constraint')
  ) {
    return 'Ese registro ya existe. Verificá los datos ingresados.';
  }

  if (
    codigoLower === '23503' ||
    msgLower.includes('foreign key')
  ) {
    return 'No se puede completar la operación porque hay datos relacionados activos.';
  }

  if (
    msgLower.includes('invalid login credentials') ||
    msgLower.includes('invalid_credentials')
  ) {
    return 'Correo o contraseña incorrectos.';
  }

  if (msgLower.includes('email not confirmed')) {
    return 'Tu correo electrónico todavía no fue confirmado. Revisá tu casilla.';
  }

  if (
    msgLower.includes('user already registered') ||
    msgLower.includes('already been registered') ||
    msgLower.includes('email_exists')
  ) {
    return 'Este correo ya está registrado.';
  }

  if (
    msgLower.includes('password should be at least') ||
    msgLower.includes('weak_password')
  ) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }

  if (
    msgLower.includes('same_password') ||
    msgLower.includes('new password should be different')
  ) {
    return 'La nueva contraseña debe ser distinta a la actual.';
  }

  if (
    msgLower.includes('rate limit') ||
    msgLower.includes('too many requests') ||
    codigoLower === '429'
  ) {
    return 'Demasiados intentos en poco tiempo. Esperá unos instantes e intentá nuevamente.';
  }

  if (
    msgLower.includes('invalid email') ||
    msgLower.includes('unable to validate email')
  ) {
    return 'Ingresá un correo electrónico válido.';
  }

  if (msgLower.includes('user not found')) {
    return 'No encontramos una cuenta asociada a ese correo.';
  }

  if (
    msgLower.includes('failed to fetch') ||
    msgLower.includes('networkerror') ||
    msgLower.includes('network request failed') ||
    msgLower.includes('jwt expired') ||
    msgLower.includes('token is expired') ||
    msgLower.includes('refresh_token_not_found') ||
    msgLower.includes('session_not_found') ||
    msgLower.includes('load failed') ||
    msgLower.includes('aborterror')
  ) {
    return 'Problema de conexión o sesión vencida. Intentá nuevamente.';
  }

  if (
    codigoLower === '23502' ||
    codigoLower === '23514' ||
    codigoLower === '22p02' ||
    msgLower.includes('null value in column') ||
    msgLower.includes('check constraint') ||
    msgLower.includes('invalid input syntax')
  ) {
    return 'Algunos datos ingresados no son válidos o están incompletos.';
  }

  if (
    codigoLower === '42p01' ||
    codigoLower === '42703' ||
    codigoLower === '42883' ||
    codigoLower.startsWith('pgrst') ||
    msgLower.includes('does not exist') ||
    msgLower.includes('could not find the function') ||
    msgLower.includes('schema cache')
  ) {
    return fallback;
  }

  if (INDICADORES_TECNICOS_INGLES.test(mensaje)) {
    return fallback;
  }

  if (mensaje.length > 0 && PALABRAS_ESPANOL.test(mensaje)) {
    return mensaje;
  }

  return fallback;
}
