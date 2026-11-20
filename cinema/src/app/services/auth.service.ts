import { Injectable, inject, signal, computed, WritableSignal } from '@angular/core';
import { User, AuthChangeEvent, Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { formatearErrorAmigable } from '../utils/errores';
import {
  PerfilUsuario,
  DatosRegistro,
  CredencialesLogin,
  CanjePremio,
  RolUsuario,
  PermisoAdmin,
  PERMISOS_ADMIN_CATALOGO,
  RolPersonalizado
} from '../models/usuario.model';

export interface CuentaDemoConfig {
  rol: RolUsuario;
  etiqueta: string;
  subtitulo: string;
  email: string;
  contrasena: string;
  rutaDestino: string;
  perfilDemo: PerfilUsuario;
}

export const CUENTAS_DEMO: readonly CuentaDemoConfig[] = [
  {
    rol: 'admin',
    etiqueta: 'Administrador',
    subtitulo: 'Panel Admin, Salas y Auditoría',
    email: 'admin@indiego.com',
    contrasena: 'Admin1234!',
    rutaDestino: '/admin/dashboard',
    perfilDemo: {
      id: '11111111-1111-4111-8111-111111111101',
      rol: 'admin',
      nombre: 'Administrador',
      apellido: 'IndieGo',
      fecha_nacimiento: '1985-05-15',
      sangre: 'O+',
      ojos: 'Marrones',
      vacaciones_dias: 21,
      puntos_fidelidad: 1000,
      saldo_credito: 0,
      legajo: 'ADM-001',
      custom_role_id: null,
      rol_personalizado: null
    }
  },
  {
    rol: 'empleado',
    etiqueta: 'Empleado (Portería)',
    subtitulo: 'Validador QR y Despacho Candy',
    email: 'empleado@indiego.com',
    contrasena: 'Empleado1234!',
    rutaDestino: '/empleado/validador',
    perfilDemo: {
      id: '11111111-1111-4111-8111-111111111102',
      rol: 'empleado',
      nombre: 'Lucas',
      apellido: 'Portero',
      fecha_nacimiento: '1992-08-20',
      sangre: 'A+',
      ojos: 'Verdes',
      vacaciones_dias: 14,
      puntos_fidelidad: 250,
      saldo_credito: 0,
      legajo: 'EMP-001',
      custom_role_id: null,
      rol_personalizado: null
    }
  },
  {
    rol: 'cliente',
    etiqueta: 'Cliente / Socio',
    subtitulo: 'Cartelera, Entradas y Puntos Club',
    email: 'cliente@indiego.com',
    contrasena: 'Cliente1234!',
    rutaDestino: '/',
    perfilDemo: {
      id: '11111111-1111-4111-8111-111111111103',
      rol: 'cliente',
      nombre: 'Sofía',
      apellido: 'Cinéfila',
      fecha_nacimiento: '1995-03-10',
      sangre: 'B+',
      ojos: 'Azules',
      vacaciones_dias: 14,
      puntos_fidelidad: 650,
      saldo_credito: 2500,
      custom_role_id: null,
      rol_personalizado: null
    }
  }
];

const TODOS_LOS_PERMISOS_ADMIN: readonly PermisoAdmin[] = PERMISOS_ADMIN_CATALOGO.map((p) => p.id);
const DEMO_SESSION_KEY = 'indiego_demo_session';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly supabaseServicio = inject(SupabaseService);

  readonly usuario: WritableSignal<User | null> = signal<User | null>(null);
  readonly perfil: WritableSignal<PerfilUsuario | null> = signal<PerfilUsuario | null>(null);
  readonly estaAutenticado = computed(() => this.usuario() !== null);
  readonly rolActual = computed<RolUsuario>(() => this.perfil()?.rol ?? 'cliente');
  readonly historialCanjes: WritableSignal<CanjePremio[]> = signal<CanjePremio[]>([]);
  readonly esSesionDemoLocal = signal<boolean>(false);

  readonly permisosAdmin = computed<PermisoAdmin[]>(() => {
    const p = this.perfil();
    if (!p) return [];
    if (p.rol === 'admin') {
      return [...TODOS_LOS_PERMISOS_ADMIN];
    }
    const permisosRol = p.rol_personalizado?.permisos;
    if (Array.isArray(permisosRol)) {
      return permisosRol.filter((perm): perm is PermisoAdmin =>
        TODOS_LOS_PERMISOS_ADMIN.includes(perm as PermisoAdmin)
      );
    }
    return [];
  });

  readonly tieneAlgunPermisoAdmin = computed<boolean>(
    () => this.rolActual() === 'admin' || this.permisosAdmin().length > 0
  );

  constructor() {
    this.inicializarSesion();
  }

  tienePermisoAdmin(seccion: PermisoAdmin): boolean {
    if (this.rolActual() === 'admin') return true;
    return this.permisosAdmin().includes(seccion);
  }

  private async inicializarSesion(): Promise<void> {
    const { data: { session } } = await this.supabaseServicio.cliente.auth.getSession();
    if (session?.user) {
      this.esSesionDemoLocal.set(false);
      this.limpiarDemoStorage();
      this.usuario.set(session.user);
      await this.cargarPerfil(session.user.id);
    } else {
      this.restaurarSesionDemoLocal();
    }

    this.supabaseServicio.cliente.auth.onAuthStateChange(
      async (_evento: AuthChangeEvent, sesionActual: Session | null) => {
        if (sesionActual?.user) {
          this.esSesionDemoLocal.set(false);
          this.limpiarDemoStorage();
          this.usuario.set(sesionActual.user);
          await this.cargarPerfil(sesionActual.user.id);
        } else if (!this.esSesionDemoLocal()) {
          this.usuario.set(null);
          this.perfil.set(null);
        }
      }
    );
  }

  private restaurarSesionDemoLocal(): void {
    try {
      const guardado = sessionStorage.getItem(DEMO_SESSION_KEY);
      if (!guardado) return;
      const rol = guardado as RolUsuario;
      const cuenta = CUENTAS_DEMO.find((c) => c.rol === rol);
      if (cuenta) {
        this.activarSesionDemoEnMemoria(cuenta);
      }
    } catch {
    }
  }

  private activarSesionDemoEnMemoria(cuenta: CuentaDemoConfig): User {
    const usuarioDemo = {
      id: cuenta.perfilDemo.id,
      email: cuenta.email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: { provider: 'email' },
      user_metadata: {
        nombre: cuenta.perfilDemo.nombre,
        apellido: cuenta.perfilDemo.apellido,
        rol: cuenta.rol,
        fecha_nacimiento: cuenta.perfilDemo.fecha_nacimiento,
        sangre: cuenta.perfilDemo.sangre,
        ojos: cuenta.perfilDemo.ojos,
        vacaciones_dias: cuenta.perfilDemo.vacaciones_dias
      },
      created_at: new Date().toISOString()
    } as unknown as User;

    this.esSesionDemoLocal.set(true);
    this.usuario.set(usuarioDemo);
    this.perfil.set({ ...cuenta.perfilDemo });
    this.cargarHistorialCanjes(cuenta.perfilDemo.id);
    try {
      sessionStorage.setItem(DEMO_SESSION_KEY, cuenta.rol);
    } catch {
    }
    return usuarioDemo;
  }

  private limpiarDemoStorage(): void {
    try {
      sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
    }
  }

  private normalizarRolPersonalizado(raw: unknown): RolPersonalizado | null {
    if (!raw) return null;
    const item = Array.isArray(raw) ? raw[0] : raw;
    if (!item || typeof item !== 'object') return null;
    const rec = item as Record<string, unknown>;
    if (!rec['id']) return null;
    return {
      id: String(rec['id']),
      nombre: String(rec['nombre'] ?? ''),
      descripcion: rec['descripcion'] ? String(rec['descripcion']) : null,
      permisos: Array.isArray(rec['permisos']) ? (rec['permisos'] as PermisoAdmin[]) : [],
      created_at: rec['created_at'] ? String(rec['created_at']) : undefined
    };
  }

  async cargarPerfil(usuarioId: string): Promise<PerfilUsuario | null> {
    this.cargarHistorialCanjes(usuarioId);
    if (this.esSesionDemoLocal()) {
      return this.perfil();
    }

    let data: Record<string, unknown> | null = null;
    const resConRol = await this.supabaseServicio.cliente
      .from('users_profiles')
      .select('*, rol_personalizado:roles_personalizados(id, nombre, descripcion, permisos)')
      .eq('id', usuarioId)
      .maybeSingle();

    if (!resConRol.error && resConRol.data) {
      data = resConRol.data as Record<string, unknown>;
    } else {
      const resBasico = await this.supabaseServicio.cliente
        .from('users_profiles')
        .select('*')
        .eq('id', usuarioId)
        .maybeSingle();
      if (resBasico.error || !resBasico.data) {
        return null;
      }
      data = resBasico.data as Record<string, unknown>;
    }

    if (data) {
      const rolNormalizado = this.normalizarRolPersonalizado(data['rol_personalizado']);
      const perfilCargado: PerfilUsuario = {
        ...(data as unknown as PerfilUsuario),
        custom_role_id: data['custom_role_id'] ? String(data['custom_role_id']) : null,
        rol_personalizado: rolNormalizado
      };

      if (perfilCargado.custom_role_id && !perfilCargado.rol_personalizado) {
        const { data: rolData } = await this.supabaseServicio.cliente
          .from('roles_personalizados')
          .select('id, nombre, descripcion, permisos')
          .eq('id', perfilCargado.custom_role_id)
          .maybeSingle();
        if (rolData) {
          perfilCargado.rol_personalizado = this.normalizarRolPersonalizado(rolData);
        }
      }

      const userMeta = this.usuario()?.user_metadata;
      if (userMeta) {
        const patch: Record<string, unknown> = {};
        if (!perfilCargado.nombre && userMeta['nombre']) patch['nombre'] = userMeta['nombre'];
        if (!perfilCargado.apellido && userMeta['apellido']) patch['apellido'] = userMeta['apellido'];
        if (!perfilCargado.fecha_nacimiento && userMeta['fecha_nacimiento']) patch['fecha_nacimiento'] = userMeta['fecha_nacimiento'];
        if (!perfilCargado.sangre && userMeta['sangre']) patch['sangre'] = userMeta['sangre'];
        if (!perfilCargado.ojos && userMeta['ojos']) patch['ojos'] = userMeta['ojos'];
        if ((perfilCargado.vacaciones_dias === undefined || perfilCargado.vacaciones_dias === null) && userMeta['vacaciones_dias'] !== undefined) {
          patch['vacaciones_dias'] = Number(userMeta['vacaciones_dias']);
        }
        if (Object.keys(patch).length > 0) {
          patch['updated_at'] = new Date().toISOString();
          await this.supabaseServicio.cliente.from('users_profiles').update(patch).eq('id', usuarioId);
          Object.assign(perfilCargado, patch);
        }
      }
      this.perfil.set(perfilCargado);
      return perfilCargado;
    }

    return null;
  }

  cargarHistorialCanjes(usuarioId: string): void {
    try {
      const guardados = localStorage.getItem(`indiego_canjes_${usuarioId}`);
      if (guardados) {
        this.historialCanjes.set(JSON.parse(guardados));
      } else {
        this.historialCanjes.set([]);
      }
    } catch {
      this.historialCanjes.set([]);
    }
  }

  registrarCanje(canje: CanjePremio): void {
    this.historialCanjes.update((prev) => [canje, ...prev]);
    try {
      localStorage.setItem(
        `indiego_canjes_${canje.user_id}`,
        JSON.stringify(this.historialCanjes())
      );
    } catch {
    }
  }

  async registrarUsuario(datos: DatosRegistro): Promise<{ usuario: User | null; error: string | null }> {
    const emailNormalizado = datos.email.trim().toLowerCase();

    const { data, error } = await this.supabaseServicio.cliente.auth.signUp({
      email: emailNormalizado,
      password: datos.contrasena,
      options: {
        data: {
          nombre: datos.nombre.trim(),
          apellido: datos.apellido.trim(),
          fecha_nacimiento: datos.fecha_nacimiento,
          sangre: datos.sangre,
          ojos: datos.ojos,
          vacaciones_dias: Number(datos.vacaciones_dias) || 0,
          rol: 'cliente'
        }
      }
    });

    if (error) {
      return {
        usuario: null,
        error: formatearErrorAmigable(error, 'No pudimos completar tu registro. Verificá los datos e intentá nuevamente.')
      };
    }

    if (data?.user && (!data.user.identities || data.user.identities.length === 0)) {
      return { usuario: null, error: 'El correo electrónico ya se encuentra registrado en el sistema. Por favor, inicia sesión.' };
    }

    const nuevoUsuario = data?.user ?? null;
    if (nuevoUsuario) {
      this.esSesionDemoLocal.set(false);
      this.limpiarDemoStorage();
      await this.supabaseServicio.cliente
        .from('users_profiles')
        .upsert({
          id: nuevoUsuario.id,
          rol: 'cliente',
          nombre: datos.nombre.trim(),
          apellido: datos.apellido.trim(),
          fecha_nacimiento: datos.fecha_nacimiento,
          sangre: datos.sangre,
          ojos: datos.ojos,
          vacaciones_dias: Number(datos.vacaciones_dias) || 0,
          puntos_fidelidad: 0,
          saldo_credito: 0,
          updated_at: new Date().toISOString()
        });

      this.usuario.set(nuevoUsuario);
      await this.cargarPerfil(nuevoUsuario.id);
    }

    return { usuario: nuevoUsuario, error: null };
  }

  async iniciarSesion(credenciales: CredencialesLogin): Promise<{ usuario: User | null; error: string | null }> {
    const { data, error } = await this.supabaseServicio.cliente.auth.signInWithPassword({
      email: credenciales.email.trim().toLowerCase(),
      password: credenciales.contrasena
    });

    if (error) {
      return {
        usuario: null,
        error: formatearErrorAmigable(error, 'No pudimos iniciar sesión. Verificá tus credenciales.')
      };
    }

    if (data.user) {
      this.esSesionDemoLocal.set(false);
      this.limpiarDemoStorage();
      this.usuario.set(data.user);
      await this.cargarPerfil(data.user.id);
    }

    return { usuario: data.user, error: null };
  }

  async iniciarSesionDemoRapido(
    cuenta: CuentaDemoConfig
  ): Promise<{ usuario: User | null; modoLocal: boolean; error: string | null }> {
    const resSupabase = await this.iniciarSesion({
      email: cuenta.email,
      contrasena: cuenta.contrasena
    });

    if (resSupabase.usuario && !resSupabase.error) {
      return { usuario: resSupabase.usuario, modoLocal: false, error: null };
    }

    const usuarioDemo = this.activarSesionDemoEnMemoria(cuenta);
    return { usuario: usuarioDemo, modoLocal: true, error: null };
  }

  async cerrarSesion(): Promise<{ error: string | null }> {
    const eraDemo = this.esSesionDemoLocal();
    this.esSesionDemoLocal.set(false);
    this.limpiarDemoStorage();

    if (!eraDemo) {
      const { error } = await this.supabaseServicio.cliente.auth.signOut();
      if (error) {
        return { error: formatearErrorAmigable(error, 'No pudimos cerrar sesión correctamente.') };
      }
    }

    this.usuario.set(null);
    this.perfil.set(null);
    return { error: null };
  }

  async recuperarContrasena(email: string): Promise<{ exito: boolean; error: string | null }> {
    const emailNormalizado = email.trim().toLowerCase();
    const { error } = await this.supabaseServicio.cliente.auth.resetPasswordForEmail(emailNormalizado, {
      redirectTo: `${window.location.origin}/perfil`
    });

    if (error) {
      return {
        exito: false,
        error: formatearErrorAmigable(error, 'No pudimos enviar el correo de recuperación. Intentá nuevamente.')
      };
    }
    return { exito: true, error: null };
  }

  async actualizarPerfil(datos: Partial<PerfilUsuario>): Promise<{ exito: boolean; error: string | null }> {
    const usuarioActual = this.usuario();
    if (!usuarioActual) {
      return { exito: false, error: 'No hay sesión de usuario activa.' };
    }

    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString()
    };
    if (datos.nombre !== undefined) payload['nombre'] = datos.nombre.trim();
    if (datos.apellido !== undefined) payload['apellido'] = datos.apellido.trim();
    if (datos.fecha_nacimiento !== undefined) payload['fecha_nacimiento'] = datos.fecha_nacimiento;
    if (datos.sangre !== undefined) payload['sangre'] = datos.sangre;
    if (datos.ojos !== undefined) payload['ojos'] = datos.ojos;
    if (datos.vacaciones_dias !== undefined) payload['vacaciones_dias'] = Number(datos.vacaciones_dias) || 0;

    if (this.esSesionDemoLocal()) {
      this.perfil.update((prev) => (prev ? { ...prev, ...payload } as PerfilUsuario : null));
      return { exito: true, error: null };
    }

    const { error } = await this.supabaseServicio.cliente
      .from('users_profiles')
      .update(payload)
      .eq('id', usuarioActual.id);

    if (error) {
      return {
        exito: false,
        error: formatearErrorAmigable(error, 'No pudimos guardar los cambios de tu perfil.')
      };
    }

    await this.supabaseServicio.cliente.auth.updateUser({
      data: payload
    });

    await this.cargarPerfil(usuarioActual.id);
    return { exito: true, error: null };
  }

  async cambiarContrasena(nuevaContrasena: string): Promise<{ exito: boolean; error: string | null }> {
    if (this.esSesionDemoLocal()) {
      return { exito: false, error: 'El cambio de contraseña requiere una cuenta autenticada en Supabase.' };
    }

    const { error } = await this.supabaseServicio.cliente.auth.updateUser({
      password: nuevaContrasena
    });

    if (error) {
      return {
        exito: false,
        error: formatearErrorAmigable(error, 'No pudimos actualizar tu contraseña.')
      };
    }
    return { exito: true, error: null };
  }
}
