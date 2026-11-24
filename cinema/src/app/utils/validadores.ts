import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const SOLO_LETRAS_REGEX = /^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]+(?:\s+[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]+)*$/;
export const EMAIL_ESTRICTO_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const CODIGO_CUPON_REGEX = /^[a-zA-Z0-9_-]+$/;
export const URL_HTTP_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

export function textoRequeridoTrimValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined) return { required: true };
    const texto = String(raw).trim();
    return texto.length > 0 ? null : { required: true };
  };
}

export function urlOpcionalValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    return URL_HTTP_REGEX.test(String(raw).trim()) ? null : { urlInvalida: true };
  };
}

export function soloLetrasValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined || raw === '') return null;
    const texto = String(raw).trim();
    if (!texto) {
      return { required: true };
    }
    if (!SOLO_LETRAS_REGEX.test(texto)) {
      return { soloLetras: true };
    }
    return null;
  };
}

export function emailEstrictoValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined || raw === '') return null;
    const texto = String(raw).trim();
    if (!texto) {
      return { required: true };
    }
    if (!EMAIL_ESTRICTO_REGEX.test(texto)) {
      return { emailEstricto: true };
    }
    return null;
  };
}

export function numeroValidoValidator(min: number, max?: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || Number.isNaN(num)) {
      return { numeroInvalido: true };
    }
    if (num < min) {
      return { min: { min, actual: num } };
    }
    if (max !== undefined && num > max) {
      return { max: { max, actual: num } };
    }
    return null;
  };
}

export function fechaNacimientoValidaValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (!raw) return null;
    const str = String(raw).trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!match) {
      return { fechaInvalida: true };
    }
    const anio = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);
    const fecha = new Date(anio, mes - 1, dia);
    if (
      fecha.getFullYear() !== anio ||
      fecha.getMonth() !== mes - 1 ||
      fecha.getDate() !== dia
    ) {
      return { fechaInvalida: true };
    }
    const hoy = new Date();
    hoy.setHours(23, 59, 59, 999);
    if (fecha > hoy) {
      return { fechaFutura: true };
    }
    if (anio < 1900) {
      return { anioMuyAntiguo: true };
    }
    return null;
  };
}

export function fechaNacimientoPartesValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const dia = Number(group.get('dia_nac')?.value);
    const mes = Number(group.get('mes_nac')?.value);
    const anio = Number(group.get('anio_nac')?.value);

    if (!dia || !mes || !anio || Number.isNaN(dia) || Number.isNaN(mes) || Number.isNaN(anio)) {
      return null;
    }

    const fecha = new Date(anio, mes - 1, dia);
    if (
      fecha.getFullYear() !== anio ||
      fecha.getMonth() !== mes - 1 ||
      fecha.getDate() !== dia
    ) {
      return { fechaInexistente: true };
    }

    const hoy = new Date();
    hoy.setHours(23, 59, 59, 999);
    if (fecha > hoy) {
      return { fechaFutura: true };
    }

    if (anio < 1900) {
      return { anioMuyAntiguo: true };
    }

    return null;
  };
}

export function coincidirContrasenasValidator(
  campoContrasena: string,
  campoConfirmar: string
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const c1 = group.get(campoContrasena)?.value;
    const c2 = group.get(campoConfirmar)?.value;
    if (!c1 || !c2) return null;
    return c1 === c2 ? null : { contrasenasNoCoinciden: true };
  };
}

export function preciosFuncionValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const base = Number(group.get('precioBase')?.value);
    const vip = Number(group.get('precioVip')?.value);
    if (!Number.isFinite(base) || !Number.isFinite(vip)) return null;
    if (vip < base) {
      return { vipMenorQueBase: true };
    }
    return null;
  };
}

export function fechaHoraFuturaFuncionValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const fecha = group.get('fecha')?.value;
    const hora = group.get('hora')?.value;
    if (!fecha || !hora) return null;
    const fechaHora = new Date(`${fecha}T${hora}:00`);
    if (isNaN(fechaHora.getTime())) return null;
    if (fechaHora.getTime() <= Date.now()) {
      return { fechaPasada: true };
    }
    return null;
  };
}

export function fechaCoherenteValidator(anioMinimo: number = 1900, anioMaximo: number = 2035): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (!raw) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw).trim());
    if (!match) {
      return { fechaInvalida: true };
    }
    const anio = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);
    const fecha = new Date(anio, mes - 1, dia);
    if (
      fecha.getFullYear() !== anio ||
      fecha.getMonth() !== mes - 1 ||
      fecha.getDate() !== dia
    ) {
      return { fechaInvalida: true };
    }
    if (anio < anioMinimo || anio > anioMaximo) {
      return { rangoFechaInvalido: { min: anioMinimo, max: anioMaximo } };
    }
    return null;
  };
}

export function calcularEdad(fechaNacimiento: string | null | undefined): number | null {
  if (!fechaNacimiento) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaNacimiento.trim());
  const fechaNac = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(fechaNacimiento);

  if (Number.isNaN(fechaNac.getTime())) return null;

  const hoy = new Date();
  let edad = hoy.getFullYear() - fechaNac.getFullYear();
  const mes = hoy.getMonth() - fechaNac.getMonth();
  if (mes < 0 || (mes === 0 && hoy.getDate() < fechaNac.getDate())) {
    edad--;
  }
  return edad >= 0 ? edad : null;
}
