import { RolUsuario } from './usuario.model';

export interface LogAuditoria {
  id: string;
  admin_id?: string | null;
  accion: string;
  detalles?: Record<string, unknown> | null;
  fecha_hora: string;
  admin_nombre?: string;
}

export interface PeliculaEstadistica {
  titulo: string;
  vistas: number;
  recaudacion: number;
  porcentaje: number;
}

export interface CandyEstadistica {
  nombre: string;
  vendidos: number;
  categoria: string;
  recaudacion: number;
  porcentaje: number;
}

export interface ReporteMetricas {
  totalFacturado: number;
  totalEntradas: number;
  totalSnacks: number;
  peliculasMasVistas: PeliculaEstadistica[];
  candyMasVendido: CandyEstadistica[];
}

export type EstadoPropuesta = 'pendiente' | 'aceptada' | 'rechazada';

export interface PropuestaPelicula {
  id: string;
  user_id: string;
  titulo: string;
  descripcion: string;
  motivo: string;
  estado: EstadoPropuesta;
  created_at: string;
  cliente_nombre?: string;
}

export interface UsuarioAdminListado {
  id: string;
  nombre?: string;
  apellido?: string;
  rol: RolUsuario;
  custom_role_id?: string | null;
  rol_personalizado_nombre?: string | null;
  created_at?: string;
}
