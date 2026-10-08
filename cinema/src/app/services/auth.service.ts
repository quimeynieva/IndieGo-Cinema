import { Injectable, inject, signal, computed, WritableSignal } from '@angular/core';
import { User, AuthChangeEvent, Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { PerfilUsuario, DatosRegistro, CredencialesLogin, CanjePremio } from '../models/usuario.model';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly supabaseServicio = inject(SupabaseService);

  readonly usuario: WritableSignal<User | null> = signal<User | null>(null);
  readonly perfil: WritableSignal<PerfilUsuario | null> = signal<PerfilUsuario | null>(null);
  readonly estaAutenticado = computed(() => this.usuario() !== null);
  readonly rolActual = computed(() => this.perfil()?.rol ?? 'cliente');
  readonly historialCanjes: WritableSignal<CanjePremio[]> = signal<CanjePremio[]>([]);

  constructor() {
    this.inicializarSesion();
  }

  private async inicializarSesion(): Promise<void> {
    const { data: { session } } = await this.supabaseServicio.cliente.auth.getSession();
    if (session?.user) {
      this.usuario.set(session.user);
      await this.cargarPerfil(session.user.id);
    }

    this.supabaseServicio.cliente.auth.onAuthStateChange(
      async (evento: AuthChangeEvent, sesionActual: Session | null) => {
        if (sesionActual?.user) {
          this.usuario.set(sesionActual.user);
          await this.cargarPerfil(sesionActual.user.id);
        } else {
          this.usuario.set(null);
          this.perfil.set(null);
        }
      }
    );
  }

  async cargarPerfil(usuarioId: string): Promise<PerfilUsuario | null> {
    this.cargarHistorialCanjes(usuarioId);
    const { data, error } = await this.supabaseServicio.cliente
      .from('users_profiles')
      .select('*')
      .eq('id', usuarioId)
      .maybeSingle();

    if (error) {
      return null;
    }

    if (data) {
      const perfilCargado: PerfilUsuario = data as PerfilUsuario;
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
      const msg = error.message.toLowerCase();
      if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
        return { usuario: null, error: 'El correo electrónico ya se encuentra registrado en el sistema. Por favor, inicia sesión.' };
      }
      return { usuario: null, error: error.message };
    }

    if (data?.user && (!data.user.identities || data.user.identities.length === 0)) {
      return { usuario: null, error: 'El correo electrónico ya se encuentra registrado en el sistema. Por favor, inicia sesión.' };
    }

    const nuevoUsuario = data?.user ?? null;
    if (nuevoUsuario) {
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
      return { usuario: null, error: error.message };
    }

    if (data.user) {
      this.usuario.set(data.user);
      await this.cargarPerfil(data.user.id);
    }

    return { usuario: data.user, error: null };
  }

  async cerrarSesion(): Promise<{ error: string | null }> {
    const { error } = await this.supabaseServicio.cliente.auth.signOut();
    if (error) {
      return { error: error.message };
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
      return { exito: false, error: error.message };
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

    const { error } = await this.supabaseServicio.cliente
      .from('users_profiles')
      .update(payload)
      .eq('id', usuarioActual.id);

    if (error) {
      return { exito: false, error: error.message };
    }

    await this.supabaseServicio.cliente.auth.updateUser({
      data: payload
    });

    await this.cargarPerfil(usuarioActual.id);
    return { exito: true, error: null };
  }

  async cambiarContrasena(nuevaContrasena: string): Promise<{ exito: boolean; error: string | null }> {
    const { error } = await this.supabaseServicio.cliente.auth.updateUser({
      password: nuevaContrasena
    });

    if (error) {
      return { exito: false, error: error.message };
    }
    return { exito: true, error: null };
  }
}
