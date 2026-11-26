import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, JsonPipe } from '@angular/common';
import { FormBuilder, FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminService } from '../../services/admin.service';
import { CatalogoService } from '../../services/catalogo.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { PropuestasService } from '../../services/propuestas.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import {
  EstadoPropuesta,
  PropuestaPelicula,
  ReporteMetricas,
  UsuarioAdminListado
} from '../../models/admin.model';
import { Pelicula } from '../../models/pelicula.model';
import { FuncionCine, SalaCine, FormatoProyeccion, IdiomaProyeccion } from '../../models/funcion.model';
import { ProductoCandy, CuponDescuento, CategoriaCandy } from '../../models/candy.model';
import {
  PERMISOS_ADMIN_CATALOGO,
  PermisoAdmin,
  RolPersonalizado
} from '../../models/usuario.model';
import {
  CODIGO_CUPON_REGEX,
  numeroValidoValidator,
  preciosFuncionValidator,
  fechaHoraFuturaFuncionValidator,
  fechaCoherenteValidator,
  textoRequeridoTrimValidator,
  urlOpcionalValidator
} from '../../utils/validadores';

type TabAdmin = PermisoAdmin;

const TODAS_LAS_PESTANAS: readonly { id: TabAdmin; etiqueta: string }[] = [
  { id: 'reportes', etiqueta: 'Reportes' },
  { id: 'auditoria', etiqueta: 'Auditoría' },
  { id: 'funciones', etiqueta: 'Funciones' },
  { id: 'peliculas', etiqueta: 'Películas' },
  { id: 'salas', etiqueta: 'Salas' },
  { id: 'candy', etiqueta: 'Candy Bar' },
  { id: 'cupones', etiqueta: 'Cupones' },
  { id: 'propuestas', etiqueta: 'Propuestas' },
  { id: 'roles', etiqueta: 'Roles y Permisos' }
];

