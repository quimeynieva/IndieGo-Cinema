import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BrowserQRCodeSvgWriter } from '@zxing/browser';
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { ToastService } from '../../services/toast.service';
import { ListaEsperaService } from '../../services/lista-espera.service';
import { NotificacionesService } from '../../services/notificaciones.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { formatearErrorAmigable } from '../../utils/errores';
import { generarTicketEntradaPdf } from '../../utils/pdf-generator';

export interface ButacaEntrada {
  fila: string;
  columna: number;
  tipo: string;
}

export interface CandyItemResumen {
  nombre: string;
  cantidad: number;
}

export interface EntradaUsuario {
  qr_token: string;
  function_id?: string | null;
  movie_id?: string | null;
  pelicula_titulo: string;
  poster_url?: string | null;
  sala_nombre: string;
  fecha_hora: string;
  formato: string;
  idioma: string;
  status: 'activa' | 'validada' | 'cancelada' | 'bloqueada';
  total_pagado: number;
  butacas: ButacaEntrada[];
  candy_items: CandyItemResumen[];
  created_at: string;
  esFutura: boolean;
}

type FiltroEntradas = 'todas' | 'futuras' | 'pasadas';

const TOLERANCIA_LLEGADA_TARDE_MS = 45 * 60 * 1000;

@Component({
  selector: 'app-mis-entradas',
  imports: [RouterLink, CurrencyPipe, DatePipe, NavbarComponent],
  templateUrl: './mis-entradas.component.html'
})
export class MisEntradasComponent implements OnInit, OnDestroy {
  readonly authServicio = inject(AuthService);
  readonly supabaseServicio = inject(SupabaseService);
  readonly carritoServicio = inject(CandyCarritoService);
  readonly toastServicio = inject(ToastService);
  readonly listaEsperaServicio = inject(ListaEsperaService);
  readonly notificacionesServicio = inject(NotificacionesService);
  private readonly sanitizer = inject(DomSanitizer);

  private canalTickets: RealtimeChannel | null = null;

  readonly qrModalSvg = computed<SafeHtml>(() => {
    const entrada = this.modalQrEntrada();
    if (!entrada?.qr_token || entrada.status !== 'activa') return '';
    try {
      const writer = new BrowserQRCodeSvgWriter();
      const svg = writer.write(entrada.qr_token, 180, 180);
      svg.setAttribute('class', 'w-36 h-36 mx-auto');
      return this.sanitizer.bypassSecurityTrustHtml(svg.outerHTML);
    } catch {
      return '';
    }
  });

  readonly entradas = signal<EntradaUsuario[]>([]);
  readonly cargando = signal<boolean>(true);
  readonly filtroActual = signal<FiltroEntradas>('futuras');
  readonly modalQrEntrada = signal<EntradaUsuario | null>(null);
  readonly modalCancelarEntrada = signal<EntradaUsuario | null>(null);
  readonly procesandoCancelacion = signal<boolean>(false);

  readonly entradasFiltradas = computed<EntradaUsuario[]>(() => {
    const filtro = this.filtroActual();
    const lista = this.entradas();

    if (filtro === 'futuras') {
      return lista.filter((e) => e.esFutura && e.status === 'activa');
    }
    if (filtro === 'pasadas') {
      return lista.filter((e) => !e.esFutura || e.status === 'validada' || e.status === 'cancelada');
    }
    return lista;
  });

  async ngOnInit(): Promise<void> {
    await this.cargarEntradas();
  }

  ngOnDestroy(): void {
    this.desuscribirRealtimeTickets();
  }

  private desuscribirRealtimeTickets(): void {
    if (this.canalTickets) {
      void this.supabaseServicio.cliente.removeChannel(this.canalTickets);
      this.canalTickets = null;
    }
  }

