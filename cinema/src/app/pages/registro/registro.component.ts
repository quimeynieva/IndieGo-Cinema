import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import {
  soloLetrasValidator,
  emailEstrictoValidator,
  numeroValidoValidator,
  fechaNacimientoPartesValidator
} from '../../utils/validadores';

@Component({
  selector: 'app-registro',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registro.component.html'
})
export class RegistroComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authServicio = inject(AuthService);
  private readonly router = inject(Router);

  readonly cargando = signal<boolean>(false);
  readonly mensajeError = signal<string | null>(null);
  readonly registroExitoso = signal<boolean>(false);

  readonly anioMaximo = new Date().getFullYear();
  readonly tiposSangre: readonly string[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos: readonly string[] = ['Marrones', 'Azules', 'Verdes', 'Negros', 'Miel', 'Grises'];

  readonly diasMes: readonly number[] = Array.from({ length: 31 }, (_, i) => i + 1);
  readonly meses: readonly { valor: string; etiqueta: string }[] = [
    { valor: '01', etiqueta: 'Enero' },
    { valor: '02', etiqueta: 'Febrero' },
    { valor: '03', etiqueta: 'Marzo' },
    { valor: '04', etiqueta: 'Abril' },
    { valor: '05', etiqueta: 'Mayo' },
    { valor: '06', etiqueta: 'Junio' },
    { valor: '07', etiqueta: 'Julio' },
    { valor: '08', etiqueta: 'Agosto' },
    { valor: '09', etiqueta: 'Septiembre' },
    { valor: '10', etiqueta: 'Octubre' },
    { valor: '11', etiqueta: 'Noviembre' },
    { valor: '12', etiqueta: 'Diciembre' }
  ];

  readonly formularioRegistro = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, emailEstrictoValidator(), Validators.maxLength(100)]],
      contrasena: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(100)]],
      nombre: ['', [Validators.required, soloLetrasValidator(), Validators.minLength(2), Validators.maxLength(50)]],
      apellido: ['', [Validators.required, soloLetrasValidator(), Validators.minLength(2), Validators.maxLength(50)]],
      dia_nac: [15, [Validators.required, numeroValidoValidator(1, 31)]],
      mes_nac: ['06', [Validators.required]],
      anio_nac: [1995, [Validators.required, numeroValidoValidator(1900, this.anioMaximo)]],
      sangre: ['O+', [Validators.required]],
      ojos: ['Marrones', [Validators.required]],
      vacaciones_dias: [14, [Validators.required, numeroValidoValidator(0, 365)]]
    },
    { validators: [fechaNacimientoPartesValidator()] }
  );

  esInvalido(campo: string): boolean {
    const control = this.formularioRegistro.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  fechaNacimientoInvalida(): boolean {
    const errores = this.formularioRegistro.errors;
    const tocado =
      this.formularioRegistro.controls.dia_nac.touched ||
      this.formularioRegistro.controls.mes_nac.touched ||
      this.formularioRegistro.controls.anio_nac.touched;
    return !!(
      tocado &&
      errores &&
      (errores['fechaInexistente'] || errores['fechaFutura'] || errores['anioMuyAntiguo'])
    );
  }

  obtenerErrorFechaNacimiento(): string {
    const errores = this.formularioRegistro.errors;
    if (!errores) return '';
    if (errores['fechaInexistente']) return 'La fecha seleccionada no existe en el calendario (ej. 30 de febrero).';
    if (errores['fechaFutura']) return 'La fecha de nacimiento no puede ser futura.';
    if (errores['anioMuyAntiguo']) return 'El año de nacimiento debe ser igual o posterior a 1900.';
    return 'Fecha de nacimiento inválida.';
  }

  obtenerMensajeError(campo: string): string {
    const control = this.formularioRegistro.get(campo);
    if (!control || !control.errors) return '';

    if (control.errors['required']) {
      return 'Este campo es obligatorio.';
    }
    if (control.errors['soloLetras']) {
      return 'Solo se permiten letras y espacios (sin números ni símbolos).';
    }
    if (campo === 'email' && (control.errors['emailEstricto'] || control.errors['email'])) {
      return 'Ingresa un correo electrónico válido (ej: usuario@dominio.com).';
    }
    if (campo === 'contrasena' && control.errors['minlength']) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (control.errors['minlength']) {
      return 'Debe tener al menos 2 caracteres.';
    }
    if (control.errors['maxlength']) {
      const limite = control.errors['maxlength'].requiredLength;
      return `No puede superar los ${limite} caracteres.`;
    }
    if (control.errors['numeroInvalido']) {
      return 'Ingresa un valor numérico válido.';
    }
    if (campo === 'vacaciones_dias' && (control.errors['min'] || control.errors['max'])) {
      return 'Debe ser un número entre 0 y 365 días.';
    }
    if (campo === 'anio_nac' && (control.errors['min'] || control.errors['max'])) {
      return `Ingresa un año válido (1900 - ${this.anioMaximo}).`;
    }
    return 'Dato inválido.';
  }

  async onSubmit(): Promise<void> {
    this.formularioRegistro.patchValue({
      email: this.formularioRegistro.controls.email.value.trim(),
      nombre: this.formularioRegistro.controls.nombre.value.trim(),
      apellido: this.formularioRegistro.controls.apellido.value.trim()
    });

    if (this.formularioRegistro.invalid) {
      this.formularioRegistro.markAllAsTouched();
      this.mensajeError.set('Por favor, corrige los campos marcados en rojo antes de continuar.');
      return;
    }

    this.cargando.set(true);
    this.mensajeError.set(null);

    const val = this.formularioRegistro.getRawValue();
    const diaFormateado = String(val.dia_nac).padStart(2, '0');
    const fechaCompleta = `${val.anio_nac}-${val.mes_nac}-${diaFormateado}`;

    const { usuario, error } = await this.authServicio.registrarUsuario({
      email: val.email,
      contrasena: val.contrasena,
      nombre: val.nombre,
      apellido: val.apellido,
      fecha_nacimiento: fechaCompleta,
      sangre: val.sangre,
      ojos: val.ojos,
      vacaciones_dias: Number(val.vacaciones_dias)
    });

    this.cargando.set(false);

    if (error) {
      this.mensajeError.set(this.traducirError(error));
      return;
    }

    if (usuario) {
      this.registroExitoso.set(true);
      setTimeout(async () => {
        await this.router.navigate(['/']);
      }, 2000);
    }
  }

  private traducirError(error: string): string {
    const errorMin = error.toLowerCase();
    if (
      errorMin.includes('already') ||
      errorMin.includes('registrado') ||
      errorMin.includes('user already registered') ||
      errorMin.includes('email already')
    ) {
      return 'El correo electrónico ya se encuentra registrado en el sistema. Por favor, inicia sesión o utiliza otro correo.';
    }
    if (errorMin.includes('password should be at least') || errorMin.includes('caracteres')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    return `Error al registrar: ${error}`;
  }
}
