import { Pelicula } from './pelicula.model';

export interface SalaCine {
  id: string;
  nombre: string;
  capacidad_total: number;
  precio_base?: number;
  precio_vip?: number;
  created_at?: string;
}

export type FormatoProyeccion = '2D' | '3D' | '4D' | '5D';
export type IdiomaProyeccion = 'Castellano' | 'Subtitulada';

export interface FuncionCine {
  id: string;
  movie_id: string;
  sala_id: string;
  fecha_hora_inicio: string;
  fecha_hora_fin: string;
  precio_base: number;
  precio_vip?: number;
  is_preventa: boolean;
  formato: FormatoProyeccion;
  idioma: IdiomaProyeccion;
  created_at?: string;
  sala?: SalaCine;
  movie?: Pelicula;
}

export interface ResenaPelicula {
  id: string;
  movie_id: string;
  user_profile_id: string;
  puntuacion: number;
  comentario: string;
  created_at?: string;
  autor_nombre?: string;
}

export interface AlertaEstreno {
  id?: string;
  movie_id: string;
  user_profile_id: string;
  notificado?: boolean;
  created_at?: string;
}
