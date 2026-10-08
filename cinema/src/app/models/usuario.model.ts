import { User } from '@supabase/supabase-js';

export type RolUsuario = 'cliente' | 'empleado' | 'admin';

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
