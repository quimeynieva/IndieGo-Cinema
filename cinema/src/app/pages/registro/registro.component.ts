import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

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

  readonly formularioRegistro = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    contrasena: ['', [Validators.required, Validators.minLength(6)]],
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    apellido: ['', [Validators.required, Validators.minLength(2)]],
    dia_nac: [15, [Validators.required, Validators.min(1), Validators.max(31)]],
    mes_nac: ['06', [Validators.required]],
    anio_nac: [1995, [Validators.required, Validators.min(1920), Validators.max(2025)]],
    sangre: ['O+', [Validators.required]],
    ojos: ['Marrones', [Validators.required]],
    vacaciones_dias: [14, [Validators.required, Validators.min(0)]]
  });

  esInvalido(campo: string): boolean {
    const control = this.formularioRegistro.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  obtenerMensajeError(campo: string): string {
    const control = this.formularioRegistro.get(campo);
    if (!control || !control.errors) return '';

    if (control.errors['required']) {
      return 'Este campo es requerido';
    }
    if (campo === 'email' && control.errors['email']) {
      return 'El email no es válido';
    }
    if (campo === 'contrasena' && control.errors['minlength']) {
      return 'La contraseña debe tener al menos 6 caracteres';
    }
    if (control.errors['minlength']) {
      return 'Debe tener al menos 2 caracteres';
    }
    if (campo === 'vacaciones_dias' && control.errors['min']) {
      return 'Debe ser igual o mayor a 0';
    }
    if (campo === 'anio_nac' && (control.errors['min'] || control.errors['max'])) {
      return 'Ingrese un año válido (1920 - 2025)';
    }
    return 'Dato inválido';
  }

  async onSubmit(): Promise<void> {
    if (this.formularioRegistro.invalid) {
      this.formularioRegistro.markAllAsTouched();
      this.mensajeError.set('Por favor, completa correctamente todos los campos obligatorios antes de continuar.');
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
      vacaciones_dias: val.vacaciones_dias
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
