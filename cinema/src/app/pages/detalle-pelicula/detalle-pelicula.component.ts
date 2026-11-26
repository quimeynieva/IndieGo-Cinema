import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogoService } from '../../services/catalogo.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { ListaEsperaService } from '../../services/lista-espera.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { Pelicula } from '../../models/pelicula.model';
import { DisponibilidadFuncion, FuncionCine, ItemListaEspera, ResenaPelicula } from '../../models/funcion.model';
import { DuracionPipe } from '../../pipes/duracion.pipe';
import { textoRequeridoTrimValidator } from '../../utils/validadores';

const ETIQUETAS_ESTRELLAS: Record<number, string> = {
  1: '1 · Mala',
  2: '2 · Regular',
  3: '3 · Buena',
  4: '4 · Muy buena',
  5: '5 · Excelente'
};

@Component({
  selector: 'app-detalle-pelicula',
  imports: [RouterLink, ReactiveFormsModule, CurrencyPipe, DatePipe, DuracionPipe, NavbarComponent],
  templateUrl: './detalle-pelicula.component.html'
})
export class DetallePeliculaComponent implements OnInit {
  private readonly rutaActiva = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  readonly catalogoServicio = inject(CatalogoService);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);
  readonly listaEsperaServicio = inject(ListaEsperaService);

  readonly pelicula = signal<Pelicula | null>(null);
  readonly funciones = signal<FuncionCine[]>([]);
  readonly resenas = signal<ResenaPelicula[]>([]);
  readonly cargando = signal<boolean>(true);
  readonly alertaActiva = signal<boolean>(false);
  readonly disponibilidadMap = signal<Map<string, DisponibilidadFuncion>>(new Map());
  readonly anotandoFuncionId = signal<string | null>(null);

  readonly fechaSeleccionada = signal<string>('todas');

  readonly estrellasDisponibles: readonly number[] = [1, 2, 3, 4, 5];
  readonly puntuacionHover = signal<number>(0);
  readonly nuevaPuntuacion = signal<number>(5);
  readonly enviandoResena = signal<boolean>(false);
  readonly mensajeResena = signal<string | null>(null);

  readonly formularioResena = this.fb.nonNullable.group({
    puntuacion: [5, [Validators.required, Validators.min(1), Validators.max(5)]],
    comentario: ['', [textoRequeridoTrimValidator(), Validators.minLength(4), Validators.maxLength(600)]]
  });

  readonly puntuacionVisual = computed<number>(() => this.puntuacionHover() || this.nuevaPuntuacion());
  readonly etiquetaPuntuacion = computed<string>(() => ETIQUETAS_ESTRELLAS[this.puntuacionVisual()] || '5 · Excelente');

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

    const ahoraMs = Date.now();
    const funcionesCandidatas = funcionesObtenidas.filter(
      (f) => f.estado !== 'cancelada' && new Date(f.fecha_hora_inicio).getTime() > ahoraMs
    );
    const esProximamentePeli = peliculaObtenida
      ? this.catalogoServicio.esProximamente(peliculaObtenida, funcionesCandidatas)
      : false;
    const funcionesActivas = esProximamentePeli ? [] : funcionesCandidatas;
    this.pelicula.set(peliculaObtenida);
    this.funciones.set(funcionesActivas);
    this.resenas.set(resenasObtenidas);

    const dispMap =
      funcionesActivas.length > 0
        ? await this.listaEsperaServicio.obtenerDisponibilidadFunciones(
            funcionesActivas.map((f) => f.id)
          )
        : new Map<string, DisponibilidadFuncion>();
    this.disponibilidadMap.set(dispMap);

    const usuario = this.authServicio.usuario();
    if (usuario && peliculaObtenida) {
      const [alertas] = await Promise.all([
        this.catalogoServicio.obtenerAlertasUsuario(usuario.id),
        this.listaEsperaServicio.cargarMiListaEspera(usuario.id)
      ]);
      this.alertaActiva.set(alertas.includes(peliculaObtenida.id));
    }

    this.cargando.set(false);
  }

  estaFuncionAgotada(fn: FuncionCine): boolean {
    const disp = this.disponibilidadMap().get(fn.id);
    if (!disp) return false;
    return disp.disponibles <= 0;
  }

  obtenerDisponibles(fn: FuncionCine): number | null {
    const disp = this.disponibilidadMap().get(fn.id);
    return disp ? disp.disponibles : null;
  }

  obtenerEnEspera(fn: FuncionCine): number {
    return this.disponibilidadMap().get(fn.id)?.en_lista_espera ?? 0;
  }

  obtenerMiEsperaEnFuncion(functionId: string): ItemListaEspera | null {
    return this.listaEsperaServicio.misListasEspera().find((i) => i.function_id === functionId) ?? null;
  }

  async anotarseEnListaEspera(fn: FuncionCine): Promise<void> {
    const usuario = this.authServicio.usuario();
    if (!usuario) {
      this.toastServicio.info('Inicia sesión para anotarte en la lista de espera.');
      await this.router.navigate(['/login'], {
        queryParams: { redirigir: `/pelicula/${this.pelicula()?.id || ''}` }
      });
      return;
    }

    this.anotandoFuncionId.set(fn.id);
    const res = await this.listaEsperaServicio.anotarseEnListaEspera(fn.id, usuario.id, {
      peliculaTitulo: this.pelicula()?.titulo,
      salaNombre: fn.sala?.nombre,
      funcionInicio: fn.fecha_hora_inicio,
      peliculaId: this.pelicula()?.id
    });
    this.anotandoFuncionId.set(null);

    if (res.exito) {
      this.toastServicio.exito('Te anotaste en la lista de espera. Te avisaremos apenas se libere un lugar.');
      const dispMap = await this.listaEsperaServicio.obtenerDisponibilidadFunciones(
        this.funciones().map((f) => f.id)
      );
      this.disponibilidadMap.set(dispMap);
    } else {
      this.toastServicio.error(res.error || 'No se pudo completar tu inscripción a la lista de espera.');
    }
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

  formatearFechaDia(fechaIso: string): string {
    const partes = fechaIso.split('-');
    if (partes.length === 3) {
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return fechaIso;
  }

  fijarPuntuacion(valor: number): void {
    this.nuevaPuntuacion.set(valor);
    this.formularioResena.controls.puntuacion.setValue(valor);
  }

  hoverEstrella(valor: number): void {
    this.puntuacionHover.set(valor);
  }

  limpiarHoverEstrella(): void {
    this.puntuacionHover.set(0);
  }

  estrellaRellena(estrella: number, puntuacion: number): boolean {
    return estrella <= Math.round(puntuacion);
  }

  async enviarResena(): Promise<void> {
    const usuario = this.authServicio.usuario();
    const peliculaActual = this.pelicula();

    if (!usuario) {
      this.mensajeResena.set('Debes iniciar sesión para publicar una reseña.');
      return;
    }

    if (!peliculaActual) return;

    this.formularioResena.controls.comentario.setValue(
      this.formularioResena.controls.comentario.value.trim()
    );

    if (this.formularioResena.invalid) {
      this.formularioResena.markAllAsTouched();
      this.mensajeResena.set('Por favor, escribe un comentario de al menos 4 caracteres.');
      return;
    }

    const { puntuacion, comentario } = this.formularioResena.getRawValue();

    this.enviandoResena.set(true);
    this.mensajeResena.set(null);

    const { error } = await this.catalogoServicio.agregarResena(
      peliculaActual.id,
      usuario.id,
      puntuacion,
      comentario
    );

    this.enviandoResena.set(false);

    if (error) {
      this.mensajeResena.set(error);
    } else {
      this.mensajeResena.set('Tu reseña se publicó con éxito.');
      this.formularioResena.reset({ puntuacion: 5, comentario: '' });
      this.nuevaPuntuacion.set(5);
      const nuevasResenas = await this.catalogoServicio.obtenerResenasPorPelicula(peliculaActual.id);
      this.resenas.set(nuevasResenas);
    }
  }
}
