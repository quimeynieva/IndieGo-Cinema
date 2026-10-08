import { Component, inject, signal, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe, JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../services/admin.service';
import { CatalogoService } from '../../services/catalogo.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { LogAuditoria, ReporteMetricas } from '../../models/admin.model';
import { Pelicula } from '../../models/pelicula.model';
import { FuncionCine, SalaCine } from '../../models/funcion.model';
import { ProductoCandy, CuponDescuento } from '../../models/candy.model';

type TabAdmin = 'reportes' | 'auditoria' | 'funciones' | 'peliculas' | 'salas' | 'candy' | 'cupones';

@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe, JsonPipe],
  templateUrl: './admin-dashboard.component.html'
})
export class AdminDashboardComponent implements OnInit {
  readonly adminServicio = inject(AdminService);
  readonly catalogoServicio = inject(CatalogoService);
  readonly candyServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);

  readonly pestanaActiva = signal<TabAdmin>('reportes');
  readonly cargando = signal<boolean>(false);

  readonly metricas = signal<ReporteMetricas | null>(null);

  readonly formFuncion = {
    movieId: '',
    fecha: '2026-10-08',
    hora: '18:00',
    duracionMinutos: 120,
    precioBase: 4500,
    precioVip: 6000,
    formato: '2D' as '2D' | '3D' | '4D',
    idioma: 'Subtitulada' as const
  };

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

  readonly formPelicula = {
    titulo: '',
    sinopsis: '',
    duracionMinutos: 110,
    restriccionEdad: 0,
    estrenoFecha: '',
    generosTexto: 'Drama, Suspenso'
  };

  readonly formSala = {
    nombre: '',
    capacidad: 518
  };

  readonly formCandy = {
    nombre: '',
    categoria: 'Pochoclos' as const,
    precio: 2500,
    puntosCosto: 250,
    isCombo: false
  };

  readonly formCupon = {
    codigo: '',
    porcentaje: 15,
    edadMinima: 0,
    isFirstPurchase: false,
    tipoLimite: 'ilimitado' as 'ilimitado' | 'unica_vez'
  };

  readonly cupones = signal<CuponDescuento[]>([]);

  async ngOnInit(): Promise<void> {
    await this.cargarTodo();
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

  async crearFuncion(): Promise<void> {
    this.colisionHorariaMensaje.set(null);
    if (!this.formFuncion.movieId || !this.formFuncion.fecha || !this.formFuncion.hora) {
      this.toastServicio.error('Selecciona una película, fecha y hora de inicio.');
      return;
    }

    const fechaHoraInicio = `${this.formFuncion.fecha}T${this.formFuncion.hora}:00`;
    const usuario = this.authServicio.usuario();
    const pelicula =
      this.catalogoServicio.todasLasPeliculas().find((p) => p.id === this.formFuncion.movieId) ||
      this.catalogoServicio.peliculas().find((p) => p.id === this.formFuncion.movieId);
    const duracion = pelicula ? pelicula.duracion_minutos : this.formFuncion.duracionMinutos;

    const res = await this.adminServicio.crearFuncionConAutoAsignacion(
      this.formFuncion.movieId,
      fechaHoraInicio,
      duracion,
      this.formFuncion.precioBase,
      this.formFuncion.precioVip,
      this.formFuncion.formato,
      this.formFuncion.idioma,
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
    if (!this.formPelicula.titulo) {
      this.toastServicio.error('El título de la película es requerido.');
      return;
    }

    const generosArray = this.formPelicula.generosTexto
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g.length > 0);

    const nueva: Pelicula = {
      id: `peli-${Date.now()}`,
      titulo: this.formPelicula.titulo,
      sinopsis: this.formPelicula.sinopsis,
      duracion_minutos: this.formPelicula.duracionMinutos,
      restriccion_edad: Number(this.formPelicula.restriccionEdad),
      estreno_fecha: this.formPelicula.estrenoFecha || new Date().toISOString().split('T')[0],
      generos: generosArray
    };

    this.catalogoServicio.peliculas.update((lista) => [...lista, nueva]);
    await this.adminServicio.registrarAuditLog(
      'Creó película',
      { titulo: nueva.titulo, duracion: nueva.duracion_minutos },
      this.authServicio.usuario()?.id ?? null
    );

    this.toastServicio.exito(`Película "${nueva.titulo}" añadida al archivo.`);
    this.formPelicula.titulo = '';
    this.formPelicula.sinopsis = '';
  }

  async crearSala(): Promise<void> {
    if (!this.formSala.nombre) {
      this.toastServicio.error('El nombre de la sala es obligatorio.');
      return;
    }

    const creada = await this.adminServicio.crearSala(
      this.formSala.nombre,
      this.formSala.capacidad,
      this.authServicio.usuario()?.id ?? null
    );

    if (creada) {
      this.toastServicio.exito(`Sala "${creada.nombre}" configurada con 518 butacas generadas.`);
      this.formSala.nombre = '';
    } else {
      this.toastServicio.info(`Sala "${this.formSala.nombre}" agregada.`);
    }
  }

  async crearProductoCandy(): Promise<void> {
    if (!this.formCandy.nombre) {
      this.toastServicio.error('Ingresa el nombre del producto.');
      return;
    }

    const nuevo: ProductoCandy = {
      id: `candy-${Date.now()}`,
      nombre: this.formCandy.nombre,
      categoria: this.formCandy.categoria,
      precio: this.formCandy.precio,
      puntos_costo: this.formCandy.puntosCosto,
      is_combo: this.formCandy.isCombo,
      activo: true
    };

    this.candyServicio.productosCandy.update((prods) => [...prods, nuevo]);
    await this.adminServicio.registrarAuditLog(
      'Creó producto candy',
      { nombre: nuevo.nombre, precio: nuevo.precio, puntos_costo: nuevo.puntos_costo, categoria: nuevo.categoria },
      this.authServicio.usuario()?.id ?? null
    );

    this.toastServicio.exito(`Producto "${nuevo.nombre}" añadido al mostrador.`);
    this.formCandy.nombre = '';
  }

  async guardarCambiosCandy(prod: ProductoCandy): Promise<void> {
    const usuario = this.authServicio.usuario();
    const res = await this.adminServicio.actualizarProductoCandy(
      prod.id,
      Number(prod.precio),
      Number(prod.puntos_costo || 0),
      usuario?.id ?? null
    );

    if (res.exito) {
      this.toastServicio.exito(`Valores guardados para "${prod.nombre}": $${prod.precio} / ${prod.puntos_costo || 0} pts.`);
      await this.candyServicio.cargarProductosCandy();
    } else {
      this.toastServicio.error(res.error || 'Error al guardar los cambios del producto.');
    }
  }

  async crearCupon(): Promise<void> {
    if (!this.formCupon.codigo) {
      this.toastServicio.error('Ingresa el código del cupón.');
      return;
    }

    const cod = this.formCupon.codigo.trim().toUpperCase();
    const usuario = this.authServicio.usuario();
    const limite = this.formCupon.tipoLimite === 'unica_vez' ? 1 : undefined;

    const res = await this.adminServicio.crearCupon(
      {
        codigo: cod,
        porcentaje: this.formCupon.porcentaje,
        edad_minima: this.formCupon.edadMinima,
        is_first_purchase: this.formCupon.isFirstPurchase,
        limite_usos: limite
      },
      usuario?.id ?? null
    );

    if (res.exito) {
      this.toastServicio.exito(`Cupón "${cod}" activado (${limite === 1 ? 'Única vez' : 'Uso Ilimitado'}).`);
      this.formCupon.codigo = '';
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
    this.adminServicio.exportarReporteExcel();
    this.toastServicio.exito('Reporte de ventas exportado en formato CSV/Excel.');
  }

  exportarPdf(): void {
    window.print();
  }
}
