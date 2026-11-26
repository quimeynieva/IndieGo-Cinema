import { Injectable, inject, signal, computed, effect, WritableSignal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { ListaEsperaService } from './lista-espera.service';
import { ToastService } from './toast.service';
import { formatearErrorAmigable } from '../utils/errores';
import { FuncionCine } from '../models/funcion.model';
import { Pelicula } from '../models/pelicula.model';
import { ButacaConEstado } from '../models/butaca.model';
import { PerfilUsuario } from '../models/usuario.model';
import { ProductoCandy, ItemCarritoCandy, CuponDescuento, TicketGenerado } from '../models/candy.model';
import { calcularEdad } from '../utils/validadores';

@Injectable({
  providedIn: 'root'
})
export class CandyCarritoService {
  private readonly supabaseServicio = inject(SupabaseService);
  private readonly listaEsperaServicio = inject(ListaEsperaService);
  private readonly toastServicio = inject(ToastService);

  private canalFuncionRealtime: RealtimeChannel | null = null;
  private funcionSuscriptaId: string | null = null;

  readonly ultimoMotivoPurga = signal<'cancelada' | 'ocupadas' | null>(null);

  readonly productosCandy: WritableSignal<ProductoCandy[]> = signal<ProductoCandy[]>([]);
  readonly cargandoProductos: WritableSignal<boolean> = signal<boolean>(false);

  readonly funcion = signal<FuncionCine | null>(null);
  readonly pelicula = signal<Pelicula | null>(null);
  readonly butacasSeleccionadas = signal<ButacaConEstado[]>([]);
  readonly itemsCandy = signal<ItemCarritoCandy[]>([]);

  readonly cuponAplicado = signal<CuponDescuento | null>(null);
  readonly usarSaldoCredito = signal<boolean>(false);

  readonly ultimoTicket = signal<TicketGenerado | null>(null);
  readonly modalTicketAbierto = signal<boolean>(false);

  readonly totalItems = computed<number>(() => {
    return this.butacasSeleccionadas().length + this.itemsCandy().reduce((acc, i) => acc + i.cantidad, 0);
  });

  abrirModalTicket(): void {
    this.modalTicketAbierto.set(true);
    void this.sincronizarButacasDisponibles();
  }

  cerrarModalTicket(): void {
    this.modalTicketAbierto.set(false);
  }

  toggleModalTicket(): void {
    this.modalTicketAbierto.update((v) => !v);
  }

  readonly subtotalButacas = computed<number>(() => {
    return this.butacasSeleccionadas().reduce((acc, b) => acc + b.precio, 0);
  });

  readonly subtotalCandy = computed<number>(() => {
    return this.itemsCandy().reduce(
      (acc, item) => acc + item.producto.precio * item.cantidad,
      0
    );
  });

  readonly subtotalBruto = computed<number>(() => {
    return this.subtotalButacas() + this.subtotalCandy();
  });

  readonly montoDescuentoCupon = computed<number>(() => {
    const cupon = this.cuponAplicado();
    if (!cupon) return 0;
    return Math.round((this.subtotalBruto() * cupon.porcentaje) / 100);
  });

  readonly baseConCupon = computed<number>(() => {
    return Math.max(0, this.subtotalBruto() - this.montoDescuentoCupon());
  });

  calcularDescuentoSaldo(saldoDisponible: number): number {
    if (!this.usarSaldoCredito() || saldoDisponible <= 0) return 0;
    return Math.min(saldoDisponible, this.baseConCupon());
  }

  private readonly productosFallback: ProductoCandy[] = [
    {
      id: 'candy-01',
      nombre: 'Combo VHS Clásico (Balde Pochoclos + 2 Gaseosas + Chocolatín)',
      categoria: 'Combos',
      precio: 5200,
      is_combo: true,
      puntos_costo: 500,
      activo: true
    },
    {
      id: 'candy-02',
      nombre: 'Combo Retro Gamer (Pochoclos Medianos + Gaseosa + Nachos con Queso)',
      categoria: 'Combos',
      precio: 4800,
      is_combo: true,
      puntos_costo: 450,
      activo: true
    },
    {
      id: 'candy-03',
      nombre: 'Balde Pochoclos Gigante (Mantecosos al Estilo 80s)',
      categoria: 'Pochoclos',
      precio: 3200,
      is_combo: false,
      puntos_costo: 300,
      activo: true
    },
    {
      id: 'candy-04',
      nombre: 'Bolsa Pochoclos Dulces Tradicionales',
      categoria: 'Pochoclos',
      precio: 2800,
      is_combo: false,
      puntos_costo: 250,
      activo: true
    },
    {
      id: 'candy-05',
      nombre: 'Gaseosa Cola Vintage 750ml',
      categoria: 'Bebidas',
      precio: 1800,
      is_combo: false,
      puntos_costo: 150,
      activo: true
    },
    {
      id: 'candy-06',
      nombre: 'Gaseosa Lima-Limón Refrescante 750ml',
      categoria: 'Bebidas',
      precio: 1800,
      is_combo: false,
      puntos_costo: 150,
      activo: true
    },
    {
      id: 'candy-07',
      nombre: 'Agua Mineral de Manantial 500ml',
      categoria: 'Bebidas',
      precio: 1200,
      is_combo: false,
      puntos_costo: 100,
      activo: true
    },
    {
      id: 'candy-08',
      nombre: 'Chocolatín con Maní Retro',
      categoria: 'Golosinas',
      precio: 1400,
      is_combo: false,
      puntos_costo: 120,
      activo: true
    },
    {
      id: 'candy-09',
      nombre: 'Caramelos Ácidos Cinta VHS',
      categoria: 'Golosinas',
      precio: 1100,
      is_combo: false,
      puntos_costo: 90,
      activo: true
    }
  ];

  constructor() {
    this.cargarProductosCandy();
    this.restaurarEstadoAlmacenado();
    void this.sincronizarButacasDisponibles();

    effect(() => {
      const fn = this.funcion();
      const tieneButacas = this.butacasSeleccionadas().length > 0;
      const esUuid = fn?.id ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fn.id) : false;

      if (fn && tieneButacas && esUuid && fn.id !== this.funcionSuscriptaId) {
        this.suscribirRealtimeFuncion(fn.id);
      } else if ((!fn || !tieneButacas || !esUuid) && this.funcionSuscriptaId) {
        this.desuscribirRealtimeFuncion();
      }
    });
  }

  private suscribirRealtimeFuncion(funcionId: string): void {
    this.desuscribirRealtimeFuncion();
    this.funcionSuscriptaId = funcionId;

    this.canalFuncionRealtime = this.supabaseServicio.cliente
      .channel(`carrito-funcion-${funcionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'functions',
          filter: `id=eq.${funcionId}`
        },
        (payload) => {
          const evento = payload.eventType;
          const nuevo = payload.new as Record<string, unknown> | null;
          if (evento === 'DELETE' || (evento === 'UPDATE' && nuevo?.['estado'] === 'cancelada')) {
            this.purgarFuncionCancelada(funcionId, true);
          }
        }
      )
      .subscribe();
  }

  private desuscribirRealtimeFuncion(): void {
    this.funcionSuscriptaId = null;
    if (this.canalFuncionRealtime) {
      void this.supabaseServicio.cliente.removeChannel(this.canalFuncionRealtime);
      this.canalFuncionRealtime = null;
    }
  }

  purgarFuncionCancelada(funcionId: string, notificar: boolean = true): boolean {
    const fnActual = this.funcion();
    if (!fnActual || fnActual.id !== funcionId) return false;

    const teniaEntradas = this.butacasSeleccionadas().length > 0;
    this.butacasSeleccionadas.set([]);
    this.funcion.set(null);
    this.pelicula.set(null);
    if (this.itemsCandy().length === 0) {
      this.cuponAplicado.set(null);
      this.usarSaldoCredito.set(false);
    }
    this.ultimoMotivoPurga.set('cancelada');
    this.guardarEstadoAlmacenado();
    this.desuscribirRealtimeFuncion();

    if (notificar && teniaEntradas) {
      this.toastServicio.error(
        'La función que tenías en tu carrito fue cancelada o eliminada. Se quitaron esas entradas automáticamente.',
        5500
      );
    }
    return teniaEntradas;
  }

  private restaurarEstadoAlmacenado(): void {
    try {
      localStorage.removeItem('indiego_carrito_estado');
      const data = sessionStorage.getItem('indiego_carrito_estado');
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed.funcion) this.funcion.set(parsed.funcion);
        if (parsed.pelicula) this.pelicula.set(parsed.pelicula);
        if (parsed.butacas) this.butacasSeleccionadas.set(parsed.butacas);
        if (parsed.itemsCandy) this.itemsCandy.set(parsed.itemsCandy);
      }
    } catch {
    }
  }

  private guardarEstadoAlmacenado(): void {
    try {
      const obj = {
        funcion: this.funcion(),
        pelicula: this.pelicula(),
        butacas: this.butacasSeleccionadas(),
        itemsCandy: this.itemsCandy()
      };
      sessionStorage.setItem('indiego_carrito_estado', JSON.stringify(obj));
    } catch {
    }
  }

  limpiarCarritoCompleto(): void {
    this.butacasSeleccionadas.set([]);
    this.itemsCandy.set([]);
    this.funcion.set(null);
    this.pelicula.set(null);
    this.cuponAplicado.set(null);
    this.usarSaldoCredito.set(false);
    try {
      sessionStorage.removeItem('indiego_carrito_estado');
      localStorage.removeItem('indiego_carrito_estado');
    } catch {
    }
  }

  async sincronizarButacasDisponibles(notificarCancelacion: boolean = true): Promise<number> {
    this.ultimoMotivoPurga.set(null);
    const fn = this.funcion();
    const butacas = this.butacasSeleccionadas();
    if (!fn) return 0;

    const esUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
    if (!esUuid(fn.id)) {
      const eliminadas = butacas.length;
      this.butacasSeleccionadas.set([]);
      this.funcion.set(null);
      this.pelicula.set(null);
      this.ultimoMotivoPurga.set('cancelada');
      this.guardarEstadoAlmacenado();
      return eliminadas;
    }

    const seatIds = butacas.map((b) => b.id).filter(esUuid);

    let ocupadasSet = new Set<string>();
    let funcionActiva = true;

    try {
      const { data: fnDb, error: fnErr } = await this.supabaseServicio.cliente
        .from('functions')
        .select('id, estado')
        .eq('id', fn.id)
        .maybeSingle();

      if (!fnErr && (!fnDb || fnDb.estado === 'cancelada')) {
        funcionActiva = false;
      } else if (seatIds.length > 0) {
        const { data, error } = await this.supabaseServicio.cliente.rpc('verificar_butacas_ocupadas_funcion', {
          p_function_id: fn.id,
          p_seat_ids: seatIds
        });

        if (!error && data) {
          const res = data as { funcion_activa?: boolean; seat_ids_ocupadas?: string[] };
          if (res.funcion_activa === false) {
            funcionActiva = false;
          }
          if (Array.isArray(res.seat_ids_ocupadas)) {
            ocupadasSet = new Set(res.seat_ids_ocupadas.map(String));
          }
        } else {
          const { data: ticketsData } = await this.supabaseServicio.cliente
            .from('tickets')
            .select('seat_id')
            .eq('function_id', fn.id)
            .in('seat_id', seatIds)
            .in('status', ['activa', 'validada']);

          if (ticketsData) {
            for (const t of ticketsData as Array<{ seat_id: string }>) {
              ocupadasSet.add(String(t.seat_id));
            }
          }
        }
      }
    } catch {
      return 0;
    }

    if (!funcionActiva) {
      const eliminadas = butacas.length;
      this.purgarFuncionCancelada(fn.id, notificarCancelacion);
      return eliminadas;
    }

    if (ocupadasSet.size > 0 && butacas.length > 0) {
      const restantes = butacas.filter((b) => !ocupadasSet.has(b.id));
      const eliminadas = butacas.length - restantes.length;
      if (eliminadas > 0) {
        this.butacasSeleccionadas.set(restantes);
        if (restantes.length === 0) {
          this.funcion.set(null);
          this.pelicula.set(null);
        }
        this.ultimoMotivoPurga.set('ocupadas');
        this.guardarEstadoAlmacenado();
        return eliminadas;
      }
    }

    return 0;
  }

  async cargarProductosCandy(): Promise<void> {
    this.cargandoProductos.set(true);

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('candy_products')
        .select('*')
        .eq('activo', true)
        .order('categoria', { ascending: true });

      if (!error && data && data.length > 0) {
        this.productosCandy.set(data as ProductoCandy[]);
      } else {
        this.productosCandy.set(this.productosFallback);
      }
    } catch {
      this.productosCandy.set(this.productosFallback);
    } finally {
      this.cargandoProductos.set(false);
    }
  }

  establecerSeleccion(
    butacas: ButacaConEstado[],
    funcion: FuncionCine | null,
    pelicula: Pelicula | null
  ): void {
    if (funcion) {
      if (!funcion.formato) funcion.formato = '2D';
      if (!funcion.idioma) funcion.idioma = 'Subtitulada';
      if (!funcion.fecha_hora_inicio) funcion.fecha_hora_inicio = new Date().toISOString();
    }
    this.butacasSeleccionadas.set(butacas);
    this.funcion.set(funcion);
    this.pelicula.set(pelicula);
    this.guardarEstadoAlmacenado();
  }

  agregarProductoCandy(producto: ProductoCandy): void {
    this.itemsCandy.update((items) => {
      const index = items.findIndex((i) => i.producto.id === producto.id);
      if (index >= 0) {
        const clon = [...items];
        clon[index] = { ...clon[index], cantidad: clon[index].cantidad + 1 };
        return clon;
      }
      return [...items, { producto, cantidad: 1 }];
    });
    this.guardarEstadoAlmacenado();
  }

  agregarProductoCanjeado(producto: ProductoCandy): void {
    const productoGratis: ProductoCandy = {
      ...producto,
      id: `${producto.id}-canje-${Date.now()}`,
      nombre: `[CANJE CLUB] ${producto.nombre}`,
      precio: 0
    };
    this.itemsCandy.update((items) => [...items, { producto: productoGratis, cantidad: 1 }]);
    this.guardarEstadoAlmacenado();
  }

  disminuirProductoCandy(productoId: string): void {
    this.itemsCandy.update((items) => {
      const index = items.findIndex((i) => i.producto.id === productoId);
      if (index >= 0) {
        const item = items[index];
        if (item.cantidad > 1) {
          const clon = [...items];
          clon[index] = { ...clon[index], cantidad: item.cantidad - 1 };
          return clon;
        }
        return items.filter((i) => i.producto.id !== productoId);
      }
      return items;
    });
    this.guardarEstadoAlmacenado();
  }

  obtenerCantidadProducto(productoId: string): number {
    const item = this.itemsCandy().find((i) => i.producto.id === productoId);
    return item ? item.cantidad : 0;
  }

  eliminarProductoCandy(productoId: string): void {
    this.itemsCandy.update((items) => items.filter((i) => i.producto.id !== productoId));
    this.guardarEstadoAlmacenado();
  }

  eliminarButaca(butacaId: string): void {
    this.butacasSeleccionadas.update((butacas) =>
      butacas.filter((b) => b.id !== butacaId && `${b.fila}-${b.columna}` !== butacaId)
    );
    this.guardarEstadoAlmacenado();
  }

  eliminarButacaPorIndice(index: number): void {
    this.butacasSeleccionadas.update((butacas) => butacas.filter((_, idx) => idx !== index));
    this.guardarEstadoAlmacenado();
  }

  private obtenerCuponesUsadosLocal(userId: string): string[] {
    try {
      const raw = localStorage.getItem(`indiego_cupones_usados_${userId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  private registrarCuponUsadoLocal(userId: string, codigo: string): void {
    try {
      const actuales = this.obtenerCuponesUsadosLocal(userId);
      if (!actuales.includes(codigo)) {
        localStorage.setItem(`indiego_cupones_usados_${userId}`, JSON.stringify([...actuales, codigo]));
      }
    } catch {
    }
  }

  async obtenerCuponesActivos(): Promise<CuponDescuento[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('coupons')
        .select('*')
        .eq('activo', true)
        .order('porcentaje', { ascending: false });

      if (!error && data) {
        return data as CuponDescuento[];
      }
    } catch {
    }
    return [];
  }

  async validarYAplicarCupon(
    codigoIngresado: string,
    perfil: PerfilUsuario | null
  ): Promise<{ exito: boolean; mensaje: string }> {
    const cod = codigoIngresado.trim().toUpperCase();
    if (!cod) {
      return { exito: false, mensaje: 'Por favor, ingresa un código de cupón.' };
    }

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('coupons')
        .select('*')
        .eq('codigo', cod)
        .eq('activo', true)
        .maybeSingle();

      if (error) {
        return {
          exito: false,
          mensaje: formatearErrorAmigable(error, 'No se pudo verificar el cupón en este momento.')
        };
      }

      const cuponEncontrado = data ? (data as CuponDescuento) : null;

      if (!cuponEncontrado) {
        return { exito: false, mensaje: `El cupón "${cod}" no existe o no se encuentra activo.` };
      }

      if (cuponEncontrado.is_first_purchase) {
        if (!perfil) {
          return {
            exito: false,
            mensaje: 'Iniciá sesión para aplicar este cupón exclusivo de primera compra.'
          };
        }

        const { data: comprasPrevias } = await this.supabaseServicio.cliente
          .from('tickets')
          .select('id')
          .eq('user_profile_id', perfil.id)
          .in('status', ['activa', 'validada'])
          .limit(1);

        if (comprasPrevias && comprasPrevias.length > 0) {
          return {
            exito: false,
            mensaje: 'Este cupón es válido únicamente para tu primera compra.'
          };
        }
      }

      const esUsoUnico =
        cuponEncontrado.limite_usos === 1 ||
        cuponEncontrado.is_first_purchase ||
        cuponEncontrado.codigo.toUpperCase() === 'BIENVENIDA20';

      if (esUsoUnico) {
        if (!perfil) {
          return {
            exito: false,
            mensaje: 'Iniciá sesión para aplicar este cupón de uso único por socio.'
          };
        }

        if (this.obtenerCuponesUsadosLocal(perfil.id).includes(cuponEncontrado.codigo)) {
          return {
            exito: false,
            mensaje: 'Ya utilizaste este cupón anteriormente (válido una única vez por socio).'
          };
        }

        const { data: usoPrevio } = await this.supabaseServicio.cliente
          .from('cupones_usados')
          .select('id')
          .eq('user_id', perfil.id)
          .eq('coupon_code', cuponEncontrado.codigo)
          .limit(1);

        if (usoPrevio && usoPrevio.length > 0) {
          return {
            exito: false,
            mensaje: 'Ya utilizaste este cupón anteriormente (válido una única vez por socio).'
          };
        }
      }

      if (cuponEncontrado.edad_minima > 0) {
        const edad = calcularEdad(perfil?.fecha_nacimiento);
        if (edad === null) {
          return {
            exito: false,
            mensaje: `Este cupón es exclusivo para mayores de ${cuponEncontrado.edad_minima} años. Debes registrar tu fecha de nacimiento.`
          };
        }

        if (edad < cuponEncontrado.edad_minima) {
          return {
            exito: false,
            mensaje: `El cupón "${cod}" es exclusivo para mayores de ${cuponEncontrado.edad_minima} años (tu edad registrada es ${edad} años).`
          };
        }
      }

      this.cuponAplicado.set(cuponEncontrado);
      return {
        exito: true,
        mensaje: `Cupón "${cod}" aplicado: ${cuponEncontrado.porcentaje}% OFF sobre el total.`
      };
    } catch (err) {
      return { exito: false, mensaje: formatearErrorAmigable(err, 'No se pudo verificar el cupón en este momento.') };
    }
  }

  removerCupon(): void {
    this.cuponAplicado.set(null);
  }

  async procesarPago(perfil: PerfilUsuario | null): Promise<{ exito: boolean; error?: string }> {
    const fn = this.funcion();
    const peli = this.pelicula();
    const butacas = this.butacasSeleccionadas();
    const candy = this.itemsCandy();

    if (butacas.length === 0 && candy.length === 0) {
      return { exito: false, error: 'El carrito se encuentra vacío. Selecciona butacas o productos del Candy Bar.' };
    }

    const esSoloCandy = butacas.length === 0 && candy.length > 0;

    if (fn) {
      if (!fn.formato) fn.formato = '2D';
      if (!fn.idioma) fn.idioma = 'Subtitulada';
      if (!fn.fecha_hora_inicio) fn.fecha_hora_inicio = new Date().toISOString();
    }

    const descuentoSaldo = this.calcularDescuentoSaldo(perfil?.saldo_credito ?? 0);
    const montoCupon = this.montoDescuentoCupon();
    const totalAPagar = Math.max(
      0,
      this.subtotalBruto() - montoCupon - descuentoSaldo
    );
    const puntosGanados = Math.floor(totalAPagar);

    const qrToken = `INDIEGO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const candyItemsJson = candy.map((item) => ({
      producto_id: item.producto.id.replace(/-canje-\d+$/, ''),
      nombre: item.producto.nombre,
      cantidad: item.cantidad,
      precio_unitario: item.producto.precio,
      subtotal: item.producto.precio * item.cantidad
    }));

    const esUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

    try {
      const { data: userData, error: userErr } = await this.supabaseServicio.cliente.auth.getUser();
      const userIdReal = userData?.user?.id ?? null;

      if (perfil && (!userIdReal || userErr)) {
        console.error('[ConfirmarCompra]', userErr || { motivo: 'sesion_no_valida_en_servidor', perfilId: perfil.id });
        return {
          exito: false,
          error: 'Tu sesión venció o no está sincronizada con el servidor. Volvé a iniciar sesión para confirmar la compra.'
        };
      }

      if (butacas.length > 0 && fn) {
        if (!esUuid(fn.id) || !esUuid(fn.sala_id)) {
          console.error('[ConfirmarCompra]', { motivo: 'funcion_o_sala_invalida', fn });
          return {
            exito: false,
            error: 'La función seleccionada ya no está disponible. Volvé a elegir un horario en cartelera.'
          };
        }

        let { data: seatsDb, error: seatsDbErr } = await this.supabaseServicio.cliente
          .from('seats')
          .select('id, fila, columna')
          .eq('sala_id', fn.sala_id);

        if (seatsDbErr) {
          console.error('[ConfirmarCompra]', seatsDbErr);
          return {
            exito: false,
            error: formatearErrorAmigable(seatsDbErr, 'No se pudieron verificar las butacas de la sala.')
          };
        }

        if (!seatsDb || seatsDb.length === 0) {
          await this.supabaseServicio.cliente.rpc('generar_matriz_butacas', { p_sala_id: fn.sala_id });
          const reintentoSeats = await this.supabaseServicio.cliente
            .from('seats')
            .select('id, fila, columna')
            .eq('sala_id', fn.sala_id);
          seatsDb = reintentoSeats.data;
        }

        const seatsPorId = new Set<string>();
        const seatsPorCoord = new Map<string, string>();
        if (seatsDb) {
          for (const s of seatsDb as Array<{ id: string; fila: string; columna: number }>) {
            seatsPorId.add(s.id);
            seatsPorCoord.set(`${s.fila}-${s.columna}`, s.id);
          }
        }

        const filasTickets: Array<{
          function_id: string;
          seat_id: string;
          user_profile_id: string | null;
          status: string;
          precio_pagado: number;
          qr_token: string;
          candy_items: typeof candyItemsJson;
        }> = [];

        for (const butaca of butacas) {
          const seatIdReal =
            esUuid(butaca.id) && seatsPorId.has(butaca.id)
              ? butaca.id
              : (seatsPorCoord.get(`${butaca.fila}-${butaca.columna}`) ?? '');

          if (!esUuid(seatIdReal) || !seatsPorId.has(seatIdReal)) {
            console.error('[ConfirmarCompra]', { motivo: 'seat_id_inexistente_en_sala', butaca, sala_id: fn.sala_id });
            return {
              exito: false,
              error: 'Alguna de las butacas seleccionadas no existe en esta sala. Volvé a elegir tus asientos.'
            };
          }

          filasTickets.push({
            function_id: fn.id,
            seat_id: seatIdReal,
            user_profile_id: userIdReal,
            status: 'activa',
            precio_pagado: Number(butaca.precio) || 0,
            qr_token: qrToken,
            candy_items: candyItemsJson
          });
        }

        const { data: insertados, error: insertErr } = await this.supabaseServicio.cliente
          .from('tickets')
          .insert(filasTickets)
          .select('id');

        if (insertErr) {
          console.error('[ConfirmarCompra]', insertErr);
          return {
            exito: false,
            error: formatearErrorAmigable(insertErr, 'No se pudo registrar la entrada en la base de datos.')
          };
        }

        if (!insertados || insertados.length === 0) {
          console.error('[ConfirmarCompra]', { motivo: 'sin_filas_retornadas', filasTickets });
          return {
            exito: false,
            error: 'No se pudo confirmar el guardado de tus entradas. Verificá tu sesión e intentá nuevamente.'
          };
        }

        if (userIdReal) {
          await this.listaEsperaServicio.marcarCompletadoSiCorresponde(fn.id, userIdReal);
        }
      } else {
        const { data: firstFn, error: fnErr } = await this.supabaseServicio.cliente
          .from('functions')
          .select('id, sala_id')
          .limit(1)
          .maybeSingle();

        if (fnErr || !firstFn) {
          console.error('[ConfirmarCompra]', fnErr || 'sin_funciones_disponibles');
          return {
            exito: false,
            error: 'No se encontró una función disponible para registrar el pedido de Candy Bar.'
          };
        }

        let { data: firstSeat, error: seatErr } = await this.supabaseServicio.cliente
          .from('seats')
          .select('id')
          .eq('sala_id', firstFn.sala_id)
          .limit(1)
          .maybeSingle();

        if (!seatErr && !firstSeat) {
          await this.supabaseServicio.cliente.rpc('generar_matriz_butacas', { p_sala_id: firstFn.sala_id });
          const reSeat = await this.supabaseServicio.cliente
            .from('seats')
            .select('id')
            .eq('sala_id', firstFn.sala_id)
            .limit(1)
            .maybeSingle();
          firstSeat = reSeat.data;
          seatErr = reSeat.error;
        }

        if (seatErr || !firstSeat) {
          console.error('[ConfirmarCompra]', seatErr || 'sin_butacas_disponibles');
          return {
            exito: false,
            error: 'No se encontró una butaca de referencia para registrar el pedido de Candy Bar.'
          };
        }

        const { data: candyInsertado, error: candyInsertErr } = await this.supabaseServicio.cliente
          .from('tickets')
          .insert({
            function_id: firstFn.id,
            seat_id: firstSeat.id,
            user_profile_id: userIdReal,
            status: 'activa',
            precio_pagado: Number(totalAPagar) || 0,
            qr_token: qrToken,
            candy_items: candyItemsJson
          })
          .select('id');

        if (candyInsertErr || !candyInsertado || candyInsertado.length === 0) {
          console.error('[ConfirmarCompra]', candyInsertErr || 'sin_filas_candy');
          return {
            exito: false,
            error: formatearErrorAmigable(candyInsertErr, 'No se pudo registrar el pedido de Candy Bar.')
          };
        }
      }

      const cuponUsado = this.cuponAplicado();
      if (cuponUsado && userIdReal) {
        this.registrarCuponUsadoLocal(userIdReal, cuponUsado.codigo);
        await this.supabaseServicio.cliente
          .from('cupones_usados')
          .insert({
            user_id: userIdReal,
            coupon_code: cuponUsado.codigo
          });
      }

      if (perfil && userIdReal) {
        const nuevoSaldo = Math.max(0, perfil.saldo_credito - descuentoSaldo);
        const nuevosPuntos = (perfil.puntos_fidelidad || 0) + puntosGanados;

        await this.supabaseServicio.cliente
          .from('users_profiles')
          .update({
            saldo_credito: nuevoSaldo,
            puntos_fidelidad: nuevosPuntos
          })
          .eq('id', userIdReal);
      }
    } catch (error) {
      console.error('[ConfirmarCompra]', error);
      return {
        exito: false,
        error: formatearErrorAmigable(error, 'Ocurrió un error inesperado al procesar la compra.')
      };
    }

    const restriccionEdad = esSoloCandy ? 0 : (peli?.restriccion_edad ?? 0);
    const edadUsuario = calcularEdad(perfil?.fecha_nacimiento);
    const requiereAcompanante =
      !esSoloCandy && restriccionEdad > 0 && (edadUsuario === null || edadUsuario < restriccionEdad);

    let avisoRestriccion: string | undefined;
    if (!esSoloCandy && restriccionEdad > 0) {
      if (edadUsuario !== null && edadUsuario < restriccionEdad) {
        avisoRestriccion = `CLASIFICACIÓN +${restriccionEdad}: Espectador menor de edad (${edadUsuario} años). Debe concurrir acompañado de un adulto responsable.`;
      } else if (edadUsuario === null) {
        avisoRestriccion = `CLASIFICACIÓN +${restriccionEdad}: Si el espectador es menor de ${restriccionEdad} años, debe ingresar acompañado de un adulto responsable.`;
      } else {
        avisoRestriccion = `CLASIFICACIÓN +${restriccionEdad}: Edad verificada (${edadUsuario} años).`;
      }
    }

    const ticketFinal: TicketGenerado = {
      id: `tkt-${Date.now()}`,
      qr_token: qrToken,
      pelicula_titulo: esSoloCandy ? 'Pedido Exclusivo de Mostrador / Candy Bar' : (peli?.titulo || 'Película Clásica'),
      sala_nombre: esSoloCandy ? 'Mostrador Candy Bar (Retiro Inmediato)' : (fn?.sala?.nombre || 'Sala 1 - Principal'),
      fecha_hora: esSoloCandy ? new Date().toISOString() : (fn?.fecha_hora_inicio || new Date().toISOString()),
      formato: esSoloCandy ? 'Candy Bar' : (fn?.formato || '2D'),
      idioma: esSoloCandy ? 'Retiro en Barra' : (fn?.idioma || 'Subtitulada'),
      butacas: butacas.map((b) => ({
        fila: b.fila,
        columna: b.columna,
        tipo: b.tipo,
        precio: b.precio
      })),
      candy_items: candyItemsJson,
      subtotal_butacas: this.subtotalButacas(),
      subtotal_candy: this.subtotalCandy(),
      descuento_cupon: montoCupon,
      descuento_saldo: descuentoSaldo,
      descuento_puntos: 0,
      total_pagado: totalAPagar,
      puntos_ganados: puntosGanados,
      es_anonimo: !perfil,
      cliente_nombre: perfil ? `${perfil.nombre || ''} ${perfil.apellido || ''}`.trim() : 'Cliente Anónimo',
      restriccion_edad: restriccionEdad,
      requiere_acompanante: requiereAcompanante,
      aviso_restriccion: avisoRestriccion,
      created_at: new Date().toISOString()
    };

    this.ultimoTicket.set(ticketFinal);
    this.limpiarCarritoCompleto();

    return { exito: true };
  }
}
