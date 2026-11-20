import { Injectable, inject, signal, computed, effect, WritableSignal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { MetadataNotificacion, NotificacionUsuario, TipoNotificacion } from '../models/funcion.model';

const NOTIF_LOCAL_KEY = 'indiego_notificaciones_local';

@Injectable({
  providedIn: 'root'
})
export class NotificacionesService {
  private readonly supabaseServicio = inject(SupabaseService);
  private readonly authServicio = inject(AuthService);
  private readonly toastServicio = inject(ToastService);

  private canalRealtime: RealtimeChannel | null = null;
  private usuarioSuscriptoId: string | null = null;

  readonly notificaciones: WritableSignal<NotificacionUsuario[]> = signal<NotificacionUsuario[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);
  readonly permisoPush = signal<NotificationPermission | 'unsupported'>(this.obtenerPermisoInicial());

  readonly noLeidasCount = computed<number>(
    () => this.notificaciones().filter((n) => !n.leida).length
  );

  readonly notificacionesCancelacion = computed<NotificacionUsuario[]>(() =>
    this.notificaciones().filter((n) => n.tipo === 'funcion_cancelada')
  );

  constructor() {
    effect(() => {
      const usuario = this.authServicio.usuario();
      if (usuario && usuario.id !== this.usuarioSuscriptoId) {
        this.usuarioSuscriptoId = usuario.id;
        void this.cargarNotificaciones(usuario.id);
        this.suscribirRealtime(usuario.id);
      } else if (!usuario && this.usuarioSuscriptoId) {
        this.usuarioSuscriptoId = null;
        this.desuscribirRealtime();
        this.notificaciones.set([]);
      }
    });
  }

  private obtenerPermisoInicial(): NotificationPermission | 'unsupported' {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }

  async solicitarPermisoPush(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      this.permisoPush.set('unsupported');
      return 'unsupported';
    }

    if (Notification.permission === 'granted') {
      this.permisoPush.set('granted');
      return 'granted';
    }

    try {
      const resultado = await Notification.requestPermission();
      this.permisoPush.set(resultado);
      return resultado;
    } catch {
      return Notification.permission;
    }
  }

  async dispararNotificacionNavegador(notif: NotificacionUsuario): Promise<void> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    if (Notification.permission !== 'granted') {
      return;
    }

    const opciones: NotificationOptions = {
      body: notif.mensaje,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: `indiego-${notif.id}`
    };

    try {
      if ('serviceWorker' in navigator) {
        const registro = await navigator.serviceWorker.getRegistration();
        if (registro && 'showNotification' in registro) {
          await registro.showNotification(notif.titulo, opciones);
          return;
        }
      }
    } catch {
    }

    try {
      new Notification(notif.titulo, opciones);
    } catch {
    }
  }

  private leerCacheLocal(userId: string): NotificacionUsuario[] {
    try {
      const raw = localStorage.getItem(`${NOTIF_LOCAL_KEY}_${userId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as NotificacionUsuario[]) : [];
    } catch {
      return [];
    }
  }

  private guardarCacheLocal(userId: string, lista: NotificacionUsuario[]): void {
    try {
      localStorage.setItem(`${NOTIF_LOCAL_KEY}_${userId}`, JSON.stringify(lista));
    } catch {
    }
  }

  private mapearNotificacion(raw: Record<string, unknown>): NotificacionUsuario {
    return {
      id: String(raw['id']),
      user_id: String(raw['user_id']),
      tipo: (raw['tipo'] as TipoNotificacion) || 'general',
      titulo: String(raw['titulo'] || 'Notificación'),
      mensaje: String(raw['mensaje'] || ''),
      leida: Boolean(raw['leida']),
      metadata: (raw['metadata'] as MetadataNotificacion) || {},
      created_at: String(raw['created_at'] || new Date().toISOString())
    };
  }

  async cargarNotificaciones(userId: string): Promise<NotificacionUsuario[]> {
    this.cargando.set(true);
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('notificaciones_usuario')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (!error && data) {
        const lista = data.map((row) => this.mapearNotificacion(row as Record<string, unknown>));
        this.notificaciones.set(lista);
        this.cargando.set(false);
        return lista;
      }
    } catch {
    }

    const locales = this.leerCacheLocal(userId);
    this.notificaciones.set(locales);
    this.cargando.set(false);
    return locales;
  }

  private suscribirRealtime(userId: string): void {
    this.desuscribirRealtime();

    this.canalRealtime = this.supabaseServicio.cliente
      .channel(`notificaciones-usuario-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notificaciones_usuario',
          filter: `user_id=eq.${userId}`
        },
        (payload) => {
          const nueva = this.mapearNotificacion(payload.new as Record<string, unknown>);
          this.notificaciones.update((prev) => [nueva, ...prev.filter((n) => n.id !== nueva.id)]);

          if (nueva.tipo === 'funcion_cancelada') {
            this.toastServicio.retro(`${nueva.titulo}: ${nueva.mensaje}`);
            void this.authServicio.cargarPerfil(userId);
          } else if (nueva.tipo === 'lista_espera') {
            this.toastServicio.exito(`${nueva.titulo}: ${nueva.mensaje}`);
          } else {
            this.toastServicio.info(`${nueva.titulo}: ${nueva.mensaje}`);
          }

          void this.dispararNotificacionNavegador(nueva);
        }
      )
      .subscribe();
  }

  desuscribirRealtime(): void {
    if (this.canalRealtime) {
      void this.supabaseServicio.cliente.removeChannel(this.canalRealtime);
      this.canalRealtime = null;
    }
  }

  async marcarComoLeida(id: string): Promise<void> {
    const userId = this.authServicio.usuario()?.id;
    this.notificaciones.update((lista) =>
      lista.map((n) => (n.id === id ? { ...n, leida: true } : n))
    );

    if (userId) {
      this.guardarCacheLocal(userId, this.notificaciones());
    }

    try {
      await this.supabaseServicio.cliente
        .from('notificaciones_usuario')
        .update({ leida: true })
        .eq('id', id);
    } catch {
    }
  }

  async marcarTodasComoLeidas(): Promise<void> {
    const userId = this.authServicio.usuario()?.id;
    if (!userId) return;

    this.notificaciones.update((lista) => lista.map((n) => ({ ...n, leida: true })));
    this.guardarCacheLocal(userId, this.notificaciones());

    try {
      await this.supabaseServicio.cliente
        .from('notificaciones_usuario')
        .update({ leida: true })
        .eq('user_id', userId)
        .eq('leida', false);
    } catch {
    }
  }

  registrarNotificacionLocal(
    userId: string,
    tipo: TipoNotificacion,
    titulo: string,
    mensaje: string,
    metadata: MetadataNotificacion = {}
  ): void {
    const nueva: NotificacionUsuario = {
      id: `notif-${Date.now()}`,
      user_id: userId,
      tipo,
      titulo,
      mensaje,
      leida: false,
      metadata,
      created_at: new Date().toISOString()
    };
    const actualizadas = [nueva, ...this.leerCacheLocal(userId)];
    this.guardarCacheLocal(userId, actualizadas);
    if (this.authServicio.usuario()?.id === userId) {
      this.notificaciones.update((prev) => [nueva, ...prev]);
      void this.dispararNotificacionNavegador(nueva);
    }
  }
}
