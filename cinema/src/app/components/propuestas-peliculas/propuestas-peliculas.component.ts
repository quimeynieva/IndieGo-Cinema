import { Component, inject, signal, computed, effect } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { PropuestasService } from '../../services/propuestas.service';
import { ToastService } from '../../services/toast.service';
import { textoRequeridoTrimValidator } from '../../utils/validadores';

@Component({
  selector: 'app-propuestas-peliculas',
  imports: [ReactiveFormsModule, RouterLink, DatePipe],
  templateUrl: './propuestas-peliculas.component.html'
})
export class PropuestasPeliculasComponent {
  private readonly fb = inject(FormBuilder);
  readonly authServicio = inject(AuthService);
  readonly propuestasServicio = inject(PropuestasService);
  private readonly toastServicio = inject(ToastService);

  readonly enviando = signal<boolean>(false);

  readonly propuestaPendiente = computed(() =>
    this.propuestasServicio.misPropuestas().find((p) => p.estado === 'pendiente') ?? null
  );

  readonly historialResueltas = computed(() =>
    this.propuestasServicio.misPropuestas().filter((p) => p.estado !== 'pendiente')
  );

  readonly formularioPropuesta = this.fb.nonNullable.group({
    titulo: ['', [textoRequeridoTrimValidator(), Validators.minLength(2), Validators.maxLength(100)]],
    descripcion: ['', [textoRequeridoTrimValidator(), Validators.minLength(10), Validators.maxLength(500)]],
    motivo: ['', [textoRequeridoTrimValidator(), Validators.minLength(10), Validators.maxLength(400)]]
  });

  constructor() {
    effect(() => {
      const usuario = this.authServicio.usuario();
      if (usuario) {
        void this.propuestasServicio.cargarMisPropuestas(usuario.id);
      } else {
        this.propuestasServicio.misPropuestas.set([]);
      }
    });
  }

  esCampoInvalido(campo: 'titulo' | 'descripcion' | 'motivo'): boolean {
    const control = this.formularioPropuesta.controls[campo];
    return !!(control && control.invalid && control.touched);
  }

  obtenerError(campo: 'titulo' | 'descripcion' | 'motivo'): string {
    const control = this.formularioPropuesta.controls[campo];
    if (!control || !control.errors) return '';
    if (control.errors['required']) return 'Este campo es obligatorio.';
    if (control.errors['minlength']) {
      return `Debe tener al menos ${control.errors['minlength'].requiredLength} caracteres.`;
    }
    if (control.errors['maxlength']) {
      return `No puede superar los ${control.errors['maxlength'].requiredLength} caracteres.`;
    }
    return 'Dato inválido.';
  }

  async enviarPropuesta(): Promise<void> {
    const usuario = this.authServicio.usuario();
    if (!usuario) {
      this.toastServicio.error('Debes iniciar sesión para proponer una película.');
      return;
    }

    if (this.propuestaPendiente()) {
      this.toastServicio.info('Ya tienes una propuesta pendiente de revisión.');
      return;
    }

    this.formularioPropuesta.patchValue({
      titulo: this.formularioPropuesta.controls.titulo.value.trim(),
      descripcion: this.formularioPropuesta.controls.descripcion.value.trim(),
      motivo: this.formularioPropuesta.controls.motivo.value.trim()
    });

    if (this.formularioPropuesta.invalid) {
      this.formularioPropuesta.markAllAsTouched();
      this.toastServicio.error('Revisa los campos obligatorios antes de enviar tu propuesta.');
      return;
    }

    this.enviando.set(true);
    const val = this.formularioPropuesta.getRawValue();
    const perfil = this.authServicio.perfil();
    const clienteNombre = perfil
      ? `${perfil.nombre || ''} ${perfil.apellido || ''}`.trim() || usuario.email || 'Socio IndieGo'
      : usuario.email || 'Socio IndieGo';

    const res = await this.propuestasServicio.crearPropuesta(usuario.id, val, clienteNombre);
    this.enviando.set(false);

    if (res.exito) {
      this.formularioPropuesta.reset({ titulo: '', descripcion: '', motivo: '' });
      this.toastServicio.exito('Tu propuesta fue enviada al equipo de curaduría de IndieGo.');
    } else {
      this.toastServicio.error(res.error || 'No se pudo enviar la propuesta.');
    }
  }
}
