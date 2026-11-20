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
export type EstadoFuncion = 'activa' | 'cancelada';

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
  estado?: EstadoFuncion;
  motivo_cancelacion?: string | null;
  butacas_disponibles?: number;
  en_lista_espera?: number;
  created_at?: string;
  sala?: SalaCine;
  movie?: Pelicula;
}

export type EstadoListaEspera = 'esperando' | 'notificado' | 'completado' | 'expirado' | 'cancelado';

export interface ItemListaEspera {
  id: string;
  function_id: string;
  user_id: string;
  estado: EstadoListaEspera;
  posicion: number;
  notificado_en?: string | null;
  expira_en?: string | null;
  created_at: string;
  funcion_inicio?: string;
  pelicula_id?: string;
  pelicula_titulo?: string;
  sala_nombre?: string;
  formato?: string;
  idioma?: string;
}

export type TipoNotificacion = 'lista_espera' | 'funcion_cancelada' | 'general';

export interface MetadataNotificacion {
  function_id?: string;
  movie_id?: string;
  movie_titulo?: string;
  monto_acreditado?: number;
  expira_en?: string;
  motivo?: string;
  lista_espera_id?: string;
}

export interface NotificacionUsuario {
  id: string;
  user_id: string;
  tipo: TipoNotificacion;
  titulo: string;
  mensaje: string;
  leida: boolean;
  metadata: MetadataNotificacion;
  created_at: string;
}

export interface DisponibilidadFuncion {
  function_id: string;
  capacidad_total: number;
  ocupadas: number;
  disponibles: number;
  en_lista_espera: number;
}

export interface ResultadoCancelacionAtomica {
  exito: boolean;
  tickets_afectados: number;
  credito_total_acreditado: number;
  usuarios_notificados: number;
  espera_cancelados: number;
  error?: string;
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
