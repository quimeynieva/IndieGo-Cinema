import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CatalogoService } from '../../services/catalogo.service';
import { AuthService } from '../../services/auth.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { ToastService } from '../../services/toast.service';
import { Pelicula } from '../../models/pelicula.model';
import { FuncionCine, ResenaPelicula } from '../../models/funcion.model';
import { DuracionPipe } from '../../pipes/duracion.pipe';

@Component({
  selector: 'app-detalle-pelicula',
  imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe, DuracionPipe],
  templateUrl: './detalle-pelicula.component.html'
})
export class DetallePeliculaComponent implements OnInit {
  private readonly rutaActiva = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly catalogoServicio = inject(CatalogoService);
  readonly authServicio = inject(AuthService);
  readonly carritoServicio = inject(CandyCarritoService);
  readonly toastServicio = inject(ToastService);

  readonly pelicula = signal<Pelicula | null>(null);
  readonly funciones = signal<FuncionCine[]>([]);
  readonly resenas = signal<ResenaPelicula[]>([]);
  readonly cargando = signal<boolean>(true);
  readonly alertaActiva = signal<boolean>(false);

  readonly fechaSeleccionada = signal<string>('todas');

  readonly puntuacionesDisponibles: readonly number[] = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
  readonly nuevaPuntuacion = signal<number>(4.5);
  readonly nuevoComentario = signal<string>('');
  readonly enviandoResena = signal<boolean>(false);
  readonly mensajeResena = signal<string | null>(null);

  readonly fechasDisponibles = computed<string[]>(() => {
    const listado = this.funciones();
    const fechas = listado.map((f) => f.fecha_hora_inicio.split('T')[0]);
    return Array.from(new Set(fechas));
  });

  readonly funcionesFiltradas = computed<FuncionCine[]>(() => {
    const fecha = this.fechaSeleccionada();
    const todas = this.funciones();

    if (fecha === 'todas') {
      return todas;
    }
    return todas.filter((f) => f.fecha_hora_inicio.startsWith(fecha));
  });

  readonly promedioEstrellas = computed<number>(() => {
    const lista = this.resenas();
    if (lista.length === 0) return this.pelicula()?.promedio_resenas ?? 5.0;
    const suma = lista.reduce((acc, r) => acc + r.puntuacion, 0);
    return Math.round((suma / lista.length) * 10) / 10;
  });

  async ngOnInit(): Promise<void> {
    const id = this.rutaActiva.snapshot.paramMap.get('id');
    if (!id) {
      await this.router.navigate(['/']);
      return;
    }

    await this.cargarDetalle(id);
  }

  async cargarDetalle(id: string): Promise<void> {
    this.cargando.set(true);

    const [peliculaObtenida, funcionesObtenidas, resenasObtenidas] = await Promise.all([
      this.catalogoServicio.obtenerPeliculaPorId(id),
      this.catalogoServicio.obtenerFuncionesPorPelicula(id),
      this.catalogoServicio.obtenerResenasPorPelicula(id)
    ]);

    this.pelicula.set(peliculaObtenida);
    this.funciones.set(funcionesObtenidas);
    this.resenas.set(resenasObtenidas);

    const usuario = this.authServicio.usuario();
    if (usuario && peliculaObtenida) {
      const alertas = await this.catalogoServicio.obtenerAlertasUsuario(usuario.id);
      this.alertaActiva.set(alertas.includes(peliculaObtenida.id));
    }

    this.cargando.set(false);
  }

  async alternarAlerta(): Promise<void> {
    const usuario = this.authServicio.usuario();
    const peli = this.pelicula();
    if (!peli) return;

    if (!usuario) {
      this.toastServicio.error('Debes ingresar para activar alertas');
      return;
    }

    if (this.alertaActiva()) {
      const { error } = await this.catalogoServicio.desactivarAlertaEstreno(peli.id, usuario.id);
      if (!error) {
        this.alertaActiva.set(false);
        this.toastServicio.info(`Alerta desactivada para ${peli.titulo}`);
      } else {
        this.toastServicio.error(`Aviso: ${error}`);
      }
    } else {
      const { error } = await this.catalogoServicio.activarAlertaEstreno(peli.id, usuario.id);
      if (!error) {
        this.alertaActiva.set(true);
        this.toastServicio.exito(`Alerta activada para ${peli.titulo}`);
      } else {
        this.toastServicio.error(`Aviso: ${error}`);
      }
    }
  }

  seleccionarFecha(fecha: string): void {
    this.fechaSeleccionada.set(fecha);
  }

  fijarPuntuacion(valor: number): void {
    this.nuevaPuntuacion.set(valor);
  }

  async enviarResena(): Promise<void> {
    const usuario = this.authServicio.usuario();
    const peliculaActual = this.pelicula();
    const comentario = this.nuevoComentario().trim();

    if (!usuario) {
      this.mensajeResena.set('Debes iniciar sesión para publicar una reseña.');
      return;
    }

    if (!peliculaActual) return;

    if (!comentario) {
      this.mensajeResena.set('Por favor, escribe un comentario para tu reseña.');
      return;
    }

    this.enviandoResena.set(true);
    this.mensajeResena.set(null);

    const { error } = await this.catalogoServicio.agregarResena(
      peliculaActual.id,
      usuario.id,
      this.nuevaPuntuacion(),
      comentario
    );

    this.enviandoResena.set(false);

    if (error) {
      this.mensajeResena.set(`Error: ${error}`);
    } else {
      this.mensajeResena.set('¡Tu reseña se ha publicado con éxito!');
      this.nuevoComentario.set('');
      const nuevasResenas = await this.catalogoServicio.obtenerResenasPorPelicula(peliculaActual.id);
      this.resenas.set(nuevasResenas);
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
