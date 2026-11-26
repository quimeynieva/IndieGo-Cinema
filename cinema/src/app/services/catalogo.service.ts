import { Injectable, inject, signal, WritableSignal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { Pelicula } from '../models/pelicula.model';
import { FuncionCine, ResenaPelicula, AlertaEstreno, FormatoProyeccion, IdiomaProyeccion } from '../models/funcion.model';
import { formatearErrorAmigable } from '../utils/errores';

export const FECHA_REFERENCIA_BASE = '2026-10-07';

export function calcularDiasHastaEstreno(estrenoFecha: string | undefined | null): number {
  if (!estrenoFecha) return -9999;
  const soloFecha = estrenoFecha.slice(0, 10);
  const partes = soloFecha.split('-').map(Number);
  if (partes.length !== 3 || partes.some((n) => Number.isNaN(n))) return -9999;
  const [anio, mes, dia] = partes;
  const fechaEstrenoLocal = new Date(anio, mes - 1, dia, 0, 0, 0, 0);
  const ahora = new Date();
  const hoyLocal = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0, 0);
  return Math.round((fechaEstrenoLocal.getTime() - hoyLocal.getTime()) / (1000 * 60 * 60 * 24));
}

export function diferenciaDiasDesdeReferencia(fechaIsoODate: string | Date, fechaReferencia: string = FECHA_REFERENCIA_BASE): number {
  if (!fechaIsoODate) return -9999;
  const fecha = typeof fechaIsoODate === 'string' ? new Date(fechaIsoODate) : fechaIsoODate;
  const ref = new Date(`${fechaReferencia}T00:00:00`);
  return (fecha.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24);
}

@Injectable({
  providedIn: 'root'
})
export class CatalogoService {
  private readonly supabaseServicio = inject(SupabaseService);

  readonly peliculas: WritableSignal<Pelicula[]> = signal<Pelicula[]>([]);
  readonly top3Peliculas: WritableSignal<Pelicula[]> = signal<Pelicula[]>([]);
  readonly preventas: WritableSignal<Pelicula[]> = signal<Pelicula[]>([]);
  readonly proximamente: WritableSignal<Pelicula[]> = signal<Pelicula[]>([]);
  readonly todasLasPeliculas: WritableSignal<Pelicula[]> = signal<Pelicula[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);

