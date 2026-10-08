import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html'
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authServicio = inject(AuthService);
  private readonly router = inject(Router);
  private readonly rutaActiva = inject(ActivatedRoute);

  readonly cargando = signal<boolean>(false);
  readonly mensajeError = signal<string | null>(null);

  readonly formularioLogin = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    contrasena: ['', [Validators.required, Validators.minLength(6)]]
  });

  esInvalido(campo: 'email' | 'contrasena'): boolean {
    const control = this.formularioLogin.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  obtenerMensajeError(campo: 'email' | 'contrasena'): string {
    const control = this.formularioLogin.get(campo);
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
    return 'Dato inválido';
  }

  async onSubmit(): Promise<void> {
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

  private traducirError(error: string): string {
    if (error.includes('Invalid login credentials')) {
      return 'Credenciales inválidas. Verifica tu correo y contraseña.';
    }
    if (error.includes('Email not confirmed')) {
      return 'El correo aún no ha sido confirmado.';
    }
    return `Error: ${error}`;
  }
}
