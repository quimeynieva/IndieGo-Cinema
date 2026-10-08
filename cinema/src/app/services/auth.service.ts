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

  readonly historialCanjes: WritableSignal<CanjePremio[]> = signal<CanjePremio[]>([]);

  async cargarPerfil(usuarioId: string): Promise<PerfilUsuario | null> {
    this.cargarHistorialCanjes(usuarioId);
    const { data, error } = await this.supabaseServicio.cliente
      .from('users_profiles')
      .select('*')
      .eq('id', usuarioId)
      .maybeSingle();

    if (error) {
      console.error('Error al cargar perfil:', error.message);
      return null;
    }

    if (data) {
      const perfilCargado: PerfilUsuario = data as PerfilUsuario;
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
    const { data, error } = await this.supabaseServicio.cliente.auth.signUp({
      email: datos.email,
      password: datos.contrasena,
      options: {
        data: {
          nombre: datos.nombre,
          apellido: datos.apellido,
          fecha_nacimiento: datos.fecha_nacimiento,
          sangre: datos.sangre,
          ojos: datos.ojos,
          vacaciones_dias: Number(datos.vacaciones_dias),
          rol: 'cliente'
        }
      }
    });

    if (error) {
      return { usuario: null, error: error.message };
    }

    const nuevoUsuario = data.user;
    if (nuevoUsuario) {

      const { error: errorPerfil } = await this.supabaseServicio.cliente
        .from('users_profiles')
        .upsert({
          id: nuevoUsuario.id,
          rol: 'cliente',
          nombre: datos.nombre,
          apellido: datos.apellido,
          fecha_nacimiento: datos.fecha_nacimiento,
          sangre: datos.sangre,
          ojos: datos.ojos,
          vacaciones_dias: Number(datos.vacaciones_dias),
          puntos_fidelidad: 0,
          saldo_credito: 0
        });

      if (errorPerfil) {
        console.warn('Aviso: Perfil asegurado parcialmente:', errorPerfil.message);
      }

      this.usuario.set(nuevoUsuario);
      await this.cargarPerfil(nuevoUsuario.id);
    }

    return { usuario: nuevoUsuario, error: null };
  }

  async iniciarSesion(credenciales: CredencialesLogin): Promise<{ usuario: User | null; error: string | null }> {
    const { data, error } = await this.supabaseServicio.cliente.auth.signInWithPassword({
      email: credenciales.email,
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
}