  private readonly peliculasFallback: Pelicula[] = [
    {
      id: 'd1a2b3c4-0001-4000-8000-000000000001',
      titulo: 'Blade Runner',
      sinopsis: 'En un futuro distópico de Los Ángeles en 2019, el ex-blade runner Rick Deckard es llamado de su retiro para eliminar a cuatro replicantes fugitivos que han llegado a la Tierra en busca de su creador.',
      duracion_minutos: 117,
      restriccion_edad: 13,
      poster_url: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '1982-06-25',
      generos: ['Sci-Fi', 'Neo-Noir', 'Thriller'],
      is_preventa: false,
      categoria_temporal: 'cartelera',
      promedio_resenas: 4.8,
      total_resenas: 24
    },
    {
      id: 'd1a2b3c4-0002-4000-8000-000000000002',
      titulo: 'Pulp Fiction',
      sinopsis: 'Las vidas de dos matones de la mafia, la esposa de su jefe, un boxeador en decadencia y dos ladrones de poca monta se entrelazan en cuatro relatos de violencia, redención y humor negro.',
      duracion_minutos: 154,
      restriccion_edad: 18,
      poster_url: 'https://images.unsplash.com/photo-1594909122845-11baa439b7bf?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '1994-10-14',
      generos: ['Crimen', 'Drama', 'Comedia Negra'],
      is_preventa: false,
      categoria_temporal: 'cartelera',
      promedio_resenas: 4.9,
      total_resenas: 42
    },
    {
      id: 'd1a2b3c4-0003-4000-8000-000000000003',
      titulo: 'The Thing (El Enigma de Otro Mundo)',
      sinopsis: 'En una remota estación de investigación en la Antártida, un grupo de científicos estadounidenses descubre una forma de vida extraterrestre parásita que puede imitar a la perfección a otros organismos vivos.',
      duracion_minutos: 109,
      restriccion_edad: 18,
      poster_url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '1982-06-25',
      generos: ['Terror', 'Sci-Fi', 'Misterio'],
      is_preventa: false,
      categoria_temporal: 'cartelera',
      promedio_resenas: 4.7,
      total_resenas: 19
    },
    {
      id: 'd1a2b3c4-0004-4000-8000-000000000004',
      titulo: 'Back to the Future',
      sinopsis: 'Marty McFly, un adolescente de 1985, viaja accidentalmente al año 1955 en un DeLorean modificado por su excéntrico amigo científico Doc Brown, debiendo asegurarse de que sus padres se enamoren.',
      duracion_minutos: 116,
      restriccion_edad: 0,
      poster_url: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '1985-07-03',
      generos: ['Aventura', 'Comedia', 'Sci-Fi'],
      is_preventa: false,
      categoria_temporal: 'cartelera',
      promedio_resenas: 4.9,
      total_resenas: 31
    },
    {
      id: 'd1a2b3c4-0005-4000-8000-000000000005',
      titulo: 'Akira (Remasterizada 4K)',
      sinopsis: 'En Neo-Tokio tras la Tercera Guerra Mundial, Kaneda lidera una pandilla de motociclistas mientras su amigo Tetsuo adquiere poderes telequinéticos incontrolables tras un misterioso accidente militar.',
      duracion_minutos: 124,
      restriccion_edad: 18,
      poster_url: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '2026-10-24',
      generos: ['Animación', 'Sci-Fi', 'Acción'],
      is_preventa: true,
      precio_preventa: 3200,
      categoria_temporal: 'preventa',
      promedio_resenas: 5.0,
      total_resenas: 12
    },
    {
      id: 'd1a2b3c4-0006-4000-8000-000000000006',
      titulo: 'Terminator 2: Judgment Day (3D Remaster)',
      sinopsis: 'Un cyborg idéntico al que intentó asesinar a Sarah Connor es enviado desde el futuro para proteger a su hijo John Connor del mortífero modelo T-1000.',
      duracion_minutos: 137,
      restriccion_edad: 13,
      poster_url: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '2026-10-31',
      generos: ['Acción', 'Sci-Fi'],
      is_preventa: true,
      precio_preventa: 3500,
      categoria_temporal: 'preventa',
      promedio_resenas: 4.9,
      total_resenas: 38
    },
    {
      id: 'd1a2b3c4-0007-4000-8000-000000000007',
      titulo: 'Twin Peaks: Fire Walk with Me',
      sinopsis: 'Crónica desgarradora de los últimos siete días de vida de Laura Palmer en el enigmático pueblo de Twin Peaks, revelando los oscuros secretos detrás de su fachada idílica.',
      duracion_minutos: 135,
      restriccion_edad: 18,
      poster_url: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '2026-12-05',
      generos: ['Misterio', 'Drama', 'Terror'],
      is_preventa: false,
      categoria_temporal: 'proximamente',
      promedio_resenas: 4.6,
      total_resenas: 15
    },
    {
      id: 'd1a2b3c4-0008-4000-8000-000000000008',
      titulo: 'Alien: El Octavo Pasajero (Edición Especial)',
      sinopsis: 'La tripulación de la nave de carga comercial Nostromo intercepta una misteriosa transmisión de auxilio de un planeta desconocido, encontrando una letal forma de vida alienígena.',
      duracion_minutos: 117,
      restriccion_edad: 18,
      poster_url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      estreno_fecha: '2026-12-24',
      generos: ['Terror', 'Sci-Fi'],
      is_preventa: false,
      categoria_temporal: 'proximamente',
      promedio_resenas: 4.8,
      total_resenas: 27
    }
  ];

  constructor() {
    this.cargarCatalogo();
  }

  esProximamente(pelicula: Pelicula, funciones: FuncionCine[] = []): boolean {
    const diasHastaEstreno = calcularDiasHastaEstreno(pelicula.estreno_fecha);
    if (diasHastaEstreno >= 8 && diasHastaEstreno <= 30) return false;
    if (diasHastaEstreno > 30) return true;

    const ahoraMs = Date.now();
    if (funciones.length > 0) {
      const funcionesDentroDeUnMes = funciones.filter(
        (f) =>
          f.movie_id === pelicula.id &&
          f.estado !== 'cancelada' &&
          new Date(f.fecha_hora_inicio).getTime() > ahoraMs &&
          calcularDiasHastaEstreno(f.fecha_hora_inicio) <= 30
      );
      return funcionesDentroDeUnMes.length === 0;
    }
    if (pelicula.categoria_temporal) {
      return pelicula.categoria_temporal === 'proximamente';
    }
    return this.proximamente().some((p) => p.id === pelicula.id);
  }

  esPreventa(pelicula: Pelicula, _funciones: FuncionCine[] = []): boolean {
    const diasHastaEstreno = calcularDiasHastaEstreno(pelicula.estreno_fecha);
    return diasHastaEstreno >= 8 && diasHastaEstreno <= 30;
  }

