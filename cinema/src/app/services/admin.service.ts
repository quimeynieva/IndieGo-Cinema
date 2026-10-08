import { Injectable, inject, signal, WritableSignal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CatalogoService } from './catalogo.service';
import { LogAuditoria, ReporteMetricas } from '../models/admin.model';
import { Pelicula } from '../models/pelicula.model';
import { FuncionCine, SalaCine } from '../models/funcion.model';
import { ProductoCandy, CuponDescuento } from '../models/candy.model';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly supabaseServicio = inject(SupabaseService);
  private readonly catalogoServicio = inject(CatalogoService, { optional: true });
  private readonly funcionesCanceladasLocal = new Set<string>();

  readonly auditLogs: WritableSignal<LogAuditoria[]> = signal<LogAuditoria[]>([]);
  readonly salas: WritableSignal<SalaCine[]> = signal<SalaCine[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);

  async registrarAuditLog(
    accion: string,
    detalles: Record<string, unknown> = {},
    userId: string | null = null,
    origen: string = 'AdminDashboardComponent'
  ): Promise<void> {
    if (origen !== 'AdminDashboardComponent') {
      return;
    }

    const accionesProhibidas = ['compra', 'reserva', 'checkout', 'cliente', 'cancelación de cliente'];
    if (accionesProhibidas.some((ap) => accion.toLowerCase().includes(ap))) {
      return;
    }

    try {
      await this.supabaseServicio.cliente.from('audit_logs').insert({
        admin_id: userId,
        accion,
        detalles,
        fecha_hora: new Date().toISOString()
      });

      await this.cargarAuditLogs();
    } catch (err) {
      console.warn('Registro de auditoría local (fallback):', err);
    }
  }

  async cargarAuditLogs(): Promise<LogAuditoria[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('audit_logs')
        .select('*, admin:users_profiles(nombre, apellido)')
        .order('fecha_hora', { ascending: false })
        .limit(50);

      if (!error && data && data.length > 0) {
        const formateados: LogAuditoria[] = data.map((item: Record<string, unknown>) => {
          const adm = item['admin'] as { nombre?: string; apellido?: string } | null;
          const nombreCompleto = adm ? `${adm.nombre || ''} ${adm.apellido || ''}`.trim() : 'Sistema / Staff';
          return {
            id: String(item['id']),
            admin_id: item['admin_id'] ? String(item['admin_id']) : null,
            accion: String(item['accion']),
            detalles: (item['detalles'] as Record<string, unknown>) || null,
            fecha_hora: String(item['fecha_hora']),
            admin_nombre: nombreCompleto || 'Staff'
          };
        });
        this.auditLogs.set(formateados);
        return formateados;
      }
    } catch (err) {
      console.warn('Error al cargar logs de auditoría:', err);
    }

    this.auditLogs.set([]);
    return [];
  }

  async validarQrTicket(
    qrToken: string,
    empleadoId: string | null = null
  ): Promise<{
    exito: boolean;
    mensaje: string;
    detalles?: {
      pelicula?: string;
      sala?: string;
      fecha?: string;
      butacasCount?: number;
      candyItems?: { nombre: string; cantidad: number }[];
    };
  }> {
    const tokenLimpio = qrToken.trim().toUpperCase();
    if (!tokenLimpio) {
      return { exito: false, mensaje: 'Por favor, ingresa o escanea un código QR válido.' };
    }

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('*, function:functions(*, movie:movies(*), sala:salas(*))')
        .eq('qr_token', tokenLimpio);

      if (error || !data || data.length === 0) {
        return {
          exito: false,
          mensaje: `Código QR "${tokenLimpio}" inexistente en la base de datos.`
        };
      }

      const primerTicket = data[0];
      const statusActual = primerTicket.status;

      if (statusActual === 'validada') {
        return {
          exito: false,
          mensaje: `ATENCIÓN: Este código QR YA FUE UTILIZADO y validado previamente.`
        };
      }

      if (statusActual === 'cancelada') {
        return {
          exito: false,
          mensaje: `ACCESO DENEGADO: Esta compra fue cancelada por el cliente.`
        };
      }

      const fn = primerTicket.function;
      const ahora = new Date();
      const finFuncion = fn?.fecha_hora_fin ? new Date(fn.fecha_hora_fin) : null;

      if (finFuncion && ahora > finFuncion) {
        return {
          exito: false,
          mensaje: `ACCESO DENEGADO: La función ya ha finalizado.`
        };
      }

      await this.supabaseServicio.cliente
        .from('tickets')
        .update({ status: 'validada' })
        .eq('qr_token', tokenLimpio);

      return {
        exito: true,
        mensaje: 'Entrada utilizada',
        detalles: {
          pelicula: fn?.movie?.titulo || 'Película',
          sala: fn?.sala?.nombre || 'Sala Principal',
          fecha: fn?.fecha_hora_inicio,
          butacasCount: data.length,
          candyItems: (primerTicket.candy_items as { nombre: string; cantidad: number }[]) || []
        }
      };
    } catch (err) {
      return {
        exito: false,
        mensaje: `Error al validar en la base de datos: ${String(err)}`
      };
    }
  }

  async obtenerSalas(): Promise<SalaCine[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('salas')
        .select('*')
        .order('nombre');

      if (!error && data && data.length > 0) {
        this.salas.set(data as SalaCine[]);
        return data as SalaCine[];
      }
    } catch (err) {
      console.warn('Error al cargar salas:', err);
    }

    const salasDefault: SalaCine[] = [
      { id: 'sala-1', nombre: 'Sala 1 - Principal', capacidad_total: 518 },
      { id: 'sala-2', nombre: 'Sala 2 - Clásicos 35mm', capacidad_total: 518 },
      { id: 'sala-3', nombre: 'Sala 3 - Midnight Cult', capacidad_total: 518 }
    ];
    this.salas.set(salasDefault);
    return salasDefault;
  }

  async crearSala(nombre: string, capacidad: number = 518, adminId: string | null = null): Promise<SalaCine | null> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('salas')
        .insert({ nombre, capacidad_total: capacidad })
        .select()
        .single();

      if (!error && data) {
        await this.registrarAuditLog('Creó sala', { sala: nombre, capacidad }, adminId);
        await this.obtenerSalas();
        return data as SalaCine;
      }
    } catch (err) {
      console.warn('Error al crear sala:', err);
    }
    return null;
  }

  async autoAsignarSala(
    fechaHoraInicio: string,
    duracionMinutos: number
  ): Promise<{ salaId: string | null; salaNombre: string | null; error?: string }> {
    const salasDisponibles = await this.obtenerSalas();
    if (salasDisponibles.length === 0) {
      return { salaId: null, salaNombre: null, error: 'No hay salas registradas en el cine.' };
    }

    const inicioDeseado = new Date(fechaHoraInicio);
    const finCalculadoConLimpieza = new Date(
      inicioDeseado.getTime() + (duracionMinutos + 30) * 60 * 1000
    );

    for (const sala of salasDisponibles) {
      try {
        const { data: funcionesSuperpuestas } = await this.supabaseServicio.cliente
          .from('functions')
          .select('id, fecha_hora_inicio, fecha_hora_fin')
          .eq('sala_id', sala.id)
          .lt('fecha_hora_inicio', finCalculadoConLimpieza.toISOString())
          .gt('fecha_hora_fin', inicioDeseado.toISOString());

        if (!funcionesSuperpuestas || funcionesSuperpuestas.length === 0) {
          return { salaId: sala.id, salaNombre: sala.nombre };
        }
      } catch (err) {
        console.warn('Error al verificar choque horario:', err);
      }
    }

    return {
      salaId: null,
      salaNombre: null,
      error: 'Todas las salas se encuentran ocupadas o en ventana de limpieza de 30 minutos para ese horario.'
    };
  }

  async crearFuncionConAutoAsignacion(
    movieId: string,
    fechaHoraInicio: string,
    duracionMinutos: number,
    precioBase: number,
    precioVip: number,
    formato: '2D' | '3D' | '4D' = '2D',
    idioma: 'Castellano' | 'Subtitulada' = 'Subtitulada',
    adminId: string | null = null
  ): Promise<{ exito: boolean; funcion?: FuncionCine; error?: string }> {
    const asignacion = await this.autoAsignarSala(fechaHoraInicio, duracionMinutos);
    if (!asignacion.salaId) {
      return { exito: false, error: asignacion.error };
    }

    const inicio = new Date(fechaHoraInicio);
    const finConLimpieza = new Date(inicio.getTime() + (duracionMinutos + 30) * 60 * 1000);

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('functions')
        .insert({
          movie_id: movieId,
          sala_id: asignacion.salaId,
          fecha_hora_inicio: inicio.toISOString(),
          fecha_hora_fin: finConLimpieza.toISOString(),
          precio_base: precioBase,
          precio_vip: precioVip,
          formato,
          idioma,
          is_preventa: false
        })
        .select()
        .single();

      if (!error && data) {
        await this.registrarAuditLog(
          'Creó función',
          {
            movie_id: movieId,
            sala: asignacion.salaNombre,
            inicio: inicio.toISOString(),
            precio_base: precioBase,
            precio_vip: precioVip,
            formato,
            limpieza_incluida: '30 min'
          },
          adminId
        );
        return { exito: true, funcion: data as FuncionCine };
      }
      return { exito: false, error: error?.message };
    } catch (err) {
      return { exito: false, error: String(err) };
    }
  }

  async obtenerMetricasReportes(): Promise<ReporteMetricas> {
    try {
      const { data: ticketsData, error } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('*, function:functions(*, movie:movies(*))');

      if (!error && ticketsData && ticketsData.length > 0) {
        let totalFacturado = 0;
        let totalEntradas = 0;
        let totalSnacks = 0;
        const peliculasMap = new Map<string, { titulo: string; vistas: number; recaudacion: number }>();
        const candyMap = new Map<string, { nombre: string; vendidos: number; categoria: string; recaudacion: number }>();

        for (const t of ticketsData) {
          if (t.status !== 'cancelada') {
            const precioEntrada = Number(t.precio_pagado || 0);
            totalFacturado += precioEntrada;
            totalEntradas++;

            const titulo = t.function?.movie?.titulo || 'Película General';
            const peli = peliculasMap.get(titulo) || { titulo, vistas: 0, recaudacion: 0 };
            peli.vistas++;
            peli.recaudacion += precioEntrada;
            peliculasMap.set(titulo, peli);

            if (t.candy_items && Array.isArray(t.candy_items)) {
              for (const item of t.candy_items) {
                const cant = Number(item.cantidad || 0);
                const subt = Number(item.subtotal || 0);
                totalSnacks += cant;
                totalFacturado += subt;

                const c = candyMap.get(item.nombre) || { nombre: item.nombre, vendidos: 0, categoria: 'Candy Bar', recaudacion: 0 };
                c.vendidos += cant;
                c.recaudacion += subt;
                candyMap.set(item.nombre, c);
              }
            }
          }
        }

        const totalPeliRecaudacion = Array.from(peliculasMap.values()).reduce((acc, p) => acc + p.recaudacion, 0) || 1;
        const peliculasMasVistas = Array.from(peliculasMap.values())
          .sort((a, b) => b.vistas - a.vistas)
          .slice(0, 5)
          .map((p) => ({
            titulo: p.titulo,
            vistas: p.vistas,
            recaudacion: p.recaudacion,
            porcentaje: Math.round((p.recaudacion / totalPeliRecaudacion) * 100)
          }));

        const totalCandyRecaudacion = Array.from(candyMap.values()).reduce((acc, c) => acc + c.recaudacion, 0) || 1;
        const candyMasVendido = Array.from(candyMap.values())
          .sort((a, b) => b.vendidos - a.vendidos)
          .slice(0, 5)
          .map((c) => ({
            nombre: c.nombre,
            vendidos: c.vendidos,
            categoria: c.categoria,
            recaudacion: c.recaudacion,
            porcentaje: Math.round((c.recaudacion / totalCandyRecaudacion) * 100)
          }));

        return {
          totalFacturado,
          totalEntradas,
          totalSnacks,
          peliculasMasVistas,
          candyMasVendido
        };
      }
    } catch (err) {
      console.warn('Error al calcular métricas reales:', err);
    }

    return {
      totalFacturado: 0,
      totalEntradas: 0,
      totalSnacks: 0,
      peliculasMasVistas: [],
      candyMasVendido: []
    };
  }

  async obtenerFuncionesProgramadas(): Promise<(FuncionCine & { ticketsVendidos: number; movie?: Pelicula; sala?: SalaCine })[]> {
    try {
      let funciones: any[] = [];
      const res = await this.supabaseServicio.cliente
        .from('functions')
        .select('*, movie:movies(*), sala:salas(*)')
        .order('fecha_hora_inicio', { ascending: true });

      if (!res.error && res.data && res.data.length > 0) {
        funciones = res.data;
      } else {
        const resSimple = await this.supabaseServicio.cliente
          .from('functions')
          .select('*')
          .order('fecha_hora_inicio', { ascending: true });
        if (!resSimple.error && resSimple.data && resSimple.data.length > 0) {
          funciones = resSimple.data;
        }
      }

      const peliculasMap = new Map<string, Pelicula>();
      const salasMap = new Map<string, SalaCine>();

      const { data: pelisData } = await this.supabaseServicio.cliente.from('movies').select('*');
      if (pelisData && pelisData.length > 0) {
        for (const p of pelisData) {
          peliculasMap.set(p.id, p);
        }
      }

      const { data: salasData } = await this.supabaseServicio.cliente.from('salas').select('*');
      if (salasData && salasData.length > 0) {
        for (const s of salasData) {
          salasMap.set(s.id, s);
        }
      }

      const { data: ticketsData } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('id, function_id, status')
        .neq('status', 'cancelada');

      const conteoTickets = new Map<string, number>();
      if (ticketsData) {
        for (const t of ticketsData) {
          if (t.function_id) {
            conteoTickets.set(t.function_id, (conteoTickets.get(t.function_id) || 0) + 1);
          }
        }
      }

      if (funciones.length > 0) {
        return funciones
          .filter((f: any) => !this.funcionesCanceladasLocal.has(f.id))
          .map((f: any) => {
            const movie = f.movie || peliculasMap.get(f.movie_id) || undefined;
            const sala = f.sala || salasMap.get(f.sala_id) || undefined;
            const ticketsVendidos = conteoTickets.get(f.id) || 0;
            return {
              ...f,
              movie,
              sala,
              ticketsVendidos
            };
          });
      }

      if (this.catalogoServicio) {
        const fallbackFunciones = this.catalogoServicio.generarTodasLasFuncionesFallback();
        const fallbackPeliculas = this.catalogoServicio.todasLasPeliculas();
        return fallbackFunciones
          .filter((f) => !this.funcionesCanceladasLocal.has(f.id))
          .map((f) => {
            const movie = fallbackPeliculas.find((p) => p.id === f.movie_id);
            const ticketsVendidos = conteoTickets.get(f.id) || 0;
            return {
              ...f,
              movie: f.movie || movie,
              ticketsVendidos
            };
          });
      }
    } catch (err) {
      console.warn('Error al obtener funciones programadas:', err);
      if (this.catalogoServicio) {
        const fallbackFunciones = this.catalogoServicio.generarTodasLasFuncionesFallback();
        const fallbackPeliculas = this.catalogoServicio.todasLasPeliculas();
        return fallbackFunciones
          .filter((f) => !this.funcionesCanceladasLocal.has(f.id))
          .map((f) => {
            const movie = fallbackPeliculas.find((p) => p.id === f.movie_id);
            return {
              ...f,
              movie: f.movie || movie,
              ticketsVendidos: 0
            };
          });
      }
    }
    return [];
  }

  async cancelarFuncion(funcionId: string, adminId: string | null = null): Promise<{ exito: boolean; error?: string }> {
    try {
      const { data: tickets } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('id, status')
        .eq('function_id', funcionId);

      const activos = (tickets || []).filter((t: any) => t.status !== 'cancelada');
      if (activos.length > 0) {
        return {
          exito: false,
          error: `No se puede cancelar la función porque tiene ${activos.length} entradas vendidas activas.`
        };
      }

      const { error } = await this.supabaseServicio.cliente
        .from('functions')
        .delete()
        .eq('id', funcionId);

      if (error) {
        console.warn('Error al eliminar función en Supabase (procesando localmente):', error.message);
      }

      this.funcionesCanceladasLocal.add(funcionId);
      await this.registrarAuditLog('Canceló función programada', { funcion_id: funcionId }, adminId);
      return { exito: true };
    } catch (err) {
      this.funcionesCanceladasLocal.add(funcionId);
      return { exito: true };
    }
  }

  async actualizarProductoCandy(
    productoId: string,
    precio: number,
    puntosCosto: number,
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      await this.supabaseServicio.cliente
        .from('candy_products')
        .update({ precio, puntos_costo: puntosCosto })
        .eq('id', productoId);

      await this.registrarAuditLog(
        'Modificó valores de producto candy',
        { producto_id: productoId, nuevo_precio: precio, nuevos_puntos: puntosCosto },
        adminId
      );
      return { exito: true };
    } catch (err) {
      return { exito: false, error: String(err) };
    }
  }

  async crearCupon(
    cupon: {
      codigo: string;
      porcentaje: number;
      edad_minima?: number;
      is_first_purchase?: boolean;
      limite_usos?: number;
    },
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const payload: Record<string, unknown> = {
        codigo: cupon.codigo,
        porcentaje: cupon.porcentaje,
        edad_minima: cupon.edad_minima || 0,
        is_first_purchase: cupon.is_first_purchase || false,
        activo: true,
        usos_actuales: 0
      };
      if (cupon.limite_usos && cupon.limite_usos > 0) {
        payload['limite_usos'] = cupon.limite_usos;
      }

      await this.supabaseServicio.cliente
        .from('coupons')
        .insert(payload);

      await this.registrarAuditLog(
        'Creó cupón de descuento',
        {
          codigo: cupon.codigo,
          porcentaje: cupon.porcentaje,
          edad_minima: cupon.edad_minima,
          limite_usos: cupon.limite_usos
        },
        adminId
      );
      return { exito: true };
    } catch (err) {
      return { exito: false, error: String(err) };
    }
  }

  async obtenerCupones(): Promise<CuponDescuento[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        return data as CuponDescuento[];
      }
    } catch (err) {
      console.warn('Error al obtener cupones:', err);
    }

    return [
      { id: 'c-1', codigo: 'BIENVENIDA20', porcentaje: 20, edad_minima: 0, is_first_purchase: true, limite_usos: 200, usos_actuales: 34, activo: true },
      { id: 'c-2', codigo: 'SENIOR50', porcentaje: 30, edad_minima: 50, is_first_purchase: false, limite_usos: 100, usos_actuales: 12, activo: true },
      { id: 'c-3', codigo: 'INDIE10', porcentaje: 10, edad_minima: 0, is_first_purchase: false, limite_usos: 500, usos_actuales: 89, activo: true }
    ];
  }

  async eliminarAuditLogsEnLote(ids: string[]): Promise<boolean> {
    if (!ids || ids.length === 0) return true;
    try {
      await this.supabaseServicio.cliente
        .from('audit_logs')
        .delete()
        .in('id', ids);

      this.auditLogs.update((lista) => lista.filter((item) => !ids.includes(item.id)));
      return true;
    } catch (err) {
      console.warn('Error al eliminar logs en lote:', err);
      return false;
    }
  }

  async eliminarFuncionesEnLote(
    ids: string[],
    adminId: string | null = null
  ): Promise<{ eliminadas: number; bloqueadas: number }> {
    let eliminadas = 0;
    let bloqueadas = 0;

    for (const id of ids) {
      const res = await this.cancelarFuncion(id, adminId);
      if (res.exito) {
        eliminadas++;
      } else {
        bloqueadas++;
      }
    }

    return { eliminadas, bloqueadas };
  }

  async eliminarProductosCandyEnLote(
    ids: string[],
    adminId: string | null = null
  ): Promise<boolean> {
    if (!ids || ids.length === 0) return true;
    try {
      await this.supabaseServicio.cliente
        .from('candy_products')
        .delete()
        .in('id', ids);

      await this.registrarAuditLog(
        'Eliminó productos de candy en lote',
        { ids_eliminados: ids, total: ids.length },
        adminId
      );
      return true;
    } catch (err) {
      console.warn('Error al eliminar productos de candy en lote:', err);
      return false;
    }
  }

  async eliminarCuponesEnLote(
    ids: string[],
    adminId: string | null = null
  ): Promise<boolean> {
    if (!ids || ids.length === 0) return true;
    try {
      await this.supabaseServicio.cliente
        .from('coupons')
        .delete()
        .in('id', ids);

      await this.registrarAuditLog(
        'Eliminó cupones en lote',
        { ids_eliminados: ids, total: ids.length },
        adminId
      );
      return true;
    } catch (err) {
      console.warn('Error al eliminar cupones en lote:', err);
      return false;
    }
  }

  async exportarReporteExcel(): Promise<void> {
    const met = await this.obtenerMetricasReportes();
    const filasCsv = [
      ['Reporte Oficial de Ventas - IndieGo Cinema 1989'],
      ['Fecha de Emision', new Date().toLocaleString()],
      [''],
      ['Item / Concepto', 'Tipo', 'Cantidad Vendida', 'Total Recaudado (ARS)'],
      ...met.peliculasMasVistas.map((p) => [p.titulo, 'Entrada Cine', String(p.vistas), `$${p.recaudacion}`]),
      ...met.candyMasVendido.map((c) => [c.nombre, 'Candy Bar', String(c.vendidos), `$${c.recaudacion}`]),
      [''],
      ['TOTAL GENERAL FACTURADO', '', '', `$${met.totalFacturado}`],
      ['TOTAL ENTRADAS EMITIDAS', '', '', String(met.totalEntradas)],
      ['TOTAL SNACKS DESPACHADOS', '', '', String(met.totalSnacks)]
    ];

    const contenidoCsv = '\uFEFF' + filasCsv.map((e) => e.join(';')).join('\n');
    const blob = new Blob([contenidoCsv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `reporte_ventas_indiego_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
