import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ButacasService } from '../../services/butacas.service';
import { CatalogoService } from '../../services/catalogo.service';
import { AuthService } from '../../services/auth.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { ToastService } from '../../services/toast.service';
import { ListaEsperaService } from '../../services/lista-espera.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { calcularEdad } from '../../utils/validadores';
import { FuncionCine, ItemListaEspera } from '../../models/funcion.model';
import { Pelicula } from '../../models/pelicula.model';
import { ButacaConEstado, FilaMatriz } from '../../models/butaca.model';

@Component({
  selector: 'app-seleccion-butacas',
  imports: [CurrencyPipe, DatePipe, RouterLink, NavbarComponent],
  templateUrl: './seleccion-butacas.component.html'
})
export class SeleccionButacasComponent implements OnInit, OnDestroy {
  private readonly rutaActiva = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly butacasServicio = inject(ButacasService);
  readonly catalogoServicio = inject(CatalogoService);
  readonly authServicio = inject(AuthService);
  readonly candyCarritoServicio = inject(CandyCarritoService);
  readonly toastServicio = inject(ToastService);
  readonly listaEsperaServicio = inject(ListaEsperaService);

  private intervaloCuentaRegresiva: ReturnType<typeof setInterval> | null = null;
  private expiracionProcesada = false;

  readonly funcion = signal<FuncionCine | null>(null);
  readonly pelicula = signal<Pelicula | null>(null);
  readonly cargando = signal<boolean>(true);
  readonly miTurnoEspera = signal<ItemListaEspera | null>(null);
  readonly segundosRestantesTurno = signal<number | null>(null);
  readonly anotandoEspera = signal<boolean>(false);

  readonly matrizFilas = computed<FilaMatriz[]>(() => {
    const fn = this.funcion();
    const precioBase = fn ? fn.precio_base : 4500;
    const precioVip = fn?.precio_vip || Math.round(precioBase * 1.3);
    return this.butacasServicio.construirMatriz(precioBase, precioVip);
  });

  readonly butacasDisponibles = computed<number>(() => {
    const total = this.butacasServicio.butacas().length;
    const ocupadas = this.butacasServicio.idsOcupadosOBloqueados().size;
    return Math.max(0, total - ocupadas);
  });

  readonly funcionAgotada = computed<boolean>(() => {
    return !this.cargando() && this.butacasServicio.butacas().length > 0 && this.butacasDisponibles() === 0;
  });

  readonly funcionCancelada = computed<boolean>(() => this.funcion()?.estado === 'cancelada');

  readonly cuentaRegresivaFormateada = computed<string | null>(() => {
    const seg = this.segundosRestantesTurno();
    if (seg === null) return null;
    const min = Math.floor(Math.max(0, seg) / 60);
    const rem = Math.max(0, seg) % 60;
    return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  });

  readonly butacasSeleccionadas = this.butacasServicio.butacasSeleccionadas;
  readonly subtotal = this.butacasServicio.subtotalSeleccion;
  readonly cantidadSeleccionadas = computed<number>(() => this.butacasSeleccionadas().length);

  readonly restriccionEdad = computed<number>(() => this.pelicula()?.restriccion_edad ?? 0);
  readonly edadUsuario = computed<number | null>(() => calcularEdad(this.authServicio.perfil()?.fecha_nacimiento));
  readonly esMenorParaFuncion = computed<boolean>(() => {
    const rest = this.restriccionEdad();
    const edad = this.edadUsuario();
    return rest > 0 && edad !== null && edad < rest;
  });

  async ngOnInit(): Promise<void> {
    const funcionId = this.rutaActiva.snapshot.paramMap.get('funcionId');
    if (!funcionId) {
      await this.router.navigate(['/']);
      return;
    }

    await this.inicializarSeleccion(funcionId);
  }

  ngOnDestroy(): void {
    this.butacasServicio.desuscribirRealtime();
    this.detenerCuentaRegresiva();
  }

  private detenerCuentaRegresiva(): void {
    if (this.intervaloCuentaRegresiva) {
      clearInterval(this.intervaloCuentaRegresiva);
      this.intervaloCuentaRegresiva = null;
    }
  }

  private iniciarCuentaRegresivaSiNotificado(turno: ItemListaEspera | null, funcionId: string): void {
    this.detenerCuentaRegresiva();
    this.expiracionProcesada = false;

    if (!turno || turno.estado !== 'notificado' || !turno.expira_en) {
      this.segundosRestantesTurno.set(null);
      return;
    }

    const expiraMs = new Date(turno.expira_en).getTime();
    const actualizar = () => {
      const diffSeg = Math.floor((expiraMs - Date.now()) / 1000);
      if (diffSeg <= 0) {
        this.segundosRestantesTurno.set(0);
        this.detenerCuentaRegresiva();
        if (!this.expiracionProcesada) {
          this.expiracionProcesada = true;
          void this.manejarVencimientoTurno(funcionId);
        }
      } else {
        this.segundosRestantesTurno.set(diffSeg);
      }
    };

    actualizar();
    this.intervaloCuentaRegresiva = setInterval(actualizar, 1000);
  }

