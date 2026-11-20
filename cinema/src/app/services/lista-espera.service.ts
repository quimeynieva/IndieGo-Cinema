import { Injectable, inject, signal, WritableSignal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { NotificacionesService } from './notificaciones.service';
import { DisponibilidadFuncion, EstadoListaEspera, ItemListaEspera } from '../models/funcion.model';
import { formatearErrorAmigable } from '../utils/errores';

const WAITLIST_LOCAL_KEY = 'indiego_lista_espera_local';

@Injectable({
  providedIn: 'root'
})
export class ListaEsperaService {
  private readonly supabaseServicio = inject(SupabaseService);
  private readonly notificacionesServicio = inject(NotificacionesService);

  readonly misListasEspera: WritableSignal<ItemListaEspera[]> = signal<ItemListaEspera[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);

  private leerCacheLocal(): ItemListaEspera[] {
    try {
      const raw = localStorage.getItem(WAITLIST_LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ItemListaEspera[]) : [];
    } catch {
      return [];
    }
  }

  private guardarCacheLocal(lista: ItemListaEspera[]): void {
    try {
      localStorage.setItem(WAITLIST_LOCAL_KEY, JSON.stringify(lista));
    } catch {
    }
  }

  async obtenerDisponibilidadFunciones(functionIds: string[]): Promise<Map<string, DisponibilidadFuncion>> {
    const mapa = new Map<string, DisponibilidadFuncion>();
    if (!functionIds || functionIds.length === 0) return mapa;

    const uuids = functionIds.filter((id) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    );

    if (uuids.length > 0) {
      try {
        const { data, error } = await this.supabaseServicio.cliente.rpc('obtener_disponibilidad_funciones', {
          p_function_ids: uuids
        });

        if (!error && Array.isArray(data)) {
          for (const row of data as Array<Record<string, unknown>>) {
            const fid = String(row['function_id']);
            mapa.set(fid, {
              function_id: fid,
              capacidad_total: Number(row['capacidad_total'] ?? 518),
              ocupadas: Number(row['ocupadas'] ?? 0),
              disponibles: Number(row['disponibles'] ?? 0),
              en_lista_espera: Number(row['en_lista_espera'] ?? 0)
            });
          }
          return mapa;
        }
      } catch {
      }
    }

    return mapa;
  }

  async cargarMiListaEspera(userId: string): Promise<ItemListaEspera[]> {
    this.cargando.set(true);
    try {
      const { data, error } = await this.supabaseServicio.cliente.rpc('obtener_mi_lista_espera');
      if (!error && Array.isArray(data)) {
        const lista: ItemListaEspera[] = (data as Array<Record<string, unknown>>).map((row) => ({
          id: String(row['id']),
          function_id: String(row['function_id']),
          user_id: String(row['user_id']),
          estado: (row['estado'] as EstadoListaEspera) || 'esperando',
          posicion: Number(row['posicion'] ?? 1),
          notificado_en: row['notificado_en'] ? String(row['notificado_en']) : null,
          expira_en: row['expira_en'] ? String(row['expira_en']) : null,
          created_at: String(row['created_at'] || new Date().toISOString()),
          funcion_inicio: row['funcion_inicio'] ? String(row['funcion_inicio']) : undefined,
          pelicula_id: row['pelicula_id'] ? String(row['pelicula_id']) : undefined,
          pelicula_titulo: row['pelicula_titulo'] ? String(row['pelicula_titulo']) : undefined,
          sala_nombre: row['sala_nombre'] ? String(row['sala_nombre']) : undefined,
          formato: row['formato'] ? String(row['formato']) : undefined,
          idioma: row['idioma'] ? String(row['idioma']) : undefined
        }));
        this.misListasEspera.set(lista);
        this.cargando.set(false);
        return lista;
      }
    } catch {
    }

    const locales = this.leerCacheLocal().filter(
      (i) => i.user_id === userId && (i.estado === 'esperando' || i.estado === 'notificado')
    );
    this.misListasEspera.set(locales);
    this.cargando.set(false);
    return locales;
  }

  async obtenerMiTurnoEnFuncion(functionId: string, userId: string): Promise<ItemListaEspera | null> {
    const lista = await this.cargarMiListaEspera(userId);
    return lista.find((item) => item.function_id === functionId) ?? null;
  }

  async anotarseEnListaEspera(
    functionId: string,
    userId: string,
    meta?: { peliculaTitulo?: string; salaNombre?: string; funcionInicio?: string; peliculaId?: string }
  ): Promise<{ exito: boolean; error?: string }> {
    await this.notificacionesServicio.solicitarPermisoPush();

    try {
      const { error } = await this.supabaseServicio.cliente
        .from('lista_espera')
        .insert({
          function_id: functionId,
          user_id: userId,
          estado: 'esperando'
        });

      if (error) {
        if (error.code === '23505' || error.message.toLowerCase().includes('unique')) {
          return { exito: false, error: 'Ya estás anotado en la lista de espera de esta función.' };
        }
        if (error.code === '42P01' || error.code === '23503' || error.message.toLowerCase().includes('does not exist')) {
          const locales = this.leerCacheLocal();
          if (locales.some((l) => l.function_id === functionId && l.user_id === userId && (l.estado === 'esperando' || l.estado === 'notificado'))) {
            return { exito: false, error: 'Ya estás anotado en la lista de espera de esta función.' };
          }
          const posicion = locales.filter((l) => l.function_id === functionId && l.estado === 'esperando').length + 1;
          const nuevo: ItemListaEspera = {
            id: `le-${Date.now()}`,
            function_id: functionId,
            user_id: userId,
            estado: 'esperando',
            posicion,
            created_at: new Date().toISOString(),
            pelicula_titulo: meta?.peliculaTitulo,
            sala_nombre: meta?.salaNombre,
            funcion_inicio: meta?.funcionInicio,
            pelicula_id: meta?.peliculaId
          };
          this.guardarCacheLocal([...locales, nuevo]);
          this.misListasEspera.update((prev) => [...prev, nuevo]);
          return { exito: true };
        }
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo completar tu inscripción en la lista de espera.') };
      }

      await this.cargarMiListaEspera(userId);
      return { exito: true };
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo completar tu inscripción en la lista de espera.') };
    }
  }

  async salirDeListaEspera(item: ItemListaEspera): Promise<{ exito: boolean; error?: string }> {
    const eraNotificado = item.estado === 'notificado';

    try {
      if (!item.id.startsWith('le-')) {
        const { error } = await this.supabaseServicio.cliente
          .from('lista_espera')
          .update({ estado: 'cancelado' })
          .eq('id', item.id);
        if (error) {
          return { exito: false, error: formatearErrorAmigable(error, 'No se pudo cancelar tu lugar en la lista de espera.') };
        }
      }
    } catch (err) {
      if (!item.id.startsWith('le-')) {
        return { exito: false, error: formatearErrorAmigable(err, 'No se pudo cancelar tu lugar en la lista de espera.') };
      }
    }

    this.misListasEspera.update((lista) => lista.filter((l) => l.id !== item.id));
    const locales = this.leerCacheLocal().filter((l) => l.id !== item.id);
    this.guardarCacheLocal(locales);

    if (eraNotificado) {
      await this.procesarListaEspera(item.function_id);
    }

    return { exito: true };
  }

  async procesarListaEspera(functionId: string): Promise<{ notificado: boolean; error?: string }> {
    if (!functionId) return { notificado: false };
    try {
      const { data, error } = await this.supabaseServicio.cliente.rpc('procesar_lista_espera', {
        p_function_id: functionId
      });

      if (error) {
        return { notificado: false, error: formatearErrorAmigable(error, 'No se pudo actualizar la lista de espera.') };
      }

      const res = data as Record<string, unknown> | null;
      return { notificado: Boolean(res?.['notificado']) };
    } catch (err) {
      return { notificado: false, error: formatearErrorAmigable(err, 'No se pudo actualizar la lista de espera.') };
    }
  }

  async marcarCompletadoSiCorresponde(functionId: string, userId: string): Promise<void> {
    try {
      await this.supabaseServicio.cliente
        .from('lista_espera')
        .update({ estado: 'completado' })
        .eq('function_id', functionId)
        .eq('user_id', userId)
        .in('estado', ['esperando', 'notificado']);

      this.misListasEspera.update((lista) =>
        lista.filter((item) => !(item.function_id === functionId && item.user_id === userId))
      );
    } catch {
    }
  }

  async obtenerConteoEsperaPorFunciones(): Promise<Map<string, number>> {
    const mapa = new Map<string, number>();
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('lista_espera')
        .select('function_id, estado')
        .in('estado', ['esperando', 'notificado']);

      if (!error && data) {
        for (const row of data as Array<{ function_id: string }>) {
          mapa.set(row.function_id, (mapa.get(row.function_id) || 0) + 1);
        }
        return mapa;
      }
    } catch {
    }

    for (const item of this.leerCacheLocal()) {
      if (item.estado === 'esperando' || item.estado === 'notificado') {
        mapa.set(item.function_id, (mapa.get(item.function_id) || 0) + 1);
      }
    }
    return mapa;
  }
}
