import { Injectable, inject, signal, WritableSignal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { ListaEsperaService } from './lista-espera.service';
import { LogAuditoria, ReporteMetricas, UsuarioAdminListado } from '../models/admin.model';
import { Pelicula } from '../models/pelicula.model';
import { FuncionCine, SalaCine, FormatoProyeccion, IdiomaProyeccion, ResultadoCancelacionAtomica } from '../models/funcion.model';
import { ProductoCandy, CuponDescuento } from '../models/candy.model';
import { PermisoAdmin, RolPersonalizado, RolUsuario } from '../models/usuario.model';
import { formatearErrorAmigable } from '../utils/errores';

const ROLES_LOCAL_KEY = 'indiego_roles_personalizados_local';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly supabaseServicio = inject(SupabaseService);
  private readonly listaEsperaServicio = inject(ListaEsperaService);

  readonly auditLogs: WritableSignal<LogAuditoria[]> = signal<LogAuditoria[]>([]);
  readonly salas: WritableSignal<SalaCine[]> = signal<SalaCine[]>([]);
  readonly rolesPersonalizados: WritableSignal<RolPersonalizado[]> = signal<RolPersonalizado[]>([]);
  readonly usuariosAdmin: WritableSignal<UsuarioAdminListado[]> = signal<UsuarioAdminListado[]>([]);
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
    } catch {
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
    } catch {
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
    const tokenLimpio = qrToken.replace(/^TOKEN:\s*/i, '').trim().toUpperCase();
    if (!tokenLimpio) {
      return { exito: false, mensaje: 'Ingresá o escaneá un código QR válido.' };
    }

    try {
      const { data: rpcData, error: rpcErr } = await this.supabaseServicio.cliente.rpc('validar_ticket_qr', {
        p_qr_token: tokenLimpio
      });

      if (!rpcErr && rpcData) {
        const res = rpcData as {
          exito?: boolean;
          mensaje?: string;
          detalles?: {
            pelicula?: string;
            sala?: string;
            fecha?: string;
            butacasCount?: number;
            candyItems?: { nombre: string; cantidad: number }[];
          };
        };
        return {
          exito: Boolean(res.exito),
          mensaje: res.mensaje || (res.exito ? 'Entrada validada correctamente.' : 'Código inexistente. Verificá el ticket.'),
          detalles: res.detalles
        };
      }

      const rpcNoExiste =
        rpcErr &&
        (rpcErr.code === '42883' ||
          rpcErr.code === 'PGRST202' ||
          (rpcErr.message || '').toLowerCase().includes('could not find the function') ||
          (rpcErr.message || '').toLowerCase().includes('does not exist'));

      if (rpcErr && !rpcNoExiste) {
        console.error('[Validador QR RPC]', rpcErr);
        return {
          exito: false,
          mensaje: 'Hubo un error al validar la entrada. Intentá nuevamente.'
        };
      }

      const { data: tickets, error: ticketsErr } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('id, function_id, status, qr_token, candy_items')
        .ilike('qr_token', tokenLimpio);

      if (ticketsErr) {
        console.error('[Validador QR SELECT]', ticketsErr);
        return {
          exito: false,
          mensaje: 'Hubo un error al validar la entrada. Intentá nuevamente.'
        };
      }

      if (!tickets || tickets.length === 0) {
        return {
          exito: false,
          mensaje: 'Código inexistente. Verificá el ticket.'
        };
      }

      const primerTicket = tickets[0] as Record<string, any>;
      const statusActual = String(primerTicket['status'] || '');

      if (statusActual === 'validada') {
        return {
          exito: false,
          mensaje: 'Esta entrada ya fue utilizada.'
        };
      }

      if (statusActual === 'cancelada') {
        return {
          exito: false,
          mensaje: 'Esta entrada fue cancelada.'
        };
      }

      let peliculaTitulo = 'Película';
      let salaNombre = 'Sala Principal';
      let fechaInicio: string | undefined;

      if (primerTicket['function_id']) {
        const { data: fnData } = await this.supabaseServicio.cliente
          .from('functions')
          .select('id, movie_id, sala_id, fecha_hora_inicio, fecha_hora_fin')
          .eq('id', primerTicket['function_id'])
          .maybeSingle();

        if (fnData) {
          fechaInicio = fnData.fecha_hora_inicio;
          const finFuncion = fnData.fecha_hora_fin ? new Date(fnData.fecha_hora_fin) : null;
          if (finFuncion && new Date() > finFuncion) {
            return {
              exito: false,
              mensaje: 'La función de esta entrada ya finalizó.'
            };
          }

          const [resMovie, resSala] = await Promise.all([
            fnData.movie_id
              ? this.supabaseServicio.cliente.from('movies').select('titulo').eq('id', fnData.movie_id).maybeSingle()
              : Promise.resolve({ data: null }),
            fnData.sala_id
              ? this.supabaseServicio.cliente.from('salas').select('nombre').eq('id', fnData.sala_id).maybeSingle()
              : Promise.resolve({ data: null })
          ]);

          if (resMovie.data?.titulo) peliculaTitulo = String(resMovie.data.titulo);
          if (resSala.data?.nombre) salaNombre = String(resSala.data.nombre);
        }
      }

      const { data: actualizados, error: updateErr } = await this.supabaseServicio.cliente
        .from('tickets')
        .update({ status: 'validada' })
        .eq('qr_token', primerTicket['qr_token'])
        .select('id');

      if (updateErr || !actualizados || actualizados.length === 0) {
        console.error('[Validador QR UPDATE]', updateErr || 'sin_filas_actualizadas');
        return {
          exito: false,
          mensaje: 'Hubo un error al validar la entrada. Intentá nuevamente.'
        };
      }

      return {
        exito: true,
        mensaje: 'Entrada validada correctamente.',
        detalles: {
          pelicula: peliculaTitulo,
          sala: salaNombre,
          fecha: fechaInicio,
          butacasCount: tickets.length,
          candyItems: (primerTicket['candy_items'] as { nombre: string; cantidad: number }[]) || []
        }
      };
    } catch (err) {
      console.error('[Validador QR]', err);
      return {
        exito: false,
        mensaje: 'Hubo un error al validar la entrada. Intentá nuevamente.'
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
    } catch {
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
        await this.supabaseServicio.cliente.rpc('generar_matriz_butacas', { p_sala_id: data.id });
        await this.registrarAuditLog('Creó sala', { sala: nombre, capacidad }, adminId);
        await this.obtenerSalas();
        return data as SalaCine;
      }
    } catch {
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
      } catch {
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
    formato: FormatoProyeccion = '2D',
    idioma: IdiomaProyeccion = 'Subtitulada',
    adminId: string | null = null
  ): Promise<{ exito: boolean; funcion?: FuncionCine; error?: string }> {
    const asignacion = await this.autoAsignarSala(fechaHoraInicio, duracionMinutos);
    if (!asignacion.salaId) {
      return { exito: false, error: asignacion.error };
    }

    const inicio = new Date(fechaHoraInicio);
    const finConLimpieza = new Date(inicio.getTime() + (duracionMinutos + 30) * 60 * 1000);
    const diasHastaFuncion = (inicio.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    const esPreventaFuncion = diasHastaFuncion > 7;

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
          is_preventa: esPreventaFuncion,
          estado: 'activa'
        })
        .select()
        .single();

      if (!error && data) {
        await this.promoverPeliculaYNotificarAlertas(movieId, String(data.id), inicio, esPreventaFuncion);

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
      return { exito: false, error: formatearErrorAmigable(error, 'No se pudo programar la función.') };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo programar la función.') };
    }
  }

  private async promoverPeliculaYNotificarAlertas(
    movieId: string,
    functionId: string,
    inicioFuncion: Date,
    esPreventa: boolean
  ): Promise<void> {
    try {
      const { data: movieData } = await this.supabaseServicio.cliente
        .from('movies')
        .select('id, titulo, estreno_fecha, is_preventa')
        .eq('id', movieId)
        .maybeSingle();

      const tituloPelicula = movieData?.titulo ? String(movieData.titulo) : 'la película';

      if (movieData) {
        const fechaEstrenoActual = movieData.estreno_fecha ? new Date(movieData.estreno_fecha) : null;
        const fechaFuncionIso = inicioFuncion.toISOString().split('T')[0];
        const patchPelicula: Record<string, unknown> = {
          is_preventa: esPreventa
        };

        if (fechaEstrenoActual && fechaEstrenoActual.getTime() > inicioFuncion.getTime()) {
          patchPelicula['estreno_fecha'] = fechaFuncionIso;
        }

        await this.supabaseServicio.cliente
          .from('movies')
          .update(patchPelicula)
          .eq('id', movieId);
      }

      const { data: alertasPendientes } = await this.supabaseServicio.cliente
        .from('movie_alerts')
        .select('id, user_profile_id')
        .eq('movie_id', movieId)
        .eq('notificado', false);

      if (alertasPendientes && alertasPendientes.length > 0) {
        const notificaciones = (alertasPendientes as Array<{ id: string; user_profile_id: string }>).map((a) => ({
          user_id: a.user_profile_id,
          tipo: 'general',
          titulo: '¡Ya hay funciones disponibles!',
          mensaje: `Se habilitaron funciones para "${tituloPelicula}". Ya podés elegir tus butacas en IndieGo.`,
          metadata: {
            movie_id: movieId,
            movie_titulo: tituloPelicula,
            function_id: functionId
          }
        }));

        await this.supabaseServicio.cliente
          .from('notificaciones_usuario')
          .insert(notificaciones);

        const alertaIds = (alertasPendientes as Array<{ id: string }>).map((a) => a.id);
        await this.supabaseServicio.cliente
          .from('movie_alerts')
          .update({ notificado: true })
          .in('id', alertaIds);
      }
    } catch {
    }
  }

  async obtenerMetricasReportes(): Promise<ReporteMetricas> {
    try {
      let ticketsData: Array<Record<string, any>> = [];
      const resJoin = await this.supabaseServicio.cliente
        .from('tickets')
        .select('id, function_id, status, precio_pagado, qr_token, candy_items, function:functions(id, movie_id, movie:movies(id, titulo))')
        .in('status', ['activa', 'validada']);

      if (!resJoin.error && resJoin.data) {
        ticketsData = resJoin.data as Array<Record<string, any>>;
      } else {
        const resSimple = await this.supabaseServicio.cliente
          .from('tickets')
          .select('id, function_id, status, precio_pagado, qr_token, candy_items')
          .in('status', ['activa', 'validada']);
        if (!resSimple.error && resSimple.data) {
          ticketsData = resSimple.data as Array<Record<string, any>>;
        }
      }

      if (ticketsData.length > 0) {
        const tituloPorFuncion = new Map<string, string>();
        const faltanTitulos = ticketsData.some((t) => !t['function']?.['movie']?.['titulo'] && t['function_id']);

        if (faltanTitulos) {
          const [resFns, resMovies] = await Promise.all([
            this.supabaseServicio.cliente.from('functions').select('id, movie_id'),
            this.supabaseServicio.cliente.from('movies').select('id, titulo')
          ]);
          const pelisPorId = new Map<string, string>();
          if (resMovies.data) {
            for (const m of resMovies.data as Array<{ id: string; titulo: string }>) {
              pelisPorId.set(m.id, m.titulo);
            }
          }
          if (resFns.data) {
            for (const fn of resFns.data as Array<{ id: string; movie_id: string }>) {
              const tit = pelisPorId.get(fn.movie_id);
              if (tit) tituloPorFuncion.set(fn.id, tit);
            }
          }
        }

        let totalFacturado = 0;
        let totalEntradas = 0;
        let totalSnacks = 0;
        const peliculasMap = new Map<string, { titulo: string; vistas: number; recaudacion: number }>();
        const candyMap = new Map<string, { nombre: string; vendidos: number; categoria: string; recaudacion: number }>();
        const qrTokensCandyProcesados = new Set<string>();

        for (const t of ticketsData) {
          const precioEntrada = Number(t['precio_pagado'] || 0);
          totalFacturado += precioEntrada;
          totalEntradas++;

          const titulo =
            t['function']?.['movie']?.['titulo'] ||
            (t['function_id'] ? tituloPorFuncion.get(String(t['function_id'])) : undefined) ||
            'Película General';

          const peli = peliculasMap.get(titulo) || { titulo, vistas: 0, recaudacion: 0 };
          peli.vistas++;
          peli.recaudacion += precioEntrada;
          peliculasMap.set(titulo, peli);

          const token = String(t['qr_token'] || t['id']);
          if (!qrTokensCandyProcesados.has(token)) {
            qrTokensCandyProcesados.add(token);
            const candyItems = t['candy_items'];
            if (Array.isArray(candyItems)) {
              for (const item of candyItems) {
                const cant = Number(item.cantidad || 0);
                const subt = Number(item.subtotal || ((item.precio_unitario || 0) * cant) || 0);
                totalSnacks += cant;
                totalFacturado += subt;

                const nombreNormalizado = String(item.nombre || 'Snack')
                  .replace(/^\[CANJE CLUB\]\s*/i, '')
                  .trim();
                const claveCandy = nombreNormalizado.toLowerCase();
                const c = candyMap.get(claveCandy) || {
                  nombre: nombreNormalizado || 'Snack',
                  vendidos: 0,
                  categoria: 'Candy Bar',
                  recaudacion: 0
                };
                c.vendidos += cant;
                c.recaudacion += subt;
                candyMap.set(claveCandy, c);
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

        const totalCandyUnidades = Array.from(candyMap.values()).reduce((acc, c) => acc + c.vendidos, 0) || 1;
        const candyMasVendido = Array.from(candyMap.values())
          .sort((a, b) => b.vendidos - a.vendidos)
          .slice(0, 5)
          .map((c) => ({
            nombre: c.nombre,
            vendidos: c.vendidos,
            categoria: c.categoria,
            recaudacion: c.recaudacion,
            porcentaje: Math.round((c.vendidos / totalCandyUnidades) * 100)
          }));

        return {
          totalFacturado,
          totalEntradas,
          totalSnacks,
          peliculasMasVistas,
          candyMasVendido
        };
      }
    } catch {
    }

    return {
      totalFacturado: 0,
      totalEntradas: 0,
      totalSnacks: 0,
      peliculasMasVistas: [],
      candyMasVendido: []
    };
  }

  async obtenerFuncionesProgramadas(): Promise<(FuncionCine & { ticketsVendidos: number; enListaEspera: number; movie?: Pelicula; sala?: SalaCine })[]> {
    const conteoEspera = await this.listaEsperaServicio.obtenerConteoEsperaPorFunciones();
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

      if (funciones.length === 0) {
        return [];
      }

      return funciones.map((f: any) => {
        const movie = f.movie || peliculasMap.get(f.movie_id) || undefined;
        const sala = f.sala || salasMap.get(f.sala_id) || undefined;
        const ticketsVendidos = conteoTickets.get(f.id) || 0;
        const enListaEspera = conteoEspera.get(f.id) || 0;
        return {
          ...f,
          estado: f.estado === 'cancelada' ? 'cancelada' : 'activa',
          movie,
          sala,
          ticketsVendidos,
          enListaEspera
        };
      });
    } catch {
      return [];
    }
  }

  async cancelarFuncionAtomica(
    funcionId: string,
    motivo: string = 'Falla técnica en sala'
  ): Promise<ResultadoCancelacionAtomica> {
    const motivoLimpio = motivo.trim() || 'Falla técnica en sala';
    try {
      const { data, error } = await this.supabaseServicio.cliente.rpc('cancelar_funcion_atomica', {
        p_function_id: funcionId,
        p_motivo: motivoLimpio
      });

      if (error) {
        return {
          exito: false,
          tickets_afectados: 0,
          credito_total_acreditado: 0,
          usuarios_notificados: 0,
          espera_cancelados: 0,
          error: formatearErrorAmigable(error, 'No se pudo cancelar la función.')
        };
      }

      const res = (data || {}) as Record<string, unknown>;
      await this.cargarAuditLogs();

      return {
        exito: Boolean(res['exito'] ?? true),
        tickets_afectados: Number(res['tickets_afectados'] ?? 0),
        credito_total_acreditado: Number(res['credito_total_acreditado'] ?? 0),
        usuarios_notificados: Number(res['usuarios_notificados'] ?? 0),
        espera_cancelados: Number(res['espera_cancelados'] ?? 0)
      };
    } catch (err) {
      return {
        exito: false,
        tickets_afectados: 0,
        credito_total_acreditado: 0,
        usuarios_notificados: 0,
        espera_cancelados: 0,
        error: formatearErrorAmigable(err, 'No se pudo cancelar la función.')
      };
    }
  }

  async cancelarFuncion(funcionId: string, adminId: string | null = null): Promise<{ exito: boolean; error?: string }> {
    try {
      const { data: tickets, error: errorTickets } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('id, status')
        .eq('function_id', funcionId);

      if (errorTickets) {
        return {
          exito: false,
          error: formatearErrorAmigable(errorTickets, 'No se pudo verificar si la función tiene entradas vendidas.')
        };
      }

      const activos = (tickets || []).filter((t: any) => t.status !== 'cancelada');
      if (activos.length > 0) {
        return {
          exito: false,
          error: `No se puede eliminar la función porque tiene ${activos.length} entrada(s) vendida(s) activa(s). Usá "Cancelar función" para acreditar el saldo automáticamente.`
        };
      }

      const { data: eliminadas, error } = await this.supabaseServicio.cliente
        .from('functions')
        .delete()
        .eq('id', funcionId)
        .select('id');

      if (error) {
        return {
          exito: false,
          error: formatearErrorAmigable(error, 'No se pudo eliminar la función en Supabase.')
        };
      }

      if (!eliminadas || eliminadas.length === 0) {
        return {
          exito: false,
          error: 'No se pudo eliminar la función en la base de datos. Verificá tus permisos de administrador o si la función ya no existe.'
        };
      }

      await this.registrarAuditLog('Eliminó función programada', { funcion_id: funcionId }, adminId);
      return { exito: true };
    } catch (err) {
      return {
        exito: false,
        error: formatearErrorAmigable(err, 'No se pudo eliminar la función en la base de datos.')
      };
    }
  }

  async actualizarProductoCandy(
    productoId: string,
    precio: number,
    puntosCosto: number,
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('candy_products')
        .update({ precio, puntos_costo: puntosCosto })
        .eq('id', productoId);

      if (error) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo actualizar el producto del Candy Bar.') };
      }

      await this.registrarAuditLog(
        'Modificó valores de producto candy',
        { producto_id: productoId, nuevo_precio: precio, nuevos_puntos: puntosCosto },
        adminId
      );
      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo completar la operación.') };
    }
  }

  async crearCupon(
    cupon: {
      codigo: string;
      porcentaje: number;
      edad_minima?: number;
      is_first_purchase?: boolean;
      limite_usos?: number | null;
    },
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const payload: Record<string, unknown> = {
        codigo: cupon.codigo,
        porcentaje: cupon.porcentaje,
        edad_minima: cupon.edad_minima || 0,
        is_first_purchase: Boolean(cupon.is_first_purchase),
        limite_usos: cupon.limite_usos && cupon.limite_usos > 0 ? cupon.limite_usos : null,
        activo: true,
        usos_actuales: 0
      };

      const { error } = await this.supabaseServicio.cliente
        .from('coupons')
        .insert(payload);

      if (error) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo crear el cupón de descuento.') };
      }

      await this.registrarAuditLog(
        'Creó cupón de descuento',
        {
          codigo: cupon.codigo,
          porcentaje: cupon.porcentaje,
          edad_minima: cupon.edad_minima,
          is_first_purchase: Boolean(cupon.is_first_purchase),
          limite_usos: payload['limite_usos']
        },
        adminId
      );
      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo completar la operación.') };
    }
  }

  async obtenerCupones(): Promise<CuponDescuento[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        return data as CuponDescuento[];
      }
    } catch {
    }

    return [];
  }

  async actualizarCupon(
    id: string,
    datos: {
      porcentaje: number;
      edad_minima: number;
      is_first_purchase: boolean;
      limite_usos: number | null;
      activo: boolean;
    },
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('coupons')
        .update({
          porcentaje: datos.porcentaje,
          edad_minima: datos.edad_minima,
          is_first_purchase: datos.is_first_purchase,
          limite_usos: datos.limite_usos,
          activo: datos.activo
        })
        .eq('id', id);

      if (error) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo actualizar el cupón.') };
      }

      await this.registrarAuditLog(
        'Modificó cupón de descuento',
        { id, ...datos },
        adminId
      );
      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo actualizar el cupón.') };
    }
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
      return false;
    }
  }

  async eliminarFuncionesEnLote(
    ids: string[],
    adminId: string | null = null
  ): Promise<{ eliminadas: number; bloqueadas: number; errores: string[] }> {
    let eliminadas = 0;
    let bloqueadas = 0;
    const errores: string[] = [];

    for (const id of ids) {
      const res = await this.cancelarFuncion(id, adminId);
      if (res.exito) {
        eliminadas++;
      } else {
        bloqueadas++;
        if (res.error && !errores.includes(res.error)) {
          errores.push(res.error);
        }
      }
    }

    return { eliminadas, bloqueadas, errores };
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

  private leerRolesLocales(): RolPersonalizado[] {
    try {
      const raw = localStorage.getItem(ROLES_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as RolPersonalizado[];
      }
    } catch {
    }
    return [
      {
        id: 'rol-solo-reportes-local',
        nombre: 'Solo Reportes',
        descripcion: 'Acceso exclusivo a métricas de facturación, gráficos y exportación de reportes.',
        permisos: ['reportes']
      }
    ];
  }

  private guardarRolesLocales(lista: RolPersonalizado[]): void {
    try {
      localStorage.setItem(ROLES_LOCAL_KEY, JSON.stringify(lista));
    } catch {
    }
  }

  async cargarRolesPersonalizados(): Promise<RolPersonalizado[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('roles_personalizados')
        .select('*')
        .order('nombre', { ascending: true });

      if (!error && data) {
        const lista: RolPersonalizado[] = data.map((row: Record<string, unknown>) => ({
          id: String(row['id']),
          nombre: String(row['nombre']),
          descripcion: row['descripcion'] ? String(row['descripcion']) : null,
          permisos: Array.isArray(row['permisos']) ? (row['permisos'] as PermisoAdmin[]) : [],
          created_at: row['created_at'] ? String(row['created_at']) : undefined
        }));
        this.rolesPersonalizados.set(lista);
        return lista;
      }
    } catch {
    }

    const locales = this.leerRolesLocales();
    this.rolesPersonalizados.set(locales);
    return locales;
  }

  async crearRolPersonalizado(
    datos: { nombre: string; descripcion: string; permisos: PermisoAdmin[] },
    adminId: string | null = null
  ): Promise<{ exito: boolean; rol?: RolPersonalizado; error?: string }> {
    const payload = {
      nombre: datos.nombre.trim(),
      descripcion: datos.descripcion.trim() || null,
      permisos: datos.permisos
    };

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('roles_personalizados')
        .insert(payload)
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          return { exito: false, error: `Ya existe un rol personalizado con el nombre "${payload.nombre}".` };
        }
        if (error.code === '42P01' || error.message.toLowerCase().includes('does not exist')) {
          const nuevoLocal: RolPersonalizado = {
            id: `rol-${Date.now()}`,
            ...payload,
            created_at: new Date().toISOString()
          };
          const actualizados = [...this.leerRolesLocales(), nuevoLocal];
          this.guardarRolesLocales(actualizados);
          this.rolesPersonalizados.set(actualizados);
          await this.registrarAuditLog('Creó rol personalizado', { nombre: payload.nombre, permisos: payload.permisos }, adminId);
          return { exito: true, rol: nuevoLocal };
        }
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo guardar el rol personalizado.') };
      }

      if (data) {
        await this.registrarAuditLog('Creó rol personalizado', { nombre: payload.nombre, permisos: payload.permisos }, adminId);
        await this.cargarRolesPersonalizados();
        return { exito: true, rol: data as RolPersonalizado };
      }
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo completar la operación.') };
    }

    return { exito: false, error: 'No se pudo crear el rol personalizado.' };
  }

  async actualizarRolPersonalizado(
    id: string,
    datos: { nombre: string; descripcion: string; permisos: PermisoAdmin[] },
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    const payload = {
      nombre: datos.nombre.trim(),
      descripcion: datos.descripcion.trim() || null,
      permisos: datos.permisos
    };

    try {
      const { error } = await this.supabaseServicio.cliente
        .from('roles_personalizados')
        .update(payload)
        .eq('id', id);

      if (error) {
        if (error.code === '23505') {
          return { exito: false, error: `Ya existe otro rol con el nombre "${payload.nombre}".` };
        }
        if (!id.startsWith('rol-')) {
          return { exito: false, error: formatearErrorAmigable(error, 'No se pudo guardar el rol personalizado.') };
        }
      }
    } catch (err) {
      if (!id.startsWith('rol-')) {
        return { exito: false, error: formatearErrorAmigable(err, 'No se pudo actualizar el rol personalizado.') };
      }
    }

    if (id.startsWith('rol-')) {
      const actualizados = this.rolesPersonalizados().map((r) => (r.id === id ? { ...r, ...payload } : r));
      this.guardarRolesLocales(actualizados);
      this.rolesPersonalizados.set(actualizados);
    } else {
      await this.cargarRolesPersonalizados();
    }

    await this.registrarAuditLog('Modificó rol personalizado', { id, nombre: payload.nombre, permisos: payload.permisos }, adminId);
    return { exito: true };
  }

  async eliminarRolPersonalizado(
    id: string,
    nombre: string,
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('roles_personalizados')
        .delete()
        .eq('id', id);

      if (error && !id.startsWith('rol-')) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo eliminar el rol personalizado.') };
      }
    } catch (err) {
      if (!id.startsWith('rol-')) {
        return { exito: false, error: formatearErrorAmigable(err, 'No se pudo eliminar el rol personalizado.') };
      }
    }

    if (id.startsWith('rol-')) {
      const restantes = this.rolesPersonalizados().filter((r) => r.id !== id);
      this.guardarRolesLocales(restantes);
      this.rolesPersonalizados.set(restantes);
    } else {
      await this.cargarRolesPersonalizados();
    }

    await this.cargarUsuariosRegistrados();
    await this.registrarAuditLog('Eliminó rol personalizado', { id, nombre }, adminId);
    return { exito: true };
  }

  async cargarUsuariosRegistrados(): Promise<UsuarioAdminListado[]> {
    try {
      const resConRol = await this.supabaseServicio.cliente
        .from('users_profiles')
        .select('id, nombre, apellido, rol, custom_role_id, created_at, rol_personalizado:roles_personalizados(nombre)')
        .order('created_at', { ascending: false });

      if (!resConRol.error && resConRol.data) {
        const lista = resConRol.data.map((row: Record<string, unknown>) => {
          const rp = row['rol_personalizado'] as { nombre?: string } | { nombre?: string }[] | null;
          const rolObj = Array.isArray(rp) ? rp[0] : rp;
          return {
            id: String(row['id']),
            nombre: row['nombre'] ? String(row['nombre']) : '',
            apellido: row['apellido'] ? String(row['apellido']) : '',
            rol: (row['rol'] as RolUsuario) || 'cliente',
            custom_role_id: row['custom_role_id'] ? String(row['custom_role_id']) : null,
            rol_personalizado_nombre: rolObj?.nombre ?? null,
            created_at: row['created_at'] ? String(row['created_at']) : undefined
          };
        });
        this.usuariosAdmin.set(lista);
        return lista;
      }

      const resSimple = await this.supabaseServicio.cliente
        .from('users_profiles')
        .select('id, nombre, apellido, rol, created_at')
        .order('created_at', { ascending: false });

      if (!resSimple.error && resSimple.data) {
        const lista: UsuarioAdminListado[] = resSimple.data.map((row: Record<string, unknown>) => ({
          id: String(row['id']),
          nombre: row['nombre'] ? String(row['nombre']) : '',
          apellido: row['apellido'] ? String(row['apellido']) : '',
          rol: (row['rol'] as RolUsuario) || 'cliente',
          custom_role_id: null,
          rol_personalizado_nombre: null,
          created_at: row['created_at'] ? String(row['created_at']) : undefined
        }));
        this.usuariosAdmin.set(lista);
        return lista;
      }
    } catch {
    }

    this.usuariosAdmin.set([]);
    return [];
  }

  async asignarRolPersonalizadoAUsuario(
    targetUserId: string,
    targetNombre: string,
    customRoleId: string | null,
    nombreRol: string | null,
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('users_profiles')
        .update({
          custom_role_id: customRoleId,
          updated_at: new Date().toISOString()
        })
        .eq('id', targetUserId);

      if (error) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo guardar el rol personalizado.') };
      }

      this.usuariosAdmin.update((lista) =>
        lista.map((u) =>
          u.id === targetUserId
            ? {
                ...u,
                custom_role_id: customRoleId,
                rol_personalizado_nombre: nombreRol
              }
            : u
        )
      );

      await this.registrarAuditLog(
        customRoleId ? 'Asignó rol personalizado' : 'Quitó rol personalizado',
        {
          usuario_id: targetUserId,
          usuario: targetNombre,
          custom_role_id: customRoleId,
          rol_personalizado: nombreRol || 'Ninguno'
        },
        adminId
      );

      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo completar la operación.') };
    }
  }

  async crearPeliculaEnSupabase(
    pelicula: Omit<Pelicula, 'id'>,
    adminId: string | null = null
  ): Promise<Pelicula> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('movies')
        .insert({
          titulo: pelicula.titulo,
          sinopsis: pelicula.sinopsis || null,
          duracion_minutos: pelicula.duracion_minutos,
          restriccion_edad: pelicula.restriccion_edad,
          poster_url: pelicula.poster_url || null,
          estreno_fecha: pelicula.estreno_fecha,
          generos: pelicula.generos,
          is_preventa: Boolean(pelicula.is_preventa)
        })
        .select()
        .single();

      if (!error && data) {
        await this.registrarAuditLog(
          'Creó película',
          { titulo: pelicula.titulo, duracion: pelicula.duracion_minutos },
          adminId
        );
        return data as Pelicula;
      }
    } catch {
    }

    const fallback: Pelicula = {
      ...pelicula,
      id: `peli-${Date.now()}`
    };
    await this.registrarAuditLog(
      'Creó película',
      { titulo: fallback.titulo, duracion: fallback.duracion_minutos },
      adminId
    );
    return fallback;
  }

  async actualizarPeliculaEnSupabase(
    id: string,
    pelicula: Omit<Pelicula, 'id'>,
    adminId: string | null = null
  ): Promise<{ exito: boolean; pelicula?: Pelicula; error?: string }> {
    const payload = {
      titulo: pelicula.titulo,
      sinopsis: pelicula.sinopsis || null,
      duracion_minutos: pelicula.duracion_minutos,
      restriccion_edad: pelicula.restriccion_edad,
      poster_url: pelicula.poster_url || null,
      estreno_fecha: pelicula.estreno_fecha,
      generos: pelicula.generos
    };

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('movies')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (error && !id.startsWith('peli-')) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo actualizar la película.') };
      }

      const actualizada: Pelicula = data ? (data as Pelicula) : { id, ...pelicula };
      await this.registrarAuditLog(
        'Modificó película',
        { id, titulo: actualizada.titulo, duracion: actualizada.duracion_minutos },
        adminId
      );
      return { exito: true, pelicula: actualizada };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo actualizar la película.') };
    }
  }

  async eliminarPeliculaEnSupabase(
    id: string,
    titulo: string,
    adminId: string | null = null
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      if (!id.startsWith('peli-')) {
        const { data: funcionesActivas } = await this.supabaseServicio.cliente
          .from('functions')
          .select('id')
          .eq('movie_id', id)
          .eq('estado', 'activa')
          .limit(1);

        if (funcionesActivas && funcionesActivas.length > 0) {
          return {
            exito: false,
            error: `No se puede eliminar "${titulo}" porque tiene funciones activas asociadas. Cancelalas primero desde la pestaña Funciones.`
          };
        }

        const { error } = await this.supabaseServicio.cliente
          .from('movies')
          .delete()
          .eq('id', id);

        if (error) {
          return { exito: false, error: formatearErrorAmigable(error, 'No se pudo eliminar la película.') };
        }
      }

      await this.registrarAuditLog('Eliminó película', { id, titulo }, adminId);
      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo eliminar la película.') };
    }
  }
}
