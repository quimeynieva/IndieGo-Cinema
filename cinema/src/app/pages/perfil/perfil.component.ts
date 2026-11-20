import { Component, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { PropuestasPeliculasComponent } from '../../components/propuestas-peliculas/propuestas-peliculas.component';
import {
  soloLetrasValidator,
  fechaNacimientoValidaValidator,
  numeroValidoValidator,
  coincidirContrasenasValidator
} from '../../utils/validadores';

@Component({
  selector: 'app-perfil',
  imports: [ReactiveFormsModule, RouterLink, CurrencyPipe, DatePipe, NavbarComponent, PropuestasPeliculasComponent],
  templateUrl: './perfil.component.html'
})
export class PerfilComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);

  readonly guardandoDatos = signal<boolean>(false);
  readonly cambiandoClave = signal<boolean>(false);
  readonly fechaMaximaHoy = new Date().toISOString().split('T')[0];

  readonly tiposSangre: readonly string[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos: readonly string[] = ['Marrones', 'Azules', 'Verdes', 'Negros', 'Miel', 'Grises'];

  readonly formularioDatos = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, soloLetrasValidator(), Validators.minLength(2), Validators.maxLength(50)]],
    apellido: ['', [Validators.required, soloLetrasValidator(), Validators.minLength(2), Validators.maxLength(50)]],
    fecha_nacimiento: ['', [Validators.required, fechaNacimientoValidaValidator()]],
    sangre: ['O+', [Validators.required]],
    ojos: ['Marrones', [Validators.required]],
    vacaciones_dias: [14, [Validators.required, numeroValidoValidator(0, 365)]]
  });

  readonly formularioPassword = this.fb.nonNullable.group(
    {
      nuevaContrasena: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(100)]],
      confirmarContrasena: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(100)]]
    },
    { validators: [coincidirContrasenasValidator('nuevaContrasena', 'confirmarContrasena')] }
  );

  ngOnInit(): void {
    this.cargarValores();
  }

  cargarValores(): void {
    const p = this.authServicio.perfil();
    const meta = this.authServicio.usuario()?.user_metadata;
    if (p || meta) {
      this.formularioDatos.patchValue({
        nombre: p?.nombre || meta?.['nombre'] || '',
        apellido: p?.apellido || meta?.['apellido'] || '',
        fecha_nacimiento: p?.fecha_nacimiento || meta?.['fecha_nacimiento'] || '',
        sangre: p?.sangre || meta?.['sangre'] || 'O+',
        ojos: p?.ojos || meta?.['ojos'] || 'Marrones',
        vacaciones_dias:
          p?.vacaciones_dias !== undefined
            ? Number(p.vacaciones_dias)
            : meta?.['vacaciones_dias'] !== undefined
              ? Number(meta['vacaciones_dias'])
              : 14
      });
    }
  }

  esDatoInvalido(campo: string): boolean {
    const control = this.formularioDatos.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  obtenerErrorDato(campo: string): string {
    const control = this.formularioDatos.get(campo);
    if (!control || !control.errors) return '';
    if (control.errors['required']) return 'Este campo es obligatorio.';
    if (control.errors['soloLetras']) return 'Solo se permiten letras y espacios.';
    if (control.errors['minlength']) return 'Debe tener al menos 2 caracteres.';
    if (control.errors['maxlength']) return 'No puede superar los 50 caracteres.';
    if (control.errors['fechaFutura']) return 'La fecha de nacimiento no puede ser futura.';
    if (control.errors['anioMuyAntiguo']) return 'El año debe ser igual o posterior a 1900.';
    if (control.errors['fechaInvalida']) return 'Ingresa una fecha válida.';
    if (control.errors['numeroInvalido'] || control.errors['min'] || control.errors['max']) {
      return 'Ingresa un valor entre 0 y 365 días.';
    }
    return 'Dato inválido.';
  }

  esPasswordInvalido(campo: 'nuevaContrasena' | 'confirmarContrasena'): boolean {
    const control = this.formularioPassword.get(campo);
    if (control && control.invalid && control.touched) return true;
    if (
      campo === 'confirmarContrasena' &&
      control?.touched &&
      this.formularioPassword.errors?.['contrasenasNoCoinciden']
    ) {
      return true;
    }
    return false;
  }

  obtenerErrorPassword(campo: 'nuevaContrasena' | 'confirmarContrasena'): string {
    const control = this.formularioPassword.get(campo);
    if (control?.errors?.['required']) return 'Este campo es obligatorio.';
    if (control?.errors?.['minlength']) return 'Debe tener al menos 6 caracteres.';
    if (control?.errors?.['maxlength']) return 'Supera el máximo de 100 caracteres.';
    if (campo === 'confirmarContrasena' && this.formularioPassword.errors?.['contrasenasNoCoinciden']) {
      return 'Las contraseñas ingresadas no coinciden.';
    }
    return '';
  }

  async guardarPerfil(): Promise<void> {
    this.formularioDatos.patchValue({
      nombre: this.formularioDatos.controls.nombre.value.trim(),
      apellido: this.formularioDatos.controls.apellido.value.trim()
    });

    if (this.formularioDatos.invalid) {
      this.formularioDatos.markAllAsTouched();
      this.toastServicio.error('Por favor, corrige los campos marcados antes de guardar.');
      return;
    }

    this.guardandoDatos.set(true);
    const val = this.formularioDatos.getRawValue();

    const { exito, error } = await this.authServicio.actualizarPerfil({
      nombre: val.nombre,
      apellido: val.apellido,
      fecha_nacimiento: val.fecha_nacimiento,
      sangre: val.sangre,
      ojos: val.ojos,
      vacaciones_dias: Number(val.vacaciones_dias)
    });

    this.guardandoDatos.set(false);

    if (exito) {
      this.toastServicio.exito('Datos de perfil actualizados correctamente en el sistema.');
    } else {
      this.toastServicio.error(error ? `Error al guardar: ${error}` : 'No se pudieron actualizar los datos.');
    }
  }

  async cambiarPassword(): Promise<void> {
    if (this.formularioPassword.invalid) {
      this.formularioPassword.markAllAsTouched();
      if (this.formularioPassword.errors?.['contrasenasNoCoinciden']) {
        this.toastServicio.error('Las contraseñas ingresadas no coinciden.');
      } else {
        this.toastServicio.error('La contraseña debe tener al menos 6 caracteres.');
      }
      return;
    }

    const { nuevaContrasena } = this.formularioPassword.getRawValue();
    this.cambiandoClave.set(true);
    const { exito, error } = await this.authServicio.cambiarContrasena(nuevaContrasena);
    this.cambiandoClave.set(false);

    if (exito) {
      this.formularioPassword.reset();
      this.toastServicio.exito('Contraseña actualizada con éxito. Conserva tus nuevas credenciales.');
    } else {
      this.toastServicio.error(error ? `Error: ${error}` : 'No se pudo actualizar la contraseña.');
    }
  }
}
