import { Injectable, inject, signal, WritableSignal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { EstadoPropuesta, PropuestaPelicula } from '../models/admin.model';
import { formatearErrorAmigable } from '../utils/errores';

const PROPUESTAS_STORAGE_KEY = 'indiego_propuestas_local_cache';

@Injectable({
  providedIn: 'root'
})
export class PropuestasService {
  private readonly supabaseServicio = inject(SupabaseService);

  readonly misPropuestas: WritableSignal<PropuestaPelicula[]> = signal<PropuestaPelicula[]>([]);
  readonly todasLasPropuestas: WritableSignal<PropuestaPelicula[]> = signal<PropuestaPelicula[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);

  private leerCacheLocal(): PropuestaPelicula[] {
    try {
      const raw = localStorage.getItem(PROPUESTAS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PropuestaPelicula[]) : [];
    } catch {
      return [];
    }
  }

  private guardarCacheLocal(lista: PropuestaPelicula[]): void {
    try {
      localStorage.setItem(PROPUESTAS_STORAGE_KEY, JSON.stringify(lista));
    } catch {
    }
  }

  private formatearFila(item: Record<string, unknown>): PropuestaPelicula {
    const usuarioRel = item['usuario'] as { nombre?: string; apellido?: string } | { nombre?: string; apellido?: string }[] | null;
    const u = Array.isArray(usuarioRel) ? usuarioRel[0] : usuarioRel;
    const nombreCompleto = u
      ? `${u.nombre || ''} ${u.apellido || ''}`.trim()
      : String(item['cliente_nombre'] || '');

    return {
      id: String(item['id']),
      user_id: String(item['user_id']),
      titulo: String(item['titulo']),
      descripcion: String(item['descripcion']),
      motivo: String(item['motivo']),
      estado: (item['estado'] as EstadoPropuesta) || 'pendiente',
      created_at: String(item['created_at'] || new Date().toISOString()),
      cliente_nombre: nombreCompleto || 'Socio IndieGo'
    };
  }

  async cargarMisPropuestas(userId: string): Promise<PropuestaPelicula[]> {
    this.cargando.set(true);
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('propuestas_peliculas')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const lista = data.map((row) => this.formatearFila(row as Record<string, unknown>));
        this.misPropuestas.set(lista);
        this.cargando.set(false);
        return lista;
      }
    } catch {
    }

    const locales = this.leerCacheLocal().filter((p) => p.user_id === userId);
    this.misPropuestas.set(locales);
    this.cargando.set(false);
    return locales;
  }

  async cargarTodasLasPropuestas(): Promise<PropuestaPelicula[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('propuestas_peliculas')
        .select('*, usuario:users_profiles(nombre, apellido)')
        .order('created_at', { ascending: false });

      if (!error && data) {
        const lista = data.map((row) => this.formatearFila(row as Record<string, unknown>));
        this.todasLasPropuestas.set(lista);
        return lista;
      }

      const fallbackRes = await this.supabaseServicio.cliente
        .from('propuestas_peliculas')
        .select('*')
        .order('created_at', { ascending: false });

      if (!fallbackRes.error && fallbackRes.data) {
        const lista = fallbackRes.data.map((row) => this.formatearFila(row as Record<string, unknown>));
        this.todasLasPropuestas.set(lista);
        return lista;
      }
    } catch {
    }

    const locales = this.leerCacheLocal();
    this.todasLasPropuestas.set(locales);
    return locales;
  }

  async crearPropuesta(
    userId: string,
    datos: { titulo: string; descripcion: string; motivo: string },
    clienteNombre: string = 'Socio IndieGo'
  ): Promise<{ exito: boolean; propuesta?: PropuestaPelicula; error?: string }> {
    const pendientesActuales = this.misPropuestas().filter((p) => p.estado === 'pendiente');
    if (pendientesActuales.length > 0) {
      return {
        exito: false,
        error: 'Ya tienes una propuesta pendiente de revisión. Podrás enviar otra cuando el equipo la resuelva.'
      };
    }

    const payload = {
      user_id: userId,
      titulo: datos.titulo.trim(),
      descripcion: datos.descripcion.trim(),
      motivo: datos.motivo.trim(),
      estado: 'pendiente' as EstadoPropuesta
    };

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('propuestas_peliculas')
        .insert(payload)
        .select()
        .single();

      if (error) {
        if (error.code === '23505' || error.message.toLowerCase().includes('unique')) {
          return {
            exito: false,
            error: 'Solo puedes tener una propuesta pendiente a la vez. Espera a que se resuelva tu propuesta actual.'
          };
        }

        if (error.code === '42P01' || error.message.toLowerCase().includes('does not exist') || error.code === '23503') {
          const nuevaLocal: PropuestaPelicula = {
            id: `prop-${Date.now()}`,
            ...payload,
            created_at: new Date().toISOString(),
            cliente_nombre: clienteNombre
          };
          const todas = [nuevaLocal, ...this.leerCacheLocal()];
          this.guardarCacheLocal(todas);
          this.misPropuestas.update((prev) => [nuevaLocal, ...prev]);
          this.todasLasPropuestas.update((prev) => [nuevaLocal, ...prev]);
          return { exito: true, propuesta: nuevaLocal };
        }

        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo enviar la propuesta.') };
      }

      if (data) {
        const creada = this.formatearFila({
          ...(data as Record<string, unknown>),
          cliente_nombre: clienteNombre
        });
        this.misPropuestas.update((prev) => [creada, ...prev]);
        this.todasLasPropuestas.update((prev) => [creada, ...prev]);
        return { exito: true, propuesta: creada };
      }
    } catch (err) {
      return { exito: false, error: formatearErrorAmigable(err, 'No se pudo enviar la propuesta.') };
    }

    return { exito: false, error: 'No se pudo registrar la propuesta en este momento.' };
  }

  async actualizarEstadoPropuesta(
    propuestaId: string,
    estado: 'aceptada' | 'rechazada'
  ): Promise<{ exito: boolean; error?: string }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('propuestas_peliculas')
        .update({ estado })
        .eq('id', propuestaId);

      if (error && !propuestaId.startsWith('prop-')) {
        return { exito: false, error: formatearErrorAmigable(error, 'No se pudo actualizar el estado de la propuesta.') };
      }
    } catch (err) {
      if (!propuestaId.startsWith('prop-')) {
        return { exito: false, error: formatearErrorAmigable(err, 'No se pudo actualizar el estado de la propuesta.') };
      }
    }

    this.todasLasPropuestas.update((lista) =>
      lista.map((p) => (p.id === propuestaId ? { ...p, estado } : p))
    );
    this.misPropuestas.update((lista) =>
      lista.map((p) => (p.id === propuestaId ? { ...p, estado } : p))
    );

    const cache = this.leerCacheLocal();
    if (cache.some((p) => p.id === propuestaId)) {
      this.guardarCacheLocal(cache.map((p) => (p.id === propuestaId ? { ...p, estado } : p)));
    }

    return { exito: true };
  }
}