  esCartelera(pelicula: Pelicula, funciones: FuncionCine[] = []): boolean {
    const diasHastaEstreno = calcularDiasHastaEstreno(pelicula.estreno_fecha);
    if (diasHastaEstreno >= 8) return false;
    const ahoraMs = Date.now();
    const funcionesDentroDeUnMes = funciones.filter(
      (f) =>
        f.movie_id === pelicula.id &&
        f.estado !== 'cancelada' &&
        new Date(f.fecha_hora_inicio).getTime() > ahoraMs &&
        calcularDiasHastaEstreno(f.fecha_hora_inicio) <= 30
    );
    return funcionesDentroDeUnMes.length > 0;
  }

  async cargarCatalogo(): Promise<void> {
    this.cargando.set(true);

    try {
      const ahoraIso = new Date().toISOString();
      const [resPelis, resFunciones] = await Promise.all([
        this.supabaseServicio.cliente
          .from('movies')
          .select('*')
          .order('titulo', { ascending: true }),
        this.supabaseServicio.cliente
          .from('functions')
          .select('*, sala:salas(*)')
          .gte('fecha_hora_inicio', ahoraIso)
          .order('fecha_hora_inicio', { ascending: true })
      ]);

      const listaPeliculas: Pelicula[] =
        !resPelis.error && resPelis.data && resPelis.data.length > 0
          ? (resPelis.data as Pelicula[])
          : this.peliculasFallback;

      const listaFunciones: FuncionCine[] =
        !resFunciones.error && resFunciones.data
          ? (resFunciones.data as FuncionCine[]).filter((f) => f.estado !== 'cancelada')
          : [];

      this.clasificarYGuardarPeliculas(listaPeliculas, listaFunciones);
    } catch {
      this.clasificarYGuardarPeliculas(this.peliculasFallback, []);
    } finally {
      this.cargando.set(false);
    }
  }

  private clasificarYGuardarPeliculas(peliculas: Pelicula[], funciones: FuncionCine[]): void {
    const listaCartelera: Pelicula[] = [];
    const listaPreventas: Pelicula[] = [];
    const listaProximamente: Pelicula[] = [];
    const ahoraMs = Date.now();

    for (const pelicula of peliculas) {
      const diasHastaEstreno = calcularDiasHastaEstreno(pelicula.estreno_fecha);
      const enVentanaPreventa = diasHastaEstreno >= 8 && diasHastaEstreno <= 30;
      const estrenoLejano = diasHastaEstreno > 30;
      const funcionesDentroDeUnMes = funciones.filter(
        (f) =>
          f.movie_id === pelicula.id &&
          f.estado !== 'cancelada' &&
          new Date(f.fecha_hora_inicio).getTime() > ahoraMs &&
          calcularDiasHastaEstreno(f.fecha_hora_inicio) <= 30
      );

      if (enVentanaPreventa) {
        pelicula.is_preventa = true;
        pelicula.categoria_temporal = 'preventa';
        listaPreventas.push(pelicula);
      } else if (estrenoLejano || funcionesDentroDeUnMes.length === 0) {
        pelicula.is_preventa = false;
        pelicula.categoria_temporal = 'proximamente';
        listaProximamente.push(pelicula);
      } else {
        pelicula.is_preventa = false;
        pelicula.categoria_temporal = 'cartelera';
        listaCartelera.push(pelicula);
      }
    }

    this.peliculas.set(listaCartelera);
    this.top3Peliculas.set(listaCartelera.slice(0, 3));
    this.preventas.set(listaPreventas);
    this.proximamente.set(listaProximamente);
    this.todasLasPeliculas.set([...listaCartelera, ...listaPreventas, ...listaProximamente]);
  }

  async obtenerPeliculaPorId(id: string): Promise<Pelicula | null> {
    const enMemoria =
      this.todasLasPeliculas().find((p) => p.id === id) ||
      this.peliculas().find((p) => p.id === id) ||
      this.preventas().find((p) => p.id === id) ||
      this.proximamente().find((p) => p.id === id);

    if (enMemoria) return enMemoria;

    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('movies')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (!error && data) {
        const p = data as Pelicula;
        if (this.esPreventa(p)) {
          p.is_preventa = true;
          p.categoria_temporal = 'preventa';
        } else if (this.esProximamente(p)) {
          p.is_preventa = false;
          p.categoria_temporal = 'proximamente';
        } else {
          p.is_preventa = false;
          p.categoria_temporal = 'cartelera';
        }
        return p;
      }
    } catch {
    }