@Component({
  selector: 'app-admin-dashboard',
  imports: [FormsModule, ReactiveFormsModule, CurrencyPipe, DatePipe, DecimalPipe, JsonPipe, NavbarComponent],
  templateUrl: './admin-dashboard.component.html'
})
export class AdminDashboardComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly adminServicio = inject(AdminService);
  readonly catalogoServicio = inject(CatalogoService);
  readonly candyServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);
  readonly propuestasServicio = inject(PropuestasService);

  readonly permisosCatalogo = PERMISOS_ADMIN_CATALOGO;
  readonly pestanasDisponibles = computed(() =>
    TODAS_LAS_PESTANAS.filter((t) => this.authServicio.tienePermisoAdmin(t.id))
  );

  readonly pestanaActiva = signal<TabAdmin>('reportes');
  readonly cargando = signal<boolean>(false);
  readonly metricas = signal<ReporteMetricas | null>(null);

  readonly formatosDisponibles: readonly { valor: FormatoProyeccion; etiqueta: string }[] = [
    { valor: '2D', etiqueta: '2D Digital' },
    { valor: '3D', etiqueta: '3D RealD' },
    { valor: '4D', etiqueta: '4D Dinámico' },
    { valor: '5D', etiqueta: '5D Sensorial' }
  ];

  readonly idiomasDisponibles: readonly { valor: IdiomaProyeccion; etiqueta: string }[] = [
    { valor: 'Subtitulada', etiqueta: 'Subtitulada Original' },
    { valor: 'Castellano', etiqueta: 'Castellano' }
  ];

  readonly horariosPredeterminados = ['14:00', '16:00', '18:00', '19:30', '21:00', '22:30', '23:45'];
  readonly diasSelector: readonly string[] = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
  readonly mesesSelector: readonly { valor: string; etiqueta: string }[] = [
    { valor: '01', etiqueta: 'Ene' },
    { valor: '02', etiqueta: 'Feb' },
    { valor: '03', etiqueta: 'Mar' },
    { valor: '04', etiqueta: 'Abr' },
    { valor: '05', etiqueta: 'May' },
    { valor: '06', etiqueta: 'Jun' },
    { valor: '07', etiqueta: 'Jul' },
    { valor: '08', etiqueta: 'Ago' },
    { valor: '09', etiqueta: 'Sep' },
    { valor: '10', etiqueta: 'Oct' },
    { valor: '11', etiqueta: 'Nov' },
    { valor: '12', etiqueta: 'Dic' }
  ];
  readonly horasSelector: readonly string[] = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  readonly minutosSelector: readonly string[] = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
  readonly anioActual = new Date().getFullYear();
  readonly aniosSelector: readonly string[] = [
    String(this.anioActual),
    String(this.anioActual + 1),
    String(this.anioActual + 2)
  ];
  readonly proximosDias: readonly { iso: string; diaSemana: string; fechaCorta: string }[] = this.generarProximosDias(10);

  private readonly fechaDefaultManana = this.proximosDias[1]?.iso || this.formatearFechaLocalIso(new Date());
  private readonly fechaDefaultHoy = this.proximosDias[0]?.iso || this.formatearFechaLocalIso(new Date());

  readonly guardandoFuncion = signal<boolean>(false);
  readonly colisionHorariaMensaje = signal<string | null>(null);
  readonly funcionesProgramadas = signal<(FuncionCine & { ticketsVendidos: number; enListaEspera: number; movie?: Pelicula; sala?: SalaCine })[]>([]);
  readonly modalCancelarAtomica = signal<(FuncionCine & { ticketsVendidos: number; enListaEspera: number; movie?: Pelicula; sala?: SalaCine }) | null>(null);
  readonly procesandoCancelacionAtomica = signal<boolean>(false);

  readonly formCancelacionAtomica = this.fb.nonNullable.group({
    motivo: ['Falla técnica en sala', [textoRequeridoTrimValidator(), Validators.minLength(5), Validators.maxLength(200)]]
  });

  readonly seleccionLogs = signal<Set<string>>(new Set());
  readonly seleccionFunciones = signal<Set<string>>(new Set());
  readonly seleccionCandy = signal<Set<string>>(new Set());
  readonly seleccionCupones = signal<Set<string>>(new Set());

  readonly modalConfirmacion = signal<{
    tipo: 'logs' | 'funciones' | 'candy' | 'cupones' | 'rol' | 'pelicula';
    cantidad: number;
    mensaje: string;
    rolId?: string;
    rolNombre?: string;
    peliculaId?: string;
    peliculaTitulo?: string;
  } | null>(null);

  readonly cupones = signal<CuponDescuento[]>([]);
  readonly peliculaEditandoId = signal<string | null>(null);
  readonly cuponEditandoId = signal<string | null>(null);

  readonly filtroPropuestas = signal<'todas' | EstadoPropuesta>('todas');
  readonly procesandoPropuestaId = signal<string | null>(null);
  readonly propuestaPrecargadaTitulo = signal<string | null>(null);

  readonly propuestasPendientesCount = computed(
    () => this.propuestasServicio.todasLasPropuestas().filter((p) => p.estado === 'pendiente').length
  );

  readonly propuestasFiltradas = computed(() => {
    const filtro = this.filtroPropuestas();
    const lista = this.propuestasServicio.todasLasPropuestas();
    if (filtro === 'todas') return lista;
    return lista.filter((p) => p.estado === filtro);
  });

  readonly rolEditandoId = signal<string | null>(null);
  readonly permisosRolSeleccionados = signal<Set<PermisoAdmin>>(new Set<PermisoAdmin>(['reportes']));
  readonly errorPermisosRol = signal<boolean>(false);
  readonly guardandoRol = signal<boolean>(false);
  readonly busquedaUsuario = signal<string>('');
  readonly actualizandoUsuarioId = signal<string | null>(null);

  readonly usuariosFiltrados = computed<UsuarioAdminListado[]>(() => {
    const q = this.busquedaUsuario().trim().toLowerCase();
    const lista = this.adminServicio.usuariosAdmin();
    if (!q) return lista;
    return lista.filter((u) => {
      const nombre = `${u.nombre || ''} ${u.apellido || ''}`.toLowerCase();
      const rolBase = (u.rol || '').toLowerCase();
      const rolPers = (u.rol_personalizado_nombre || '').toLowerCase();
      return nombre.includes(q) || rolBase.includes(q) || rolPers.includes(q) || u.id.toLowerCase().includes(q);
    });
  });

  readonly formFuncion = this.fb.nonNullable.group(
    {
      movieId: ['', [Validators.required]],
      fecha: [this.fechaDefaultManana, [Validators.required, fechaCoherenteValidator(this.anioActual, this.anioActual + 10)]],
      hora: ['19:30', [Validators.required, Validators.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)]],
      precioBase: [4500, [Validators.required, numeroValidoValidator(1, 1000000)]],
      precioVip: [6000, [Validators.required, numeroValidoValidator(1, 1000000)]],
      formato: ['2D' as FormatoProyeccion, [Validators.required]],
      idioma: ['Subtitulada' as IdiomaProyeccion, [Validators.required]]
    },
    { validators: [preciosFuncionValidator(), fechaHoraFuturaFuncionValidator()] }
  );

  readonly formPelicula = this.fb.nonNullable.group({
    titulo: ['', [textoRequeridoTrimValidator(), Validators.minLength(2), Validators.maxLength(120)]],
    sinopsis: ['', [textoRequeridoTrimValidator(), Validators.minLength(10), Validators.maxLength(1000)]],
    posterUrl: ['', [urlOpcionalValidator(), Validators.maxLength(500)]],
    duracionMinutos: [110, [Validators.required, numeroValidoValidator(15, 480)]],
    restriccionEdad: [0, [Validators.required]],
    estrenoFecha: [this.fechaDefaultHoy, [Validators.required, fechaCoherenteValidator(1900, 2035)]],
    generosTexto: ['Drama, Suspenso', [textoRequeridoTrimValidator(), Validators.minLength(2), Validators.maxLength(120)]]
  });

  readonly formSala = this.fb.nonNullable.group({
    nombre: ['', [textoRequeridoTrimValidator(), Validators.minLength(3), Validators.maxLength(60)]],
    capacidad: [518, [Validators.required, numeroValidoValidator(10, 2000)]]
  });

  readonly formCandy = this.fb.nonNullable.group({
    nombre: ['', [textoRequeridoTrimValidator(), Validators.minLength(2), Validators.maxLength(80)]],
    categoria: ['Pochoclos' as CategoriaCandy, [Validators.required]],
    precio: [2500, [Validators.required, numeroValidoValidator(1, 500000)]],
    puntosCosto: [250, [Validators.required, numeroValidoValidator(0, 500000)]],
    isCombo: [false]
  });

  readonly formCupon = this.fb.nonNullable.group({
    codigo: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(25),
        Validators.pattern(CODIGO_CUPON_REGEX)
      ]
    ],
    porcentaje: [15, [Validators.required, numeroValidoValidator(1, 100)]],
    edadMinima: [0, [Validators.required, numeroValidoValidator(0, 120)]],
    reglaUso: ['ilimitado' as 'ilimitado' | 'primera_compra' | 'unico_socio', [Validators.required]],
    activo: [true]
  });

  readonly formRol = this.fb.nonNullable.group({
    nombre: ['', [textoRequeridoTrimValidator(), Validators.minLength(2), Validators.maxLength(60)]],
    descripcion: ['', [Validators.maxLength(200)]]
  });

  async ngOnInit(): Promise<void> {
    const disponibles = this.pestanasDisponibles();
    if (disponibles.length > 0 && !this.authServicio.tienePermisoAdmin(this.pestanaActiva())) {
      this.pestanaActiva.set(disponibles[0].id);
    }
    await this.cargarTodo();
  }

  esCampoInvalido(form: FormGroup, campo: string): boolean {
    const control = form.get(campo);
    return !!(control && control.invalid && control.touched);
  }

  obtenerError(form: FormGroup, campo: string): string {
    const control = form.get(campo);
    if (!control || !control.errors) return '';
    const err = control.errors;
    if (err['required']) return 'Este campo es obligatorio.';
    if (err['minlength']) return `Debe tener al menos ${err['minlength'].requiredLength} caracteres.`;
    if (err['maxlength']) return `No puede superar los ${err['maxlength'].requiredLength} caracteres.`;
    if (err['urlInvalida']) return 'Ingresa una URL válida que comience con http:// o https://.';
    if (err['pattern']) {
      if (campo === 'codigo') return 'Solo letras, números y guiones sin espacios.';
      if (campo === 'hora') return 'Usa formato válido HH:MM.';
      return 'Formato inválido.';
    }
    if (err['numeroInvalido']) return 'Ingresa un número válido.';
    if (err['min']) return `El valor mínimo permitido es ${err['min'].min}.`;
    if (err['max']) return `El valor máximo permitido es ${err['max'].max}.`;
    if (err['fechaInvalida']) return 'La fecha ingresada no es válida.';
    if (err['rangoFechaInvalido']) {
      return `El año debe estar entre ${err['rangoFechaInvalido'].min} y ${err['rangoFechaInvalido'].max}.`;
    }
    return 'Dato inválido.';
  }

  async cargarTodo(): Promise<void> {
    this.cargando.set(true);
    const tareas: Promise<unknown>[] = [];

    if (this.authServicio.tienePermisoAdmin('reportes')) {
      tareas.push(
        this.adminServicio.obtenerMetricasReportes().then((met) => this.metricas.set(met))
      );
    }
    if (this.authServicio.tienePermisoAdmin('auditoria')) {
      tareas.push(this.adminServicio.cargarAuditLogs());
    }
    if (this.authServicio.tienePermisoAdmin('salas') || this.authServicio.tienePermisoAdmin('funciones')) {
      tareas.push(this.adminServicio.obtenerSalas());
    }
    if (this.authServicio.tienePermisoAdmin('peliculas') || this.authServicio.tienePermisoAdmin('funciones')) {
      tareas.push(this.catalogoServicio.cargarCatalogo());
    }
    if (this.authServicio.tienePermisoAdmin('candy')) {
      tareas.push(this.candyServicio.cargarProductosCandy());
    }
    if (this.authServicio.tienePermisoAdmin('funciones')) {
      tareas.push(this.cargarFuncionesProgramadas());
    }
    if (this.authServicio.tienePermisoAdmin('cupones')) {
      tareas.push(this.cargarCupones());
    }
    if (this.authServicio.tienePermisoAdmin('propuestas')) {
      tareas.push(this.propuestasServicio.cargarTodasLasPropuestas());
    }
    if (this.authServicio.tienePermisoAdmin('roles')) {
      tareas.push(this.adminServicio.cargarRolesPersonalizados());
      tareas.push(this.adminServicio.cargarUsuariosRegistrados());
    }

    await Promise.all(tareas);
    this.cargando.set(false);
  }

  async cargarFuncionesProgramadas(): Promise<void> {
    const lista = await this.adminServicio.obtenerFuncionesProgramadas();
    this.funcionesProgramadas.set(lista);
  }

  abrirModalCancelacionAtomica(
    fn: FuncionCine & { ticketsVendidos: number; enListaEspera: number; movie?: Pelicula; sala?: SalaCine }
  ): void {
    this.formCancelacionAtomica.reset({ motivo: 'Falla técnica en sala' });
    this.modalCancelarAtomica.set(fn);
  }

  cerrarModalCancelacionAtomica(): void {
    if (this.procesandoCancelacionAtomica()) return;
    this.modalCancelarAtomica.set(null);
  }

  async confirmarCancelacionAtomica(): Promise<void> {
    const fn = this.modalCancelarAtomica();
    if (!fn) return;

    const motivoLimpio = this.formCancelacionAtomica.controls.motivo.value.trim();
    this.formCancelacionAtomica.controls.motivo.setValue(motivoLimpio);

    if (this.formCancelacionAtomica.invalid) {
      this.formCancelacionAtomica.markAllAsTouched();
      this.toastServicio.error('Ingresa un motivo técnico de al menos 5 caracteres.');
      return;
    }

    this.procesandoCancelacionAtomica.set(true);
    const res = await this.adminServicio.cancelarFuncionAtomica(fn.id, motivoLimpio);
    this.procesandoCancelacionAtomica.set(false);

    if (res.exito) {
      this.modalCancelarAtomica.set(null);
      const montoTexto = `$${Math.round(res.credito_total_acreditado).toLocaleString('es-AR')}`;
      this.toastServicio.exito(
        `Función cancelada atómicamente: ${res.usuarios_notificados} cliente(s) acreditado(s), ${res.tickets_afectados} entrada(s) liberada(s) y ${montoTexto} devueltos a crédito.`
      );
      await Promise.all([
        this.cargarFuncionesProgramadas(),
        this.catalogoServicio.cargarCatalogo()
      ]);
    } else {
      this.toastServicio.error(res.error || 'Error al ejecutar la cancelación atómica de la función.');
    }
  }

  async cargarCupones(): Promise<void> {
    const lista = await this.adminServicio.obtenerCupones();
    this.cupones.set(lista);
  }

  cambiarPestana(tab: TabAdmin): void {
    if (!this.authServicio.tienePermisoAdmin(tab)) {
      this.toastServicio.error('Tu rol no tiene permiso para acceder a esa sección.');
      return;
    }
    this.pestanaActiva.set(tab);
    if (tab === 'reportes') {
      void this.cargarReportes(false);
    }
  }

  async cargarReportes(mostrarToast: boolean = true): Promise<void> {
    const met = await this.adminServicio.obtenerMetricasReportes();
    this.metricas.set(met);
    if (mostrarToast) {
      this.toastServicio.exito('Métricas y reportes actualizados con éxito.');
    }
  }

  ajustarPrecio(control: FormControl<number>, delta: number): void {
    const actual = Number(control.value) || 0;
    const nuevo = Math.max(500, actual + delta);
    control.setValue(nuevo);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  ajustarPrecioProducto(prod: ProductoCandy, delta: number): void {
    const actual = Number(prod.precio) || 0;
    prod.precio = Math.max(500, actual + delta);
  }

  private formatearFechaLocalIso(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  private generarProximosDias(cantidad: number): { iso: string; diaSemana: string; fechaCorta: string }[] {
    const nombresDias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const resultado: { iso: string; diaSemana: string; fechaCorta: string }[] = [];
    const base = new Date();
    base.setHours(12, 0, 0, 0);

    for (let i = 0; i < cantidad; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const iso = this.formatearFechaLocalIso(d);
      const dia = String(d.getDate()).padStart(2, '0');
      const mes = String(d.getMonth() + 1).padStart(2, '0');
      const etiquetaDia = i === 0 ? 'Hoy' : i === 1 ? 'Mañ' : nombresDias[d.getDay()];
      resultado.push({
        iso,
        diaSemana: etiquetaDia,
        fechaCorta: `${dia}/${mes}`
      });
    }
    return resultado;
  }

  obtenerParteFecha(valorIso: string, parte: 'dia' | 'mes' | 'anio'): string {
    const partes = (valorIso || '').split('-');
    if (partes.length !== 3) {
      const fallback = this.fechaDefaultHoy.split('-');
      return parte === 'anio' ? fallback[0] : parte === 'mes' ? fallback[1] : fallback[2];
    }
    if (parte === 'anio') return partes[0];
    if (parte === 'mes') return partes[1];
    return partes[2];
  }

  actualizarParteFecha(
    controlName: 'funcion' | 'pelicula',
    parte: 'dia' | 'mes' | 'anio',
    valor: string
  ): void {
    const control =
      controlName === 'funcion'
        ? this.formFuncion.controls.fecha
        : this.formPelicula.controls.estrenoFecha;
    const actual = control.value || this.fechaDefaultHoy;
    let anio = this.obtenerParteFecha(actual, 'anio');
    let mes = this.obtenerParteFecha(actual, 'mes');
    let dia = this.obtenerParteFecha(actual, 'dia');

    if (parte === 'anio') anio = valor.trim();
    if (parte === 'mes') mes = valor.padStart(2, '0');
    if (parte === 'dia') dia = valor.padStart(2, '0');

    control.setValue(`${anio}-${mes}-${dia}`);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  seleccionarFechaRapida(controlName: 'funcion' | 'pelicula', iso: string): void {
    const control =
      controlName === 'funcion'
        ? this.formFuncion.controls.fecha
        : this.formPelicula.controls.estrenoFecha;
    control.setValue(iso);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  obtenerParteHora(parte: 'hh' | 'mm'): string {
    const [hh, mm] = (this.formFuncion.controls.hora.value || '19:30').split(':');
    return parte === 'hh' ? (hh || '19') : (mm || '30');
  }

  actualizarParteHora(parte: 'hh' | 'mm', valor: string): void {
    const hh = parte === 'hh' ? valor.padStart(2, '0') : this.obtenerParteHora('hh');
    const mm = parte === 'mm' ? valor.padStart(2, '0') : this.obtenerParteHora('mm');
    this.formFuncion.controls.hora.setValue(`${hh}:${mm}`);
    this.formFuncion.controls.hora.markAsTouched();
    this.formFuncion.updateValueAndValidity();
  }

  seleccionarHoraRapida(hora: string): void {
    this.formFuncion.controls.hora.setValue(hora);
    this.formFuncion.controls.hora.markAsTouched();
    this.formFuncion.updateValueAndValidity();
  }

  async crearFuncion(): Promise<void> {
    if (this.guardandoFuncion()) return;
    this.colisionHorariaMensaje.set(null);
    if (this.formFuncion.invalid) {
      this.formFuncion.markAllAsTouched();
      if (this.formFuncion.errors?.['fechaPasada']) {
        this.toastServicio.error('No se pueden programar funciones en fechas u horarios pasados.');
      } else if (this.formFuncion.errors?.['vipMenorQueBase']) {
        this.toastServicio.error('El precio VIP no puede ser menor que el precio base.');
      } else {
        this.toastServicio.error('Revisa los campos obligatorios y valores numéricos de la función.');
      }
      return;
    }

    this.guardandoFuncion.set(true);
    try {
      const val = this.formFuncion.getRawValue();
      const fechaHoraInicio = `${val.fecha}T${val.hora}:00`;
      const usuario = this.authServicio.usuario();
      const pelicula =
        this.catalogoServicio.todasLasPeliculas().find((p) => p.id === val.movieId) ||
        this.catalogoServicio.peliculas().find((p) => p.id === val.movieId);
      const duracion = pelicula ? pelicula.duracion_minutos : 120;

      const res = await this.adminServicio.crearFuncionConAutoAsignacion(
        val.movieId,
        fechaHoraInicio,
        duracion,
        Number(val.precioBase),
        Number(val.precioVip),
        val.formato,
        val.idioma,
        usuario?.id ?? null
      );

      if (res.exito) {
        this.toastServicio.exito('Función creada y sala auto-asignada con éxito (incluye 30 min de limpieza técnica).');
        this.colisionHorariaMensaje.set(null);
        this.formFuncion.reset({
          movieId: '',
          fecha: this.fechaDefaultManana,
          hora: '19:30',
          precioBase: 4500,
          precioVip: 6000,
          formato: '2D',
          idioma: 'Subtitulada'
        });
        await this.cargarTodo();
      } else {
        const err = res.error || 'Colisión horaria detectada: todas las salas se encuentran ocupadas o en ventana de limpieza de 30 minutos.';
        this.colisionHorariaMensaje.set(err);
        this.toastServicio.error(err);
      }
    } finally {
      this.guardandoFuncion.set(false);
    }
  }

  async cancelarFuncion(funcionId: string): Promise<void> {
    const usuario = this.authServicio.usuario();
    const res = await this.adminServicio.cancelarFuncion(funcionId, usuario?.id ?? null);
    if (res.exito) {
      this.toastServicio.exito('Función eliminada correctamente.');
      await Promise.all([
        this.cargarFuncionesProgramadas(),
        this.catalogoServicio.cargarCatalogo()
      ]);
    } else {
      this.toastServicio.error(res.error || 'No se pudo eliminar la función.');
    }
  }

  editarPelicula(p: Pelicula): void {
    this.peliculaEditandoId.set(p.id);
    this.propuestaPrecargadaTitulo.set(null);
    this.formPelicula.patchValue({
      titulo: p.titulo,
      sinopsis: p.sinopsis || '',
      posterUrl: p.poster_url || '',
      duracionMinutos: p.duracion_minutos,
      restriccionEdad: p.restriccion_edad,
      estrenoFecha: p.estreno_fecha ? p.estreno_fecha.slice(0, 10) : '2026-10-10',
      generosTexto: Array.isArray(p.generos) ? p.generos.join(', ') : ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelarEdicionPelicula(): void {
    this.peliculaEditandoId.set(null);
    this.formPelicula.reset({
      titulo: '',
      sinopsis: '',
      posterUrl: '',
      duracionMinutos: 110,
      restriccionEdad: 0,
      estrenoFecha: this.fechaDefaultHoy,
      generosTexto: 'Drama, Suspenso'
    });
  }

  solicitarEliminarPelicula(p: Pelicula): void {
    this.modalConfirmacion.set({
      tipo: 'pelicula',
      cantidad: 1,
      peliculaId: p.id,
      peliculaTitulo: p.titulo,
      mensaje: `¿Deseas eliminar definitivamente la película "${p.titulo}" del catálogo? Esta acción quedará registrada en auditoría.`
    });
  }

  async crearPelicula(): Promise<void> {
    this.formPelicula.patchValue({
      titulo: this.formPelicula.controls.titulo.value.trim(),
      sinopsis: this.formPelicula.controls.sinopsis.value.trim(),
      posterUrl: this.formPelicula.controls.posterUrl.value.trim(),
      generosTexto: this.formPelicula.controls.generosTexto.value.trim()
    });

    if (this.formPelicula.invalid) {
      this.formPelicula.markAllAsTouched();
      this.toastServicio.error('Por favor, completa correctamente los datos de la película.');
      return;
    }

    const val = this.formPelicula.getRawValue();
    const generosArray = val.generosTexto
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g.length > 0);

    if (generosArray.length === 0) {
      this.toastServicio.error('Ingresa al menos un género válido.');
      return;
    }

    const datosPelicula = {
      titulo: val.titulo,
      sinopsis: val.sinopsis,
      poster_url: val.posterUrl || undefined,
      duracion_minutos: Number(val.duracionMinutos),
      restriccion_edad: Number(val.restriccionEdad),
      estreno_fecha: val.estrenoFecha,
      generos: generosArray
    };

    const editId = this.peliculaEditandoId();
    if (editId) {
      const res = await this.adminServicio.actualizarPeliculaEnSupabase(
        editId,
        datosPelicula,
        this.authServicio.usuario()?.id ?? null
      );

      if (res.exito && res.pelicula) {
        const actualizada = res.pelicula;
        this.catalogoServicio.peliculas.update((lista) =>
          lista.map((p) => (p.id === editId ? { ...p, ...actualizada } : p))
        );
        this.catalogoServicio.todasLasPeliculas.update((lista) =>
          lista.map((p) => (p.id === editId ? { ...p, ...actualizada } : p))
        );
        this.toastServicio.exito(`Película "${actualizada.titulo}" actualizada correctamente.`);
        this.cancelarEdicionPelicula();
      } else {
        this.toastServicio.error(res.error || 'No se pudo actualizar la película.');
      }
      return;
    }

    const nueva = await this.adminServicio.crearPeliculaEnSupabase(
      datosPelicula,
      this.authServicio.usuario()?.id ?? null
    );

    this.catalogoServicio.peliculas.update((lista) => [...lista, nueva]);
    this.catalogoServicio.todasLasPeliculas.update((lista) => [...lista, nueva]);

    this.propuestaPrecargadaTitulo.set(null);
    this.toastServicio.exito(`Película "${nueva.titulo}" añadida al catálogo.`);
    this.cancelarEdicionPelicula();
  }

  async aceptarPropuesta(propuesta: PropuestaPelicula): Promise<void> {
    this.procesandoPropuestaId.set(propuesta.id);
    const res = await this.propuestasServicio.actualizarEstadoPropuesta(propuesta.id, 'aceptada');
    this.procesandoPropuestaId.set(null);

    if (!res.exito) {
      this.toastServicio.error(res.error || 'No se pudo aceptar la propuesta.');
      return;
    }

    await this.adminServicio.registrarAuditLog(
      'Aceptó propuesta de película',
      {
        propuesta_id: propuesta.id,
        titulo: propuesta.titulo,
        cliente: propuesta.cliente_nombre || propuesta.user_id
      },
      this.authServicio.usuario()?.id ?? null
    );

    this.formPelicula.patchValue({
      titulo: propuesta.titulo,
      sinopsis: propuesta.descripcion
    });
    this.formPelicula.controls.titulo.markAsDirty();
    this.formPelicula.controls.sinopsis.markAsDirty();
    this.propuestaPrecargadaTitulo.set(propuesta.titulo);

    if (this.authServicio.tienePermisoAdmin('peliculas')) {
      this.pestanaActiva.set('peliculas');
      this.toastServicio.exito(
        `Propuesta "${propuesta.titulo}" aceptada. Título y sinopsis precargados en el alta de película.`
      );
    } else {
      this.toastServicio.exito(
        `Propuesta "${propuesta.titulo}" marcada como aceptada.`
      );
    }
  }

  async rechazarPropuesta(propuesta: PropuestaPelicula): Promise<void> {
    this.procesandoPropuestaId.set(propuesta.id);
    const res = await this.propuestasServicio.actualizarEstadoPropuesta(propuesta.id, 'rechazada');
    this.procesandoPropuestaId.set(null);

    if (!res.exito) {
      this.toastServicio.error(res.error || 'No se pudo rechazar la propuesta.');
      return;
    }

    await this.adminServicio.registrarAuditLog(
      'Rechazó propuesta de película',
      {
        propuesta_id: propuesta.id,
        titulo: propuesta.titulo,
        cliente: propuesta.cliente_nombre || propuesta.user_id
      },
      this.authServicio.usuario()?.id ?? null
    );

    this.toastServicio.info(`Propuesta "${propuesta.titulo}" rechazada y registrada en auditoría.`);
  }

  limpiarAvisoPrecarga(): void {
    this.propuestaPrecargadaTitulo.set(null);
  }

  togglePermisoRol(permiso: PermisoAdmin): void {
    this.errorPermisosRol.set(false);
    this.permisosRolSeleccionados.update((set) => {
      const nuevo = new Set(set);
      if (nuevo.has(permiso)) nuevo.delete(permiso);
      else nuevo.add(permiso);
      return nuevo;
    });
  }

  editarRol(rol: RolPersonalizado): void {
    this.rolEditandoId.set(rol.id);
    this.formRol.patchValue({
      nombre: rol.nombre,
      descripcion: rol.descripcion || ''
    });
    this.permisosRolSeleccionados.set(new Set<PermisoAdmin>(rol.permisos));
    this.errorPermisosRol.set(false);
  }

  cancelarEdicionRol(): void {
    this.rolEditandoId.set(null);
    this.formRol.reset({ nombre: '', descripcion: '' });
    this.permisosRolSeleccionados.set(new Set<PermisoAdmin>(['reportes']));
    this.errorPermisosRol.set(false);
  }

  async guardarRolPersonalizado(): Promise<void> {
    this.formRol.patchValue({
      nombre: this.formRol.controls.nombre.value.trim(),
      descripcion: this.formRol.controls.descripcion.value.trim()
    });

    const permisos = Array.from(this.permisosRolSeleccionados());
    if (permisos.length === 0) {
      this.errorPermisosRol.set(true);
    }

    if (this.formRol.invalid || permisos.length === 0) {
      this.formRol.markAllAsTouched();
      this.toastServicio.error('Completa el nombre del rol y selecciona al menos una sección permitida.');
      return;
    }

    this.guardandoRol.set(true);
    const val = this.formRol.getRawValue();
    const editId = this.rolEditandoId();
    const adminId = this.authServicio.usuario()?.id ?? null;

    if (editId) {
      const res = await this.adminServicio.actualizarRolPersonalizado(
        editId,
        { nombre: val.nombre, descripcion: val.descripcion, permisos },
        adminId
      );
      this.guardandoRol.set(false);
      if (res.exito) {
        this.toastServicio.exito(`Rol "${val.nombre}" actualizado correctamente.`);
        this.cancelarEdicionRol();
        await this.adminServicio.cargarUsuariosRegistrados();
      } else {
        this.toastServicio.error(res.error || 'Error al actualizar el rol.');
      }
    } else {
      const res = await this.adminServicio.crearRolPersonalizado(
        { nombre: val.nombre, descripcion: val.descripcion, permisos },
        adminId
      );
      this.guardandoRol.set(false);
      if (res.exito) {
        this.toastServicio.exito(`Rol "${val.nombre}" creado con ${permisos.length} permiso(s).`);
        this.cancelarEdicionRol();
      } else {
        this.toastServicio.error(res.error || 'Error al crear el rol.');
      }
    }
  }

  solicitarEliminarRol(rol: RolPersonalizado): void {
    this.modalConfirmacion.set({
      tipo: 'rol',
      cantidad: 1,
      rolId: rol.id,
      rolNombre: rol.nombre,
      mensaje: `¿Deseas eliminar el rol personalizado "${rol.nombre}"? Los usuarios que lo tengan asignado quedarán sin rol personalizado.`
    });
  }

  async asignarRolAUsuario(usuario: UsuarioAdminListado, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const nuevoRolId = select.value ? select.value : null;
    const rolObj = nuevoRolId
      ? this.adminServicio.rolesPersonalizados().find((r) => r.id === nuevoRolId) ?? null
      : null;

    this.actualizandoUsuarioId.set(usuario.id);
    const nombreObjetivo = `${usuario.nombre || ''} ${usuario.apellido || ''}`.trim() || usuario.id;

    const res = await this.adminServicio.asignarRolPersonalizadoAUsuario(
      usuario.id,
      nombreObjetivo,
      nuevoRolId,
      rolObj?.nombre ?? null,
      this.authServicio.usuario()?.id ?? null
    );
    this.actualizandoUsuarioId.set(null);

    if (res.exito) {
      if (nuevoRolId && rolObj) {
        this.toastServicio.exito(`Se asignó el rol "${rolObj.nombre}" a ${nombreObjetivo}.`);
      } else {
        this.toastServicio.info(`Se quitó el rol personalizado de ${nombreObjetivo}.`);
      }
      if (usuario.id === this.authServicio.usuario()?.id) {
        await this.authServicio.cargarPerfil(usuario.id);
      }
    } else {
      this.toastServicio.error(res.error || 'No se pudo actualizar el rol del usuario.');
      select.value = usuario.custom_role_id || '';
    }
  }

  obtenerEtiquetaPermiso(permiso: PermisoAdmin): string {
    return PERMISOS_ADMIN_CATALOGO.find((p) => p.id === permiso)?.etiqueta ?? permiso;
  }

  async crearSala(): Promise<void> {
    this.formSala.controls.nombre.setValue(this.formSala.controls.nombre.value.trim());

    if (this.formSala.invalid) {
      this.formSala.markAllAsTouched();
      this.toastServicio.error('Completa un nombre y capacidad válidos para la sala.');
      return;
    }

    const val = this.formSala.getRawValue();
    const creada = await this.adminServicio.crearSala(
      val.nombre,
      Number(val.capacidad),
      this.authServicio.usuario()?.id ?? null
    );

    if (creada) {
      this.toastServicio.exito(`Sala "${creada.nombre}" configurada con ${creada.capacidad_total} butacas generadas.`);
    } else {
      this.toastServicio.info(`Sala "${val.nombre}" agregada.`);
    }
    this.formSala.reset({ nombre: '', capacidad: 518 });
  }

  async crearProductoCandy(): Promise<void> {
    this.formCandy.controls.nombre.setValue(this.formCandy.controls.nombre.value.trim());

    if (this.formCandy.invalid) {
      this.formCandy.markAllAsTouched();
      this.toastServicio.error('Revisa el nombre, precio y puntos del producto.');
      return;
    }

    const val = this.formCandy.getRawValue();
    const nuevo: ProductoCandy = {
      id: `candy-${Date.now()}`,
      nombre: val.nombre,
      categoria: val.categoria,
      precio: Number(val.precio),
      puntos_costo: Number(val.puntosCosto),
      is_combo: val.categoria === 'Combos' || val.isCombo,
      activo: true
    };

    this.candyServicio.productosCandy.update((prods) => [...prods, nuevo]);
    await this.adminServicio.registrarAuditLog(
      'Creó producto candy',
      { nombre: nuevo.nombre, precio: nuevo.precio, puntos_costo: nuevo.puntos_costo, categoria: nuevo.categoria },
      this.authServicio.usuario()?.id ?? null
    );

    this.toastServicio.exito(`Producto "${nuevo.nombre}" añadido al mostrador.`);
    this.formCandy.reset({
      nombre: '',
      categoria: 'Pochoclos',
      precio: 2500,
      puntosCosto: 250,
      isCombo: false
    });
  }

  async guardarCambiosCandy(prod: ProductoCandy): Promise<void> {
    const precioNum = Number(prod.precio);
    const puntosNum = Number(prod.puntos_costo ?? 0);

    if (!Number.isFinite(precioNum) || precioNum <= 0) {
      this.toastServicio.error(`El precio de "${prod.nombre}" debe ser mayor a $0.`);
      return;
    }
    if (!Number.isFinite(puntosNum) || puntosNum < 0) {
      this.toastServicio.error(`Los puntos de canje de "${prod.nombre}" no pueden ser negativos.`);
      return;
    }

    const usuario = this.authServicio.usuario();
    const res = await this.adminServicio.actualizarProductoCandy(
      prod.id,
      precioNum,
      puntosNum,
      usuario?.id ?? null
    );

    if (res.exito) {
      this.toastServicio.exito(`Valores guardados para "${prod.nombre}": $${precioNum} / ${puntosNum} pts.`);
      await this.candyServicio.cargarProductosCandy();
    } else {
      this.toastServicio.error(res.error || 'Error al guardar los cambios del producto.');
    }
  }

  editarCupon(cup: CuponDescuento): void {
    this.cuponEditandoId.set(cup.id);
    let regla: 'ilimitado' | 'primera_compra' | 'unico_socio' = 'ilimitado';
    if (cup.is_first_purchase) {
      regla = 'primera_compra';
    } else if (cup.limite_usos === 1) {
      regla = 'unico_socio';
    }

    this.formCupon.patchValue({
      codigo: cup.codigo,
      porcentaje: Number(cup.porcentaje),
      edadMinima: Number(cup.edad_minima || 0),
      reglaUso: regla,
      activo: Boolean(cup.activo)
    });
    this.formCupon.controls.codigo.disable();
  }

  cancelarEdicionCupon(): void {
    this.cuponEditandoId.set(null);
    this.formCupon.controls.codigo.enable();
    this.formCupon.reset({
      codigo: '',
      porcentaje: 15,
      edadMinima: 0,
      reglaUso: 'ilimitado',
      activo: true
    });
  }

  async crearCupon(): Promise<void> {
    const editId = this.cuponEditandoId();
    if (!editId) {
      this.formCupon.controls.codigo.setValue(this.formCupon.controls.codigo.value.trim().toUpperCase());
    }

    if (this.formCupon.invalid) {
      this.formCupon.markAllAsTouched();
      this.toastServicio.error('Por favor, corrige los datos del cupón antes de guardar.');
      return;
    }

    const val = this.formCupon.getRawValue();
    const usuario = this.authServicio.usuario();
    const isFirstPurchase = val.reglaUso === 'primera_compra';
    const limite = val.reglaUso === 'ilimitado' ? null : 1;

    if (editId) {
      const res = await this.adminServicio.actualizarCupon(
        editId,
        {
          porcentaje: Number(val.porcentaje),
          edad_minima: Number(val.edadMinima),
          is_first_purchase: isFirstPurchase,
          limite_usos: limite,
          activo: Boolean(val.activo)
        },
        usuario?.id ?? null
      );

      if (res.exito) {
        this.toastServicio.exito(`Cupón "${val.codigo}" actualizado (${val.porcentaje}% OFF).`);
        this.cancelarEdicionCupon();
        await this.cargarCupones();
      } else {
        this.toastServicio.error(res.error || 'No se pudo actualizar el cupón.');
      }
      return;
    }

    const res = await this.adminServicio.crearCupon(
      {
        codigo: val.codigo,
        porcentaje: Number(val.porcentaje),
        edad_minima: Number(val.edadMinima),
        is_first_purchase: isFirstPurchase,
        limite_usos: limite ?? undefined
      },
      usuario?.id ?? null
    );

    if (res.exito) {
      const textoRegla = isFirstPurchase
        ? 'Solo 1ra compra'
        : limite === 1
          ? 'Un solo uso por socio'
          : 'Uso Ilimitado';
      this.toastServicio.exito(`Cupón "${val.codigo}" activado (${textoRegla}).`);
      this.cancelarEdicionCupon();
      await this.cargarCupones();
    } else {
      this.toastServicio.error(res.error || 'Error al crear cupón.');
    }
  }

  toggleSeleccionLog(id: string): void {
    this.seleccionLogs.update((set) => {
      const nuevo = new Set(set);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  toggleTodosLogs(): void {
    const todos = this.adminServicio.auditLogs().map((l) => l.id);
    this.seleccionLogs.update((set) => {
      if (set.size === todos.length && todos.length > 0) return new Set();
      return new Set(todos);
    });
  }

  toggleSeleccionFuncion(id: string): void {
    this.seleccionFunciones.update((set) => {
      const nuevo = new Set(set);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  toggleTodasFunciones(): void {
    const todos = this.funcionesProgramadas().map((f) => f.id);
    this.seleccionFunciones.update((set) => {
      if (set.size === todos.length && todos.length > 0) return new Set();
      return new Set(todos);
    });
  }

  toggleSeleccionCandy(id: string): void {
    this.seleccionCandy.update((set) => {
      const nuevo = new Set(set);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  toggleTodosCandy(): void {
    const todos = this.candyServicio.productosCandy().map((p) => p.id);
    this.seleccionCandy.update((set) => {
      if (set.size === todos.length && todos.length > 0) return new Set();
      return new Set(todos);
    });
  }

  toggleSeleccionCupon(id: string): void {
    this.seleccionCupones.update((set) => {
      const nuevo = new Set(set);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  toggleTodosCupones(): void {
    const todos = this.cupones().map((c) => c.id);
    this.seleccionCupones.update((set) => {
      if (set.size === todos.length && todos.length > 0) return new Set();
      return new Set(todos);
    });
  }

  solicitarEliminacionLote(tipo: 'logs' | 'funciones' | 'candy' | 'cupones'): void {
    let cant = 0;
    let mensaje = '';
    if (tipo === 'logs') {
      cant = this.seleccionLogs().size;
      mensaje = `¿Deseas eliminar definitivamente ${cant} registros del log de auditoría?`;
    } else if (tipo === 'funciones') {
      cant = this.seleccionFunciones().size;
      mensaje = `¿Deseas cancelar ${cant} funciones programadas? (Solo se cancelarán aquellas con 0 entradas vendidas).`;
    } else if (tipo === 'candy') {
      cant = this.seleccionCandy().size;
      mensaje = `¿Deseas retirar ${cant} productos del catálogo del Candy Bar?`;
    } else if (tipo === 'cupones') {
      cant = this.seleccionCupones().size;
      mensaje = `¿Deseas eliminar ${cant} cupones de descuento del sistema?`;
    }

    if (cant === 0) {
      this.toastServicio.error('No has seleccionado ningún elemento para eliminar.');
      return;
    }

    this.modalConfirmacion.set({ tipo, cantidad: cant, mensaje });
  }

  cancelarEliminacionLote(): void {
    this.modalConfirmacion.set(null);
  }

  async ejecutarEliminacionLote(): Promise<void> {
    const modal = this.modalConfirmacion();
    if (!modal) return;
    this.modalConfirmacion.set(null);

    const usuario = this.authServicio.usuario();

    if (modal.tipo === 'logs') {
      const ids = Array.from(this.seleccionLogs());
      await this.adminServicio.eliminarAuditLogsEnLote(ids);
      this.seleccionLogs.set(new Set());
      this.toastServicio.exito(`${ids.length} registros de auditoría eliminados.`);
    } else if (modal.tipo === 'funciones') {
      const ids = Array.from(this.seleccionFunciones());
      const res = await this.adminServicio.eliminarFuncionesEnLote(ids, usuario?.id ?? null);
      this.seleccionFunciones.set(new Set());
      await Promise.all([
        this.cargarFuncionesProgramadas(),
        this.catalogoServicio.cargarCatalogo()
      ]);
      if (res.eliminadas > 0) {
        this.toastServicio.exito(`${res.eliminadas} función(es) eliminada(s) correctamente.`);
      }
      if (res.bloqueadas > 0) {
        this.toastServicio.error(
          res.errores[0] || `${res.bloqueadas} función(es) no pudieron eliminarse de la base de datos.`
        );
      }
    } else if (modal.tipo === 'candy') {
      const ids = Array.from(this.seleccionCandy());
      await this.adminServicio.eliminarProductosCandyEnLote(ids, usuario?.id ?? null);
      this.candyServicio.productosCandy.update((lista) => lista.filter((p) => !ids.includes(p.id)));
      this.seleccionCandy.set(new Set());
      this.toastServicio.exito(`${ids.length} productos eliminados del Candy Bar.`);
    } else if (modal.tipo === 'cupones') {
      const ids = Array.from(this.seleccionCupones());
      await this.adminServicio.eliminarCuponesEnLote(ids, usuario?.id ?? null);
      this.cupones.update((lista) => lista.filter((c) => !ids.includes(c.id)));
      this.seleccionCupones.set(new Set());
      this.toastServicio.exito(`${ids.length} cupones eliminados del sistema.`);
    } else if (modal.tipo === 'rol' && modal.rolId) {
      const res = await this.adminServicio.eliminarRolPersonalizado(
        modal.rolId,
        modal.rolNombre || '',
        usuario?.id ?? null
      );
      if (res.exito) {
        if (this.rolEditandoId() === modal.rolId) {
          this.cancelarEdicionRol();
        }
        this.toastServicio.exito(`Rol "${modal.rolNombre}" eliminado correctamente.`);
      } else {
        this.toastServicio.error(res.error || 'No se pudo eliminar el rol personalizado.');
      }
    } else if (modal.tipo === 'pelicula' && modal.peliculaId) {
      const res = await this.adminServicio.eliminarPeliculaEnSupabase(
        modal.peliculaId,
        modal.peliculaTitulo || '',
        usuario?.id ?? null
      );
      if (res.exito) {
        this.catalogoServicio.peliculas.update((lista) => lista.filter((p) => p.id !== modal.peliculaId));
        this.catalogoServicio.top3Peliculas.update((lista) => lista.filter((p) => p.id !== modal.peliculaId));
        this.catalogoServicio.preventas.update((lista) => lista.filter((p) => p.id !== modal.peliculaId));
        this.catalogoServicio.proximamente.update((lista) => lista.filter((p) => p.id !== modal.peliculaId));
        this.catalogoServicio.todasLasPeliculas.update((lista) => lista.filter((p) => p.id !== modal.peliculaId));
        if (this.peliculaEditandoId() === modal.peliculaId) {
          this.cancelarEdicionPelicula();
        }
        this.toastServicio.exito(`Película "${modal.peliculaTitulo}" eliminada del catálogo.`);
      } else {
        this.toastServicio.error(res.error || 'No se pudo eliminar la película.');
      }
    }
  }

  exportarExcel(): void {
    void this.adminServicio.exportarReporteExcel();
    this.toastServicio.exito('Reporte de ventas exportado en formato CSV/Excel.');
  }

  async exportarPdf(): Promise<void> {
    await this.adminServicio.exportarReportePdf(this.metricas());
    this.toastServicio.exito('Reporte estadístico descargado en formato PDF.');
  }
}
