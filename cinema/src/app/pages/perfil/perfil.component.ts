import { Component, inject, signal, OnInit } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';

@Component({
  selector: 'app-perfil',
  imports: [ReactiveFormsModule, RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './perfil.component.html'
})
export class PerfilComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);
  readonly carritoServicio = inject(CandyCarritoService);

  readonly cargandoDatos = signal<boolean>(false);
  readonly guardandoDatos = signal<boolean>(false);
  readonly cambiandoClave = signal<boolean>(false);

  readonly tiposSangre: readonly string[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos: readonly string[] = ['Marrones', 'Azules', 'Verdes', 'Negros', 'Miel', 'Grises'];

  readonly formularioDatos = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    apellido: ['', [Validators.required, Validators.minLength(2)]],
    fecha_nacimiento: ['', [Validators.required]],
    sangre: ['O+', [Validators.required]],
    ojos: ['Marrones', [Validators.required]],
    vacaciones_dias: [14, [Validators.required, Validators.min(0)]]
  });

  readonly formularioPassword = this.fb.nonNullable.group({
    nuevaContrasena: ['', [Validators.required, Validators.minLength(6)]],
    confirmarContrasena: ['', [Validators.required, Validators.minLength(6)]]
  });

  async ngOnInit(): Promise<void> {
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
        vacaciones_dias: p?.vacaciones_dias !== undefined ? Number(p.vacaciones_dias) : (meta?.['vacaciones_dias'] !== undefined ? Number(meta['vacaciones_dias']) : 14)
      });
    }
  }

  async guardarPerfil(): Promise<void> {
    if (this.formularioDatos.invalid) {
      this.formularioDatos.markAllAsTouched();
      this.toastServicio.error('Por favor, completa correctamente todos los campos obligatorios.');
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
      this.toastServicio.error('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    const { nuevaContrasena, confirmarContrasena } = this.formularioPassword.getRawValue();
    if (nuevaContrasena !== confirmarContrasena) {
      this.toastServicio.error('Las contraseñas ingresadas no coinciden.');
      return;
    }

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

  readonly menuMovilAbierto = signal<boolean>(false);

  alternarMenuMovil(): void {
    this.menuMovilAbierto.update((v) => !v);
  }

  cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  async logout(): Promise<void> {
    this.menuMovilAbierto.set(false);
    await this.authServicio.cerrarSesion();
  }
}