  private suscribirRealtimeTickets(userId: string): void {
    this.desuscribirRealtimeTickets();
    this.canalTickets = this.supabaseServicio.cliente
      .channel(`mis-entradas-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tickets',
          filter: `user_profile_id=eq.${userId}`
        },
        (payload) => {
          const nuevo = payload.new as Record<string, unknown>;
          const token = nuevo['qr_token'] ? String(nuevo['qr_token']) : '';
          const nuevoStatus = nuevo['status'] as EntradaUsuario['status'] | undefined;
          if (!token || !nuevoStatus) return;

          this.entradas.update((lista) =>
            lista.map((e) => (e.qr_token === token ? { ...e, status: nuevoStatus } : e))
          );

          const modalActual = this.modalQrEntrada();
          if (modalActual && modalActual.qr_token === token && nuevoStatus !== 'activa') {
            this.modalQrEntrada.set(null);
            if (nuevoStatus === 'validada') {
              this.toastServicio.exito('Tu entrada fue validada en portería.');
            }
          }
        }
      )
      .subscribe();
  }

  async cargarEntradas(): Promise<void> {
    this.cargando.set(true);

    const { data: userData } = await this.supabaseServicio.cliente.auth.getUser();
    const userId = userData?.user?.id || this.authServicio.usuario()?.id || null;

    if (!userId) {
      this.entradas.set([]);
      this.cargando.set(false);
      return;
    }

    this.suscribirRealtimeTickets(userId);

    try {
      let filas: Array<Record<string, unknown>> = [];

      const { data, error } = await this.supabaseServicio.cliente
        .from('tickets')
        .select(`
          id,
          function_id,
          seat_id,
          qr_token,
          status,
          precio_pagado,
          candy_items,
          created_at,
          function:functions (
            id,
            fecha_hora_inicio,
            formato,
            idioma,
            movie:movies (
              id,
              titulo,
              poster_url
            ),
            sala:salas (
              id,
              nombre
            )
          ),
          seat:seats (
            id,
            fila,
            columna,
            tipo
          )
        `)
        .eq('user_profile_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        filas = data as Array<Record<string, unknown>>;
      } else {
        if (error) {
          console.error('[MisEntradas]', error);
        }
        const resPlanos = await this.supabaseServicio.cliente
          .from('tickets')
          .select('id, function_id, seat_id, qr_token, status, precio_pagado, candy_items, created_at')
          .eq('user_profile_id', userId)
          .order('created_at', { ascending: false });

        if (!resPlanos.error && resPlanos.data && resPlanos.data.length > 0) {
          const rawTickets = resPlanos.data as Array<Record<string, unknown>>;
          const fnIds = Array.from(new Set(rawTickets.map((t) => String(t['function_id'] || '')).filter(Boolean)));
          const seatIds = Array.from(new Set(rawTickets.map((t) => String(t['seat_id'] || '')).filter(Boolean)));

          const [resFns, resSeats, resMovies, resSalas] = await Promise.all([
            fnIds.length > 0
              ? this.supabaseServicio.cliente.from('functions').select('id, movie_id, sala_id, fecha_hora_inicio, formato, idioma').in('id', fnIds)
              : Promise.resolve({ data: [] }),
            seatIds.length > 0
              ? this.supabaseServicio.cliente.from('seats').select('id, fila, columna, tipo').in('id', seatIds)
              : Promise.resolve({ data: [] }),
            this.supabaseServicio.cliente.from('movies').select('id, titulo, poster_url'),
            this.supabaseServicio.cliente.from('salas').select('id, nombre')
          ]);

          const moviesMap = new Map<string, Record<string, unknown>>();
          for (const m of (resMovies.data || []) as Array<Record<string, unknown>>) {
            moviesMap.set(String(m['id']), m);
          }
          const salasMap = new Map<string, Record<string, unknown>>();
          for (const s of (resSalas.data || []) as Array<Record<string, unknown>>) {
            salasMap.set(String(s['id']), s);
          }
          const fnsMap = new Map<string, Record<string, unknown>>();
          for (const f of (resFns.data || []) as Array<Record<string, unknown>>) {
            fnsMap.set(String(f['id']), {
              ...f,
              movie: moviesMap.get(String(f['movie_id'])) || null,
              sala: salasMap.get(String(f['sala_id'])) || null
            });
          }
          const seatsMap = new Map<string, Record<string, unknown>>();
          for (const st of (resSeats.data || []) as Array<Record<string, unknown>>) {
            seatsMap.set(String(st['id']), st);
          }

          filas = rawTickets.map((t) => ({
            ...t,
            function: fnsMap.get(String(t['function_id'])) || null,
            seat: seatsMap.get(String(t['seat_id'])) || null
          }));
        }
      }

      if (filas.length === 0) {
        this.entradas.set([]);
        this.cargando.set(false);
        return;
      }

      const agrupadasMap = new Map<string, EntradaUsuario>();

      for (const fila of filas) {
        const qrToken = String(fila['qr_token'] || 'INDIEGO-TOKEN');
        const fn = fila['function'] as Record<string, unknown> | null;
        const movie = fn?.['movie'] as Record<string, unknown> | null;
        const sala = fn?.['sala'] as Record<string, unknown> | null;
        const seat = fila['seat'] as Record<string, unknown> | null;

        const fechaHora = fn?.['fecha_hora_inicio'] ? String(fn['fecha_hora_inicio']) : new Date().toISOString();
        const esFutura = new Date(fechaHora).getTime() + TOLERANCIA_LLEGADA_TARDE_MS >= Date.now();
        const status = (fila['status'] as EntradaUsuario['status']) || 'activa';
        const precio = Number(fila['precio_pagado']) || 0;

        const butaca: ButacaEntrada = {
          fila: String(seat?.['fila'] || '-'),
          columna: Number(seat?.['columna']) || 0,
          tipo: String(seat?.['tipo'] || 'Estandar')
        };

        const rawCandy = (fila['candy_items'] as CandyItemResumen[]) || [];

        if (!agrupadasMap.has(qrToken)) {
          agrupadasMap.set(qrToken, {
            qr_token: qrToken,
            function_id: fn?.['id'] ? String(fn['id']) : (fila['function_id'] ? String(fila['function_id']) : null),
            movie_id: movie?.['id'] ? String(movie['id']) : null,
            pelicula_titulo: String(movie?.['titulo'] || 'Película Clásica'),
            poster_url: movie?.['poster_url'] ? String(movie['poster_url']) : null,
            sala_nombre: String(sala?.['nombre'] || 'Sala 1 - Principal'),
            fecha_hora: fechaHora,
            formato: String(fn?.['formato'] || '2D'),
            idioma: String(fn?.['idioma'] || 'Subtitulada'),
            status,
            total_pagado: precio,
            butacas: [butaca],
            candy_items: rawCandy,
            created_at: String(fila['created_at'] || new Date().toISOString()),
            esFutura
          });
        } else {
          const existente = agrupadasMap.get(qrToken)!;
          existente.butacas.push(butaca);
          existente.total_pagado += precio;
          if (status === 'validada') {
            existente.status = 'validada';
          } else if (status === 'cancelada' && existente.status !== 'validada') {
            existente.status = 'cancelada';
          }
        }
      }

      const listaAgrupada = Array.from(agrupadasMap.values()).sort(
        (a, b) => new Date(b.fecha_hora).getTime() - new Date(a.fecha_hora).getTime()
      );
      this.entradas.set(listaAgrupada);
      this.cargando.set(false);
      return;
    } catch (err) {
      console.error('[MisEntradas]', err);
    }

    this.entradas.set([]);
    this.cargando.set(false);
  }

  cambiarFiltro(filtro: FiltroEntradas): void {
    this.filtroActual.set(filtro);
  }

  esSoloCandy(entrada: EntradaUsuario): boolean {
    return !entrada.butacas || entrada.butacas.length === 0;
  }

  esFuncionVencida(entrada: EntradaUsuario): boolean {
    if (this.esSoloCandy(entrada)) return false;
    return Date.now() > new Date(entrada.fecha_hora).getTime() + TOLERANCIA_LLEGADA_TARDE_MS;
  }

  puedeVerQr(entrada: EntradaUsuario): boolean {
    if (entrada.status !== 'activa') return false;
    if (this.esSoloCandy(entrada)) return true;
    if (this.esFuncionVencida(entrada)) return false;
    return true;
  }

  abrirModalQr(entrada: EntradaUsuario): void {
    if (entrada.status === 'validada') {
      this.toastServicio.info('Esta entrada ya fue utilizada.');
      return;
    }
    if (!this.puedeVerQr(entrada)) {
      if (this.esFuncionVencida(entrada) && entrada.status === 'activa') {
        this.toastServicio.error('Función finalizada — No asististe. El código QR ya no está disponible.');
      }
      return;
    }
    this.modalQrEntrada.set(entrada);
  }

  cerrarModalQr(): void {
    this.modalQrEntrada.set(null);
  }

  haComenzado(entrada: EntradaUsuario): boolean {
    if (this.esSoloCandy(entrada)) return false;
    return Date.now() >= new Date(entrada.fecha_hora).getTime();
  }

  puedeCancelar(entrada: EntradaUsuario): boolean {
    if (entrada.status !== 'activa') return false;
    const tiempoFuncion = new Date(entrada.fecha_hora).getTime();
    if (tiempoFuncion <= Date.now()) return false;
    const limiteDosHoras = tiempoFuncion - 2 * 60 * 60 * 1000;
    return Date.now() < limiteDosHoras;
  }

  tiempoRestanteCancelacion(entrada: EntradaUsuario): string {
    const tiempoFuncion = new Date(entrada.fecha_hora).getTime();
    if (tiempoFuncion <= Date.now()) return 'Función ya iniciada';
    const limite = tiempoFuncion - 2 * 60 * 60 * 1000;
    const ms = limite - Date.now();
    if (ms <= 0) return 'Plazo expirado (menos de 2 hs para la función)';
    const horas = Math.floor(ms / (1000 * 60 * 60));
    const minutos = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
    return `Cancelación disponible por ${horas}h ${minutos}m más`;
  }

  abrirModalCancelacion(entrada: EntradaUsuario): void {
    if (this.haComenzado(entrada)) {
      this.toastServicio.error('No es posible cancelar ni solicitar reembolso: la función ya ha comenzado.');
      return;
    }
    if (!this.puedeCancelar(entrada)) {
      this.toastServicio.error('No es posible cancelar la entrada. El plazo límite es hasta 2 horas antes de la función.');
      return;
    }
    this.modalCancelarEntrada.set(entrada);
  }

  cerrarModalCancelacion(): void {
    this.modalCancelarEntrada.set(null);
  }

  async confirmarCancelacion(): Promise<void> {
    const entrada = this.modalCancelarEntrada();
    if (!entrada) return;

    const tiempoFuncion = new Date(entrada.fecha_hora).getTime();
    if (tiempoFuncion <= Date.now()) {
      this.toastServicio.error('No es posible cancelar ni solicitar reembolso: la función ya ha comenzado.');
      this.modalCancelarEntrada.set(null);
      return;
    }

    if (!this.puedeCancelar(entrada)) {
      this.toastServicio.error('No es posible cancelar la entrada. El plazo límite es hasta 2 horas antes de la función.');
      this.modalCancelarEntrada.set(null);
      return;
    }

    const usuario = this.authServicio.usuario();
    if (!usuario) {
      this.toastServicio.error('Debes iniciar sesión para cancelar esta entrada.');
      this.modalCancelarEntrada.set(null);
      return;
    }

    this.procesandoCancelacion.set(true);
    const saldoReintegrado = Number(entrada.total_pagado);

    try {
      const { data: actualizados, error: errTickets } = await this.supabaseServicio.cliente
        .from('tickets')
        .update({ status: 'cancelada' })
        .eq('qr_token', entrada.qr_token)
        .eq('status', 'activa')
        .select('id');

      if (errTickets || !actualizados || actualizados.length === 0) {
        this.toastServicio.error(
          formatearErrorAmigable(errTickets, 'No se pudo cancelar la entrada en la base de datos.')
        );
        this.procesandoCancelacion.set(false);
        this.modalCancelarEntrada.set(null);
        return;
      }

      const perfilActual = this.authServicio.perfil();
      const saldoNuevo = (perfilActual?.saldo_credito ?? 0) + saldoReintegrado;

      const { error: errSaldo } = await this.supabaseServicio.cliente
        .from('users_profiles')
        .update({ saldo_credito: saldoNuevo })
        .eq('id', usuario.id);

      if (!errSaldo) {
        this.authServicio.perfil.update((p) =>
          p ? { ...p, saldo_credito: saldoNuevo } : null
        );
      }

      if (entrada.function_id) {
        await this.listaEsperaServicio.procesarListaEspera(entrada.function_id);
      }

      this.entradas.update((lista) =>
        lista.map((e) =>
          e.qr_token === entrada.qr_token ? { ...e, status: 'cancelada' } : e
        )
      );

      this.toastServicio.exito(`Entrada cancelada. Se han reintegrado $${saldoReintegrado} en tu Saldo de Crédito.`);
    } catch (err) {
      this.toastServicio.error(formatearErrorAmigable(err, 'No se pudo completar la cancelación de la entrada.'));
    } finally {
      this.procesandoCancelacion.set(false);
      this.modalCancelarEntrada.set(null);
    }
  }

  descargarPdf(entrada: EntradaUsuario): void {
    const perfil = this.authServicio.perfil();
    const titular = perfil ? `${perfil.nombre || ''} ${perfil.apellido || ''}`.trim() : undefined;

    generarTicketEntradaPdf({
      qr_token: entrada.qr_token,
      pelicula_titulo: entrada.pelicula_titulo,
      sala_nombre: entrada.sala_nombre,
      fecha_hora: entrada.fecha_hora,
      formato: entrada.formato,
      idioma: entrada.idioma,
      cliente_nombre: titular || this.authServicio.usuario()?.email || undefined,
      status: entrada.status,
      butacas: entrada.butacas,
      candy_items: entrada.candy_items,
      total_pagado: entrada.total_pagado
    });
    this.toastServicio.exito('Entrada descargada en formato PDF.');
  }

  imprimir(): void {
    window.print();
  }
}
