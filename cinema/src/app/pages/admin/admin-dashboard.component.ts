import { Component, inject, signal, OnInit } from '@angular/core';
import { CurrencyPipe, DatePipe, JsonPipe } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminService } from '../../services/admin.service';
import { CatalogoService } from '../../services/catalogo.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { ReporteMetricas } from '../../models/admin.model';
import { Pelicula } from '../../models/pelicula.model';
import { FuncionCine, SalaCine, FormatoProyeccion, IdiomaProyeccion } from '../../models/funcion.model';
import { ProductoCandy, CuponDescuento, CategoriaCandy } from '../../models/candy.model';
import {
  CODIGO_CUPON_REGEX,
  numeroValidoValidator,
  preciosFuncionValidator,
  fechaCoherenteValidator
} from '../../utils/validadores';

type TabAdmin = 'reportes' | 'auditoria' | 'funciones' | 'peliculas' | 'salas' | 'candy' | 'cupones';

@Component({
  selector: 'app-admin-dashboard',
  imports: [FormsModule, ReactiveFormsModule, CurrencyPipe, DatePipe, JsonPipe, NavbarComponent],
  templateUrl: './admin-dashboard.component.html'
})
export class AdminDashboardComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly adminServicio = inject(AdminService);
  readonly catalogoServicio = inject(CatalogoService);
  readonly candyServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);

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

  readonly horariosPredeterminados = ['14:00', '16:30', '18:00', '19:30', '21:00', '22:30', '23:45'];
  readonly colisionHorariaMensaje = signal<string | null>(null);
  readonly funcionesProgramadas = signal<(FuncionCine & { ticketsVendidos: number; movie?: Pelicula; sala?: SalaCine })[]>([]);

  readonly seleccionLogs = signal<Set<string>>(new Set());
  readonly seleccionFunciones = signal<Set<string>>(new Set());
  readonly seleccionCandy = signal<Set<string>>(new Set());
  readonly seleccionCupones = signal<Set<string>>(new Set());

  readonly modalConfirmacion = signal<{
    tipo: 'logs' | 'funciones' | 'candy' | 'cupones';
    cantidad: number;
    mensaje: string;
  } | null>(null);

  readonly cupones = signal<CuponDescuento[]>([]);

  readonly formFuncion = this.fb.nonNullable.group(
    {
      movieId: ['', [Validators.required]],
      fecha: ['2026-10-08', [Validators.required, fechaCoherenteValidator(2026, 2035)]],
      hora: ['18:00', [Validators.required, Validators.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)]],
      precioBase: [4500, [Validators.required, numeroValidoValidator(1, 1000000)]],
      precioVip: [6000, [Validators.required, numeroValidoValidator(1, 1000000)]],
      formato: ['2D' as FormatoProyeccion, [Validators.required]],
      idioma: ['Subtitulada' as IdiomaProyeccion, [Validators.required]]
    },
    { validators: [preciosFuncionValidator()] }
  );

  readonly formPelicula = this.fb.nonNullable.group({
    titulo: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    sinopsis: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(1000)]],
    duracionMinutos: [110, [Validators.required, numeroValidoValidator(15, 480)]],
    restriccionEdad: [0, [Validators.required]],
    estrenoFecha: ['2026-10-10', [Validators.required, fechaCoherenteValidator(1900, 2035)]],
    generosTexto: ['Drama, Suspenso', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]]
  });

  readonly formSala = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
    capacidad: [518, [Validators.required, numeroValidoValidator(10, 2000)]]
  });

  readonly formCandy = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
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
    isFirstPurchase: [false],
    tipoLimite: ['ilimitado' as 'ilimitado' | 'unica_vez', [Validators.required]]
  });

  async ngOnInit(): Promise<void> {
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
    const [met] = await Promise.all([
      this.adminServicio.obtenerMetricasReportes(),
      this.adminServicio.cargarAuditLogs(),
      this.adminServicio.obtenerSalas(),
      this.catalogoServicio.cargarCatalogo(),
      this.candyServicio.cargarProductosCandy(),
      this.cargarFuncionesProgramadas(),
      this.cargarCupones()
    ]);
    this.metricas.set(met);
    this.cargando.set(false);
  }

  async cargarFuncionesProgramadas(): Promise<void> {
    const lista = await this.adminServicio.obtenerFuncionesProgramadas();
    this.funcionesProgramadas.set(lista as (FuncionCine & { ticketsVendidos: number; movie?: Pelicula; sala?: SalaCine })[]);
  }

  async cargarCupones(): Promise<void> {
    const lista = await this.adminServicio.obtenerCupones();
    this.cupones.set(lista);
  }

  cambiarPestana(tab: TabAdmin): void {
    this.pestanaActiva.set(tab);
  }

  seleccionarHoraRapida(hora: string): void {
    this.formFuncion.controls.hora.setValue(hora);
    this.formFuncion.controls.hora.markAsTouched();
  }

  async crearFuncion(): Promise<void> {
    this.colisionHorariaMensaje.set(null);
    if (this.formFuncion.invalid) {
      this.formFuncion.markAllAsTouched();
      if (this.formFuncion.errors?.['vipMenorQueBase']) {
        this.toastServicio.error('El precio VIP no puede ser menor que el precio base.');
      } else {
        this.toastServicio.error('Revisa los campos obligatorios y valores numéricos de la función.');
      }
      return;
    }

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
      await this.cargarFuncionesProgramadas();
      await this.cargarTodo();
    } else {
      const err = res.error || 'Colisión horaria detectada: todas las salas se encuentran ocupadas o en ventana de limpieza de 30 minutos.';
      this.colisionHorariaMensaje.set(err);
      this.toastServicio.error(err);
    }
  }

  async cancelarFuncion(funcionId: string): Promise<void> {
    const usuario = this.authServicio.usuario();
    const res = await this.adminServicio.cancelarFuncion(funcionId, usuario?.id ?? null);
    if (res.exito) {
      this.toastServicio.exito('Función cancelada correctamente.');
      await this.cargarFuncionesProgramadas();
    } else {
      this.toastServicio.error(res.error || 'No se puede cancelar la función.');
    }
  }

  async crearPelicula(): Promise<void> {
    this.formPelicula.patchValue({
      titulo: this.formPelicula.controls.titulo.value.trim(),
      sinopsis: this.formPelicula.controls.sinopsis.value.trim(),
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

    const nueva: Pelicula = {
      id: `peli-${Date.now()}`,
      titulo: val.titulo,
      sinopsis: val.sinopsis,
      duracion_minutos: Number(val.duracionMinutos),
      restriccion_edad: Number(val.restriccionEdad),
      estreno_fecha: val.estrenoFecha,
      generos: generosArray
    };

    this.catalogoServicio.peliculas.update((lista) => [...lista, nueva]);
    this.catalogoServicio.todasLasPeliculas.update((lista) => [...lista, nueva]);
    await this.adminServicio.registrarAuditLog(
      'Creó película',
      { titulo: nueva.titulo, duracion: nueva.duracion_minutos },
      this.authServicio.usuario()?.id ?? null
    );

    this.toastServicio.exito(`Película "${nueva.titulo}" añadida al archivo.`);
    this.formPelicula.reset({
      titulo: '',
      sinopsis: '',
      duracionMinutos: 110,
      restriccionEdad: 0,
      estrenoFecha: '2026-10-10',
      generosTexto: 'Drama, Suspenso'
    });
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

  async crearCupon(): Promise<void> {
    this.formCupon.controls.codigo.setValue(this.formCupon.controls.codigo.value.trim().toUpperCase());

    if (this.formCupon.invalid) {
      this.formCupon.markAllAsTouched();
      this.toastServicio.error('Por favor, corrige los datos del cupón antes de activarlo.');
      return;
    }

    const val = this.formCupon.getRawValue();
    const usuario = this.authServicio.usuario();
    const limite = val.tipoLimite === 'unica_vez' ? 1 : undefined;

    const res = await this.adminServicio.crearCupon(
      {
        codigo: val.codigo,
        porcentaje: Number(val.porcentaje),
        edad_minima: Number(val.edadMinima),
        is_first_purchase: val.isFirstPurchase,
        limite_usos: limite
      },
      usuario?.id ?? null
    );

    if (res.exito) {
      this.toastServicio.exito(`Cupón "${val.codigo}" activado (${limite === 1 ? 'Única vez' : 'Uso Ilimitado'}).`);
      this.formCupon.reset({
        codigo: '',
        porcentaje: 15,
        edadMinima: 0,
        isFirstPurchase: false,
        tipoLimite: 'ilimitado'
      });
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
      await this.cargarFuncionesProgramadas();
      if (res.eliminadas > 0) {
        this.toastServicio.exito(`${res.eliminadas} funciones canceladas correctamente.`);
      }
      if (res.bloqueadas > 0) {
        this.toastServicio.info(`${res.bloqueadas} funciones no pudieron cancelarse por poseer entradas vendidas.`);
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
    }
  }

  exportarExcel(): void {
    void this.adminServicio.exportarReporteExcel();
    this.toastServicio.exito('Reporte de ventas exportado en formato CSV/Excel.');
  }

  exportarPdf(): void {
    window.print();
  }
}