    return this.peliculasFallback.find((p) => p.id === id) || null;
  }

  async obtenerFuncionesPorPelicula(movieId: string): Promise<FuncionCine[]> {
    const ahoraIso = new Date().toISOString();
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('functions')
        .select('*, sala:salas(*)')
        .eq('movie_id', movieId)
        .gte('fecha_hora_inicio', ahoraIso)
        .order('fecha_hora_inicio', { ascending: true });

      if (!error && data) {
        return (data as FuncionCine[]).filter((f) => f.estado !== 'cancelada');
      }
    } catch {
    }

    return [];
  }

  async obtenerFuncionPorId(funcionId: string): Promise<{ funcion: FuncionCine | null; pelicula: Pelicula | null }> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('functions')
        .select('*, sala:salas(*), movie:movies(*)')
        .eq('id', funcionId)
        .maybeSingle();

      if (!error && data) {
        const fn: FuncionCine = {
          id: String(data.id),
          movie_id: String(data.movie_id),
          sala_id: String(data.sala_id),
          fecha_hora_inicio: String(data.fecha_hora_inicio || ''),
          fecha_hora_fin: String(data.fecha_hora_fin || ''),
          precio_base: Number(data.precio_base || 4500),
          precio_vip: data.precio_vip ? Number(data.precio_vip) : undefined,
          is_preventa: Boolean(data.is_preventa),
          formato: (data.formato as FormatoProyeccion) || '2D',
          idioma: (data.idioma as IdiomaProyeccion) || 'Subtitulada',
          estado: data.estado === 'cancelada' ? 'cancelada' : 'activa',
          motivo_cancelacion: data.motivo_cancelacion ? String(data.motivo_cancelacion) : null,
          sala: data.sala || { id: String(data.sala_id), nombre: 'Sala Principal', capacidad_total: 518 }
        };
        const peli: Pelicula | null = data.movie ? (data.movie as Pelicula) : null;
        return { funcion: fn, pelicula: peli };
      }
    } catch {
    }

    return { funcion: null, pelicula: null };
  }

  async obtenerResenasPorPelicula(movieId: string): Promise<ResenaPelicula[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('reviews')
        .select('*, user_profile:users_profiles(nombre, apellido)')
        .eq('movie_id', movieId)
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        return data.map((item: Record<string, unknown>) => {
          const up = item['user_profile'] as { nombre?: string; apellido?: string } | null;
          const autorNombre = up ? `${up.nombre ?? ''} ${up.apellido ?? ''}`.trim() : 'Cinéfilo Anónimo';
          return {
            id: String(item['id']),
            movie_id: String(item['movie_id']),
            user_profile_id: String(item['user_profile_id']),
            puntuacion: Number(item['puntuacion']),
            comentario: String(item['comentario']),
            created_at: String(item['created_at']),
            autor_nombre: autorNombre || 'Cinéfilo Anónimo'
          };
        });
      }
    } catch {
    }

    return [];
  }

  async agregarResena(
    movieId: string,
    userProfileId: string,
    puntuacion: number,
    comentario: string
  ): Promise<{ error: string | null }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('reviews')
        .insert({
          movie_id: movieId,
          user_profile_id: userProfileId,
          puntuacion,
          comentario
        });

      if (error) {
        return { error: formatearErrorAmigable(error, 'No se pudo publicar tu reseña.') };
      }
      return { error: null };
    } catch (err) {
      return { error: formatearErrorAmigable(err, 'No se pudo publicar tu reseña.') };
    }
  }

  async activarAlertaEstreno(movieId: string, userProfileId: string): Promise<{ error: string | null }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('movie_alerts')
        .upsert({
          movie_id: movieId,
          user_profile_id: userProfileId,
          notificado: false
        });

      if (error) {
        return { error: formatearErrorAmigable(error, 'No se pudo activar la alerta de estreno.') };
      }
      return { error: null };
    } catch (err) {
      return { error: formatearErrorAmigable(err, 'No se pudo activar la alerta de estreno.') };
    }
  }

  async desactivarAlertaEstreno(movieId: string, userProfileId: string): Promise<{ error: string | null }> {
    try {
      const { error } = await this.supabaseServicio.cliente
        .from('movie_alerts')
        .delete()
        .eq('movie_id', movieId)
        .eq('user_profile_id', userProfileId);

      if (error) {
        return { error: formatearErrorAmigable(error, 'No se pudo desactivar la alerta de estreno.') };
      }
      return { error: null };
    } catch (err) {
      return { error: formatearErrorAmigable(err, 'No se pudo desactivar la alerta de estreno.') };
    }
  }

  async obtenerAlertasUsuario(userProfileId: string): Promise<string[]> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('movie_alerts')
        .select('movie_id')
        .eq('user_profile_id', userProfileId)
        .eq('notificado', false);

      if (!error && data) {
        return data.map((d: { movie_id: string }) => d.movie_id);
      }
    } catch {
    }
    return [];
  }
}
