export interface Pelicula {
  id: string;
  titulo: string;
  sinopsis?: string | null;
  duracion_minutos: number;
  restriccion_edad: number;
  poster_url?: string | null;
  estreno_fecha: string;
  generos: string[];
  is_preventa?: boolean;
  precio_preventa?: number | null;
  categoria_temporal?: 'cartelera' | 'preventa' | 'proximamente';
  created_at?: string;

  promedio_resenas?: number;
  total_resenas?: number;
}
