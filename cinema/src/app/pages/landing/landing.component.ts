import { Component, signal, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CatalogoService } from '../../services/catalogo.service';
import { ToastService } from '../../services/toast.service';
import { MovieCardComponent } from '../../components/movie-card/movie-card.component';
import { NavbarComponent } from '../../components/navbar/navbar.component';

@Component({
  selector: 'app-landing',
  imports: [RouterLink, MovieCardComponent, NavbarComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css'
})
export class LandingComponent implements OnInit {
  readonly authServicio = inject(AuthService);
  readonly catalogoServicio = inject(CatalogoService);
  readonly toastServicio = inject(ToastService);

  readonly cartelAlerta = signal<{ mensaje: string; tipo: 'exito' | 'info' } | null>(null);
  readonly alertasActivas = signal<Set<string>>(new Set<string>());

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.catalogoServicio.cargarCatalogo(),
      this.cargarAlertasUsuario()
    ]);
  }

  async cargarAlertasUsuario(): Promise<void> {
    const usuario = this.authServicio.usuario();
    if (usuario) {
      const ids = await this.catalogoServicio.obtenerAlertasUsuario(usuario.id);
      this.alertasActivas.set(new Set(ids));
    }
  }

  async alternarAlertaEstreno(movieId: string): Promise<void> {
    const usuario = this.authServicio.usuario();
    const pelicula =
      this.catalogoServicio.todasLasPeliculas().find((p) => p.id === movieId) ||
      this.catalogoServicio.proximamente().find((p) => p.id === movieId) ||
      this.catalogoServicio.peliculas().find((p) => p.id === movieId);
    const titulo = pelicula ? pelicula.titulo : 'Película';

    if (!usuario) {
      this.toastServicio.error('Debes iniciar sesión para configurar alertas de estreno.');
      this.cartelAlerta.set({
        tipo: 'info',
        mensaje: 'Debes iniciar sesión para configurar alertas de estreno.'
      });
      return;
    }

    const estaActiva = this.alertasActivas().has(movieId);

    if (estaActiva) {
      const { error } = await this.catalogoServicio.desactivarAlertaEstreno(movieId, usuario.id);
      if (!error) {
        this.alertasActivas.update((set) => {
          const nuevo = new Set(set);
          nuevo.delete(movieId);
          return nuevo;
        });
        const msg = `Alerta desactivada para "${titulo}".`;
        this.toastServicio.info(msg);
        this.cartelAlerta.set({ tipo: 'info', mensaje: msg });
      } else {
        this.toastServicio.error(`Aviso: ${error}`);
      }
    } else {
      const { error } = await this.catalogoServicio.activarAlertaEstreno(movieId, usuario.id);
      if (!error) {
        this.alertasActivas.update((set) => {
          const nuevo = new Set(set);
          nuevo.add(movieId);
          return nuevo;
        });
        const msg = `Alerta activada para "${titulo}". Te notificaremos cuando se abran las funciones.`;
        this.toastServicio.exito(`Alerta activada para ${titulo}.`);
        this.cartelAlerta.set({ tipo: 'exito', mensaje: msg });
      } else {
        this.toastServicio.error(`Aviso: ${error}`);
      }
    }
  }

  cerrarCartelAlerta(): void {
    this.cartelAlerta.set(null);
  }
}
