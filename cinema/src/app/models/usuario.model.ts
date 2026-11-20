import { User } from '@supabase/supabase-js';

export type RolUsuario = 'cliente' | 'empleado' | 'admin';

export type PermisoAdmin =
  | 'peliculas'
  | 'funciones'
  | 'salas'
  | 'candy'
  | 'cupones'
  | 'reportes'
  | 'auditoria'
  | 'propuestas'
  | 'roles';

export interface PermisoAdminMeta {
  id: PermisoAdmin;
  etiqueta: string;
  descripcion: string;
}

export const PERMISOS_ADMIN_CATALOGO: readonly PermisoAdminMeta[] = [
  { id: 'reportes', etiqueta: 'Reportes', descripcion: 'Métricas de facturación, gráficos y exportación CSV/PDF' },
  { id: 'auditoria', etiqueta: 'Auditoría', descripcion: 'Visualización y gestión del historial de acciones' },
  { id: 'funciones', etiqueta: 'Funciones', descripcion: 'Programación con auto-asignación y cancelación técnica' },
  { id: 'peliculas', etiqueta: 'Películas', descripcion: 'Alta y gestión de títulos en el catálogo' },
  { id: 'salas', etiqueta: 'Salas', descripcion: 'Creación y administración de salas y capacidades' },
  { id: 'candy', etiqueta: 'Candy Bar', descripcion: 'Gestión de combos, productos, precios y puntos' },
  { id: 'cupones', etiqueta: 'Cupones', descripcion: 'Creación y administración de códigos promocionales' },
  { id: 'propuestas', etiqueta: 'Propuestas', descripcion: 'Revisión, aprobación y rechazo de películas sugeridas' },
  { id: 'roles', etiqueta: 'Roles y Permisos', descripcion: 'Creación de roles personalizados y asignación a usuarios' }
];

export interface RolPersonalizado {
  id: string;
  nombre: string;
  descripcion?: string | null;
  permisos: PermisoAdmin[];
  created_at?: string;
}

export interface PerfilUsuario {
  id: string;
  rol: RolUsuario;
  nombre?: string;
  apellido?: string;
  fecha_nacimiento?: string;
  sangre?: string;
  ojos?: string;
  vacaciones_dias?: number;
  puntos_fidelidad: number;
  saldo_credito: number;
  legajo?: string;
  custom_role_id?: string | null;
  rol_personalizado?: RolPersonalizado | null;
  created_at?: string;
  updated_at?: string;
}

export interface DatosRegistro {
  email: string;
  contrasena: string;
  nombre: string;
  apellido: string;
  fecha_nacimiento: string;
  sangre: string;
  ojos: string;
  vacaciones_dias: number;
}

export interface CredencialesLogin {
  email: string;
  contrasena: string;
}

export interface CanjePremio {
  id: string;
  user_id: string;
  producto_nombre: string;
  puntos_gastados: number;
  fecha: string;
  codigo_retiro: string;
}
