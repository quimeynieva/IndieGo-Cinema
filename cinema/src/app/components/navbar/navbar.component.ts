import { Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { NotificacionesService } from '../../services/notificaciones.service';
import { ToastService } from '../../services/toast.service';
import { NotificacionUsuario } from '../../models/funcion.model';

export type SeccionNavbar =
  | 'cartelera'
  | 'catalogo'
  | 'candy'
  | 'promociones'
  | 'perfil'
  | 'mis-entradas'
  | 'admin'
  | 'otra';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, DatePipe],
  templateUrl: './navbar.component.html'
})
export class NavbarComponent {
  readonly authServicio = inject(AuthService);
  readonly carritoServicio = inject(CandyCarritoService);
  readonly notificacionesServicio = inject(NotificacionesService);
  private readonly toastServicio = inject(ToastService);
  private readonly router = inject(Router);

  readonly seccionActiva = input<SeccionNavbar>('otra');
  readonly rutaVolver = input<string | null>(null);
  readonly textoVolver = input<string>('Inicio');
  readonly tituloSeccion = input<string | null>(null);
  readonly badgeSeccion = input<string | null>(null);
  readonly ocultarEnImpresion = input<boolean>(false);
  readonly mostrarTicket = input<boolean>(true);
  readonly mostrarBordeCinta = input<boolean>(true);

  readonly menuMovilAbierto = signal<boolean>(false);
  readonly panelNotificacionesAbierto = signal<boolean>(false);

  readonly enlacesPrincipales: readonly { id: SeccionNavbar; label: string; ruta: string }[] = [
    { id: 'cartelera', label: 'Cartelera', ruta: '/' },
    { id: 'catalogo', label: 'Catálogo', ruta: '/catalogo' },
    { id: 'candy', label: 'Candy Bar', ruta: '/checkout/candy' },
    { id: 'promociones', label: 'Promociones', ruta: '/promociones' }
  ];

  alternarMenuMovil(): void {
    this.panelNotificacionesAbierto.set(false);
    this.menuMovilAbierto.update((v) => !v);
  }

  cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  alternarPanelNotificaciones(): void {
    this.menuMovilAbierto.set(false);
    this.panelNotificacionesAbierto.update((v) => !v);
  }

  cerrarPanelNotificaciones(): void {
    this.panelNotificacionesAbierto.set(false);
  }

  async activarPushNavegador(): Promise<void> {
    const res = await this.notificacionesServicio.solicitarPermisoPush();
    if (res === 'granted') {
      this.toastServicio.exito('Notificaciones del navegador activadas correctamente.');
    } else if (res === 'denied') {
      this.toastServicio.info('Permiso bloqueado en el navegador. Puedes habilitarlo desde los ajustes del sitio.');
    }
  }

  async abrirAccionNotificacion(notif: NotificacionUsuario): Promise<void> {
    await this.notificacionesServicio.marcarComoLeida(notif.id);
    this.panelNotificacionesAbierto.set(false);

    if (notif.tipo === 'lista_espera' && notif.metadata?.function_id) {
      await this.router.navigate(['/funcion', notif.metadata.function_id, 'butacas']);
      return;
    }

    if (notif.tipo === 'funcion_cancelada' && notif.metadata?.movie_id) {
      await this.router.navigate(['/pelicula', notif.metadata.movie_id]);
      return;
    }

    await this.router.navigate(['/perfil']);
  }

  async logout(): Promise<void> {
    this.menuMovilAbierto.set(false);
    this.panelNotificacionesAbierto.set(false);
    await this.authServicio.cerrarSesion();
    await this.router.navigate(['/']);
  }
}
