import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService, CUENTAS_DEMO, CuentaDemoConfig } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { emailEstrictoValidator } from '../../utils/validadores';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html'
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authServicio = inject(AuthService);
  private readonly toastServicio = inject(ToastService);
  private readonly router = inject(Router);
  private readonly rutaActiva = inject(ActivatedRoute);

  readonly cuentasDemo = CUENTAS_DEMO;

  readonly cargando = signal<boolean>(false);
  readonly rolCargandoDemo = signal<string | null>(null);
  readonly mensajeError = signal<string | null>(null);

  readonly modalRecuperarAbierto = signal<boolean>(false);
  readonly cargandoRecuperar = signal<boolean>(false);
  readonly mensajeRecuperar = signal<{ texto: string; error: boolean } | null>(null);

  readonly formularioLogin = this.fb.nonNullable.group({
    email: ['', [Validators.required, emailEstrictoValidator(), Validators.maxLength(100)]],
    contrasena: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(100)]]
  });

  readonly formularioRecuperar = this.fb.nonNullable.group({
    emailRecuperar: ['', [Validators.required, emailEstrictoValidator(), Validators.maxLength(100)]]
  });

  esInvalido(campo: 'email' | 'contrasena'): boolean {
    const control = this.formularioLogin.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  esInvalidoRecuperar(): boolean {
    const control = this.formularioRecuperar.get('emailRecuperar');
    return !!(control && control.invalid && control.touched);
  }

  obtenerMensajeError(campo: 'email' | 'contrasena'): string {
    const control = this.formularioLogin.get(campo);
    if (!control || !control.errors) return '';

    if (control.errors['required']) {
      return 'Este campo es obligatorio.';
    }
    if (campo === 'email' && (control.errors['emailEstricto'] || control.errors['email'])) {
      return 'Ingresa un correo electrónico válido (ej: usuario@dominio.com).';
    }
    if (campo === 'contrasena' && control.errors['minlength']) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (control.errors['maxlength']) {
      return 'Supera la longitud máxima permitida (100 caracteres).';
    }
    return 'Dato inválido.';
  }

  obtenerErrorRecuperar(): string {
    const control = this.formularioRecuperar.get('emailRecuperar');
    if (!control || !control.errors) return '';
    if (control.errors['required']) return 'Ingresa tu correo electrónico registrado.';
    if (control.errors['emailEstricto'] || control.errors['email']) {
      return 'El formato del correo electrónico no es válido.';
    }
    return 'Correo inválido.';
  }

  async onSubmit(): Promise<void> {
    const emailLimpio = this.formularioLogin.controls.email.value.trim();
    this.formularioLogin.controls.email.setValue(emailLimpio);

    if (this.formularioLogin.invalid) {
      this.formularioLogin.markAllAsTouched();
      this.mensajeError.set('Por favor, completa correctamente todos los campos obligatorios.');
      return;
    }

    this.cargando.set(true);
    this.mensajeError.set(null);

    const { email, contrasena } = this.formularioLogin.getRawValue();
    const { usuario, error } = await this.authServicio.iniciarSesion({ email, contrasena });

    this.cargando.set(false);

    if (error) {
      this.mensajeError.set(this.traducirError(error));
      return;
    }

    if (usuario) {
      const rutaRedireccion = this.rutaActiva.snapshot.queryParams['redirigir'] || '/';
      await this.router.navigateByUrl(rutaRedireccion);
    }
  }

  async accesoRapido(cuenta: CuentaDemoConfig): Promise<void> {
    if (this.cargando() || this.rolCargandoDemo()) return;

    this.mensajeError.set(null);
    this.formularioLogin.patchValue({
      email: cuenta.email,
      contrasena: cuenta.contrasena
    });
    this.formularioLogin.markAsPristine();

    this.rolCargandoDemo.set(cuenta.rol);
    this.cargando.set(true);

    const { usuario, modoLocal, error } = await this.authServicio.iniciarSesionDemoRapido(cuenta);

    this.cargando.set(false);
    this.rolCargandoDemo.set(null);

    if (error || !usuario) {
      this.mensajeError.set(this.traducirError(error || 'No se pudo iniciar la sesión rápida.'));
      return;
    }

    if (modoLocal) {
      this.toastServicio.info(
        `Acceso rápido activado como ${cuenta.etiqueta} (${cuenta.email}).`
      );
    } else {
      this.toastServicio.exito(`Sesión iniciada como ${cuenta.etiqueta}.`);
    }

    const redirigir = this.rutaActiva.snapshot.queryParams['redirigir'];
    await this.router.navigateByUrl(redirigir || cuenta.rutaDestino);
  }

  abrirModalRecuperar(): void {
    this.modalRecuperarAbierto.set(true);
    this.mensajeRecuperar.set(null);
    const emailActual = this.formularioLogin.get('email')?.value?.trim();
    if (emailActual) {
      this.formularioRecuperar.patchValue({ emailRecuperar: emailActual });
    }
  }

  cerrarModalRecuperar(): void {
    this.modalRecuperarAbierto.set(false);
    this.mensajeRecuperar.set(null);
  }

  async enviarRecuperacion(): Promise<void> {
    const emailLimpio = this.formularioRecuperar.controls.emailRecuperar.value.trim();
    this.formularioRecuperar.controls.emailRecuperar.setValue(emailLimpio);

    if (this.formularioRecuperar.invalid) {
      this.formularioRecuperar.markAllAsTouched();
      return;
    }

    this.cargandoRecuperar.set(true);
    this.mensajeRecuperar.set(null);

    const email = this.formularioRecuperar.getRawValue().emailRecuperar;
    const { exito, error } = await this.authServicio.recuperarContrasena(email);
    this.cargandoRecuperar.set(false);

    if (exito) {
      this.mensajeRecuperar.set({
        texto: 'Se ha enviado un correo con las instrucciones para restablecer tu contraseña. Revisa tu bandeja de entrada o spam.',
        error: false
      });
    } else {
      this.mensajeRecuperar.set({
        texto: error ? `Error: ${error}` : 'No se pudo procesar la solicitud en este momento.',
        error: true
      });
    }
  }

  private traducirError(error: string): string {
    const errorMin = error.toLowerCase();
    if (errorMin.includes('invalid login credentials')) {
      return 'Correo electrónico o contraseña incorrectos.';
    }
    if (errorMin.includes('email not confirmed')) {
      return 'Tu cuenta aún no ha sido confirmada. Revisa tu casilla de correo.';
    }
    return `Error al iniciar sesión: ${error}`;
  }
}
