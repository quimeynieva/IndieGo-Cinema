import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CatalogoService } from '../../services/catalogo.service';
import { AuthService } from '../../services/auth.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { ToastService } from '../../services/toast.service';
import { MovieCardComponent } from '../../components/movie-card/movie-card.component';
import { Pelicula } from '../../models/pelicula.model';

const quitarTildes = (texto: string): string =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

@Component({
  selector: 'app-catalogo',
  imports: [RouterLink, FormsModule, MovieCardComponent],
  templateUrl: './catalogo.component.html'
})
export class CatalogoComponent implements OnInit {
  readonly catalogoServicio = inject(CatalogoService);
  readonly authServicio = inject(AuthService);
  readonly carritoServicio = inject(CandyCarritoService);
  readonly toastServicio = inject(ToastService);

  readonly busquedaTexto = signal<string>('');
  readonly generosSeleccionados = signal<string[]>([]);
  readonly categoriaSeleccionada = signal<'todas' | 'cartelera' | 'preventa' | 'proximamente'>('todas');
  readonly mensajeAlerta = signal<string | null>(null);
  readonly alertasActivas = signal<Set<string>>(new Set<string>());

  readonly listaCategorias = [
    { id: 'todas', label: 'Todas las Películas' },
    { id: 'cartelera', label: 'Cartelera (1 a 6 Días)' },
    { id: 'preventa', label: 'Preventas (8 Días a 1 Mes)' },
    { id: 'proximamente', label: 'Próximamente (> 1 Mes)' }
  ] as const;

  readonly listaGeneros: readonly string[] = [
    'Sci-Fi',
    'Terror',
    'Crimen',
    'Drama',
    'Aventura',
    'Comedia',
    'Animación',
    'Misterio',
    'Neo-Noir',
    'Thriller'
  ];

  readonly peliculasFiltradas = computed<Pelicula[]>(() => {
    const textoNormalizado = quitarTildes(this.busquedaTexto().trim());
    const generosActivos = this.generosSeleccionados();
    const cat = this.categoriaSeleccionada();

    let peliculasBase: Pelicula[] = [];
    if (cat === 'cartelera') {
      peliculasBase = this.catalogoServicio.peliculas();
    } else if (cat === 'preventa') {
      peliculasBase = this.catalogoServicio.preventas();
    } else if (cat === 'proximamente') {
      peliculasBase = this.catalogoServicio.proximamente();
    } else {
      peliculasBase = this.catalogoServicio.todasLasPeliculas();
    }

    return peliculasBase.filter((pelicula) => {
      const tituloNorm = quitarTildes(pelicula.titulo);
      const sinopsisNorm = pelicula.sinopsis ? quitarTildes(pelicula.sinopsis) : '';

      const coincideTexto =
        !textoNormalizado ||
        tituloNorm.includes(textoNormalizado) ||
        sinopsisNorm.includes(textoNormalizado);

      const coincideGenero =
        generosActivos.length === 0 ||
        generosActivos.some((g) =>
          pelicula.generos.some((pg) => pg.toLowerCase() === g.toLowerCase())
        );

      return coincideTexto && coincideGenero;
    });
  });

  async ngOnInit(): Promise<void> {
    const usuario = this.authServicio.usuario();
    if (usuario) {
      const ids = await this.catalogoServicio.obtenerAlertasUsuario(usuario.id);
      this.alertasActivas.set(new Set(ids));
    }
  }

  toggleGenero(genero: string): void {
    this.generosSeleccionados.update((actuales) => {
      if (actuales.includes(genero)) {
        return actuales.filter((g) => g !== genero);
      }
      return [...actuales, genero];
    });
  }

  esGeneroActivo(genero: string): boolean {
    return this.generosSeleccionados().includes(genero);
  }

  cambiarCategoria(cat: 'todas' | 'cartelera' | 'preventa' | 'proximamente'): void {
    this.categoriaSeleccionada.set(cat);
  }

  limpiarFiltros(): void {
    this.busquedaTexto.set('');
    this.generosSeleccionados.set([]);
    this.categoriaSeleccionada.set('todas');
  }

  async alternarAlerta(movieId: string): Promise<void> {
    const usuario = this.authServicio.usuario();
    const pelicula =
      this.catalogoServicio.todasLasPeliculas().find((p) => p.id === movieId) ||
      this.catalogoServicio.proximamente().find((p) => p.id === movieId);
    const titulo = pelicula ? pelicula.titulo : 'este estreno';

    if (!usuario) {
      this.toastServicio.error('Debes ingresar para activar alertas');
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
        this.toastServicio.info(`Alerta desactivada para ${titulo}`);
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
        this.toastServicio.exito(`Alerta activada para ${titulo}`);
      } else {
        this.toastServicio.error(`Aviso: ${error}`);
      }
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
