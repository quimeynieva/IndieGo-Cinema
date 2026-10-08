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