  private async manejarVencimientoTurno(funcionId: string): Promise<void> {
    await this.listaEsperaServicio.procesarListaEspera(funcionId);
    this.miTurnoEspera.set(null);
    this.segundosRestantesTurno.set(null);
    this.toastServicio.error('Tu ventana de 15 minutos venció. El turno pasó automáticamente al siguiente en la fila.');
  }

  private async inicializarSeleccion(funcionId: string): Promise<void> {
    this.cargando.set(true);
    this.butacasServicio.limpiarSeleccion();

    const resultado = await this.catalogoServicio.obtenerFuncionPorId(funcionId);
    let funcionEncontrada = resultado.funcion;
    let peliculaEncontrada = resultado.pelicula;

    if (!funcionEncontrada) {
      const hoy = new Date();
      funcionEncontrada = {
        id: funcionId,
        movie_id: 'peli-1',
        sala_id: 'sala-1',
        fecha_hora_inicio: hoy.toISOString(),
        fecha_hora_fin: new Date(hoy.getTime() + 7200000).toISOString(),
        precio_base: 4500,
        precio_vip: 6000,
        is_preventa: false,
        formato: '2D',
        idioma: 'Subtitulada',
        estado: 'activa',
        sala: { id: 'sala-1', nombre: 'Sala 1 - Principal', capacidad_total: 518 }
      };
      peliculaEncontrada = this.catalogoServicio.peliculas()[0] || null;
    } else {
      if (!funcionEncontrada.formato) funcionEncontrada.formato = '2D';
      if (!funcionEncontrada.idioma) funcionEncontrada.idioma = 'Subtitulada';
      if (!funcionEncontrada.fecha_hora_inicio) funcionEncontrada.fecha_hora_inicio = new Date().toISOString();
      if (!peliculaEncontrada) {
        peliculaEncontrada = await this.catalogoServicio.obtenerPeliculaPorId(funcionEncontrada.movie_id);
      }
    }

    this.funcion.set(funcionEncontrada);
    this.pelicula.set(peliculaEncontrada);

    const salaId = funcionEncontrada.sala_id || 'sala-1';

    await Promise.all([
      this.butacasServicio.cargarLayoutSala(salaId),
      this.butacasServicio.cargarTicketsFuncion(funcionId)
    ]);

    const usuario = this.authServicio.usuario();
    if (usuario) {
      const turno = await this.listaEsperaServicio.obtenerMiTurnoEnFuncion(funcionId, usuario.id);
      this.miTurnoEspera.set(turno);
      this.iniciarCuentaRegresivaSiNotificado(turno, funcionId);
    }

    this.butacasServicio.suscribirRealtimeTickets(funcionId);

    this.cargando.set(false);
  }

  async anotarseEnListaEspera(): Promise<void> {
    const fn = this.funcion();
    if (!fn) return;
    const usuario = this.authServicio.usuario();
    if (!usuario) {
      this.toastServicio.info('Inicia sesión para anotarte en la lista de espera.');
      await this.router.navigate(['/login'], {
        queryParams: { redirigir: `/funcion/${fn.id}/butacas` }
      });
      return;
    }

    this.anotandoEspera.set(true);
    const res = await this.listaEsperaServicio.anotarseEnListaEspera(fn.id, usuario.id, {
      peliculaTitulo: this.pelicula()?.titulo,
      salaNombre: fn.sala?.nombre,
      funcionInicio: fn.fecha_hora_inicio,
      peliculaId: this.pelicula()?.id
    });
    this.anotandoEspera.set(false);

    if (res.exito) {
      const turno = await this.listaEsperaServicio.obtenerMiTurnoEnFuncion(fn.id, usuario.id);
      this.miTurnoEspera.set(turno);
      this.toastServicio.exito('Te anotaste en la lista de espera. Recibirás una notificación cuando se libere un lugar.');
    } else {
      this.toastServicio.error(res.error || 'No se pudo completar la inscripción.');
    }
  }

  seleccionarButaca(butaca: ButacaConEstado): void {
    if (this.funcionCancelada()) return;
    this.butacasServicio.toggleSeleccion(butaca);
  }

  continuarAlCandyBar(): void {
    if (this.funcionCancelada()) {
      this.toastServicio.error('Esta función fue cancelada y no admite nuevas reservas.');
      return;
    }

    if (this.cantidadSeleccionadas() === 0) {
      this.toastServicio.error('Por favor, selecciona al menos una butaca para continuar.');
      return;
    }

    const fn = this.funcion();
    if (fn) {
      if (!fn.formato) fn.formato = '2D';
      if (!fn.idioma) fn.idioma = 'Subtitulada';
      if (!fn.fecha_hora_inicio) fn.fecha_hora_inicio = new Date().toISOString();
    }

    this.candyCarritoServicio.establecerSeleccion(
      this.butacasSeleccionadas(),
      fn,
      this.pelicula()
    );

    this.toastServicio.retro(
      `${this.cantidadSeleccionadas()} ${this.cantidadSeleccionadas() === 1 ? 'butaca asegurada' : 'butacas aseguradas'}. ¡Elige tus pochoclos y combos!`
    );

    void this.router.navigate(['/checkout/candy']);
  }
}
