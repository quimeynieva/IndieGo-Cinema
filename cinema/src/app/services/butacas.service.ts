import { Injectable, inject, signal, computed, WritableSignal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { Butaca, TicketCine, ButacaConEstado, FilaMatriz, TipoButaca } from '../models/butaca.model';

@Injectable({
  providedIn: 'root'
})
export class ButacasService {
  private readonly supabaseServicio = inject(SupabaseService);

  private canalRealtime: RealtimeChannel | null = null;

  readonly butacas: WritableSignal<Butaca[]> = signal<Butaca[]>([]);
  readonly ticketsOcupados: WritableSignal<TicketCine[]> = signal<TicketCine[]>([]);
  readonly butacasSeleccionadas: WritableSignal<ButacaConEstado[]> = signal<ButacaConEstado[]>([]);
  readonly cargando: WritableSignal<boolean> = signal<boolean>(false);

  readonly idsOcupadosOBloqueados = computed<Set<string>>(() => {
    const set = new Set<string>();
    for (const ticket of this.ticketsOcupados()) {
      if (ticket.status === 'bloqueada' || ticket.status === 'activa' || ticket.status === 'validada') {
        set.add(ticket.seat_id);
      }
    }
    return set;
  });

  readonly idsSeleccionadosLocal = computed<Set<string>>(() => {
    return new Set(this.butacasSeleccionadas().map((b) => b.id));
  });

  readonly subtotalSeleccion = computed<number>(() => {
    return this.butacasSeleccionadas().reduce((acc, b) => acc + b.precio, 0);
  });

  async cargarLayoutSala(salaId: string): Promise<void> {
    this.cargando.set(true);
    const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(salaId);

    try {
      let { data, error } = await this.supabaseServicio.cliente
        .from('seats')
        .select('*')
        .eq('sala_id', salaId)
        .order('fila', { ascending: true })
        .order('columna', { ascending: true });

      if (!error && (!data || data.length === 0) && esUuid) {
        await this.supabaseServicio.cliente.rpc('generar_matriz_butacas', { p_sala_id: salaId });
        const reintento = await this.supabaseServicio.cliente
          .from('seats')
          .select('*')
          .eq('sala_id', salaId)
          .order('fila', { ascending: true })
          .order('columna', { ascending: true });
        data = reintento.data;
        error = reintento.error;
      }

      if (!error && data && data.length > 0) {
        this.butacas.set(data as Butaca[]);
      } else {
        this.butacas.set(this.generarButacasMemoria(salaId));
      }
    } catch {
      this.butacas.set(this.generarButacasMemoria(salaId));
    } finally {
      this.cargando.set(false);
    }
  }

  async cargarTicketsFuncion(functionId: string): Promise<void> {
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('tickets')
        .select('*')
        .eq('function_id', functionId)
        .in('status', ['bloqueada', 'activa', 'validada']);

      if (!error && data) {
        this.ticketsOcupados.set(data as TicketCine[]);
      } else {
        this.ticketsOcupados.set([]);
      }
    } catch {
      this.ticketsOcupados.set([]);
    }
  }

  suscribirRealtimeTickets(functionId: string): void {

    this.desuscribirRealtime();

    this.canalRealtime = this.supabaseServicio.cliente
      .channel(`tickets-realtime-${functionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tickets',
          filter: `function_id=eq.${functionId}`
        },
        (payload) => {
          this.procesarEventoRealtime(payload);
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

  private procesarEventoRealtime(payload: {
    eventType: string;
    new: Record<string, unknown>;
    old: Record<string, unknown>;
  }): void {
    const { eventType } = payload;
    const nuevo = payload.new as unknown as TicketCine;
    const anterior = payload.old as unknown as TicketCine;

    this.ticketsOcupados.update((tickets) => {
      if (eventType === 'INSERT') {
        if (nuevo.status === 'cancelada') return tickets;
        return [...tickets.filter((t) => t.id !== nuevo.id), nuevo];
      }

      if (eventType === 'UPDATE') {
        if (nuevo.status === 'cancelada') {
          return tickets.filter((t) => t.id !== nuevo.id);
        }
        return tickets.map((t) => (t.id === nuevo.id ? nuevo : t));
      }

      if (eventType === 'DELETE') {
        return tickets.filter((t) => t.id !== anterior.id);
      }

      return tickets;
    });
  }

  toggleSeleccion(butaca: ButacaConEstado): void {
    if (butaca.estado === 'ocupada' || butaca.estado === 'bloqueada') {
      return;
    }

    this.butacasSeleccionadas.update((seleccionadas) => {
      const existe = seleccionadas.some((b) => b.id === butaca.id);
      if (existe) {
        return seleccionadas.filter((b) => b.id !== butaca.id);
      }
      return [...seleccionadas, { ...butaca, estado: 'seleccionada' }];
    });
  }

  limpiarSeleccion(): void {
    this.butacasSeleccionadas.set([]);
  }

  construirMatriz(precioBase: number, precioVip?: number): FilaMatriz[] {
    const lista = this.butacas();
    const ocupadosSet = this.idsOcupadosOBloqueados();
    const seleccionadosSet = this.idsSeleccionadosLocal();

    const ordenFilas = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'DISC', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];

    return ordenFilas
      .map((filaKey) => {
        const butacasDeFila = lista.filter((b) => b.fila === filaKey);
        if (butacasDeFila.length === 0) return null;

        const esVip = filaKey === 'R' || filaKey === 'S' || filaKey === 'T';
        const esDiscapacidad = filaKey === 'DISC';

        const precioButaca = esVip ? (precioVip && precioVip > 0 ? precioVip : Math.round(precioBase * 1.25)) : precioBase;

        const mapearEstado = (b: Butaca): ButacaConEstado => {
          let estado: 'libre' | 'bloqueada' | 'ocupada' | 'seleccionada' = 'libre';
          if (ocupadosSet.has(b.id)) {
            estado = 'ocupada';
          } else if (seleccionadosSet.has(b.id)) {
            estado = 'seleccionada';
          }
          return {
            ...b,
            estado,
            precio: precioButaca
          };
        };

        const bloque1 = butacasDeFila.filter((b) => b.bloque === 1).map(mapearEstado);
        const bloque2 = butacasDeFila.filter((b) => b.bloque === 2).map(mapearEstado);
        const bloque3 = butacasDeFila.filter((b) => b.bloque === 3).map(mapearEstado);

        return {
          fila: filaKey,
          etiqueta: esDiscapacidad ? 'DISCAPACIDAD' : `FILA ${filaKey}${esVip ? ' (VIP)' : ''}`,
          esVip,
          esDiscapacidad,
          bloque1,
          bloque2,
          bloque3
        };
      })
      .filter((fila): fila is FilaMatriz => fila !== null);
  }

  private generarButacasMemoria(salaId: string): Butaca[] {
    const butacas: Butaca[] = [];
    const filasEstandar = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'L', 'M', 'N', 'O', 'P', 'Q'];
    const filasVip = ['R', 'S', 'T'];

    for (const fila of filasEstandar) {
      for (let col = 1; col <= 4; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 1, 'Estandar'));
      }
      for (let col = 5; col <= 24; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 2, 'Estandar'));
      }
      for (let col = 25; col <= 28; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 3, 'Estandar'));
      }
    }

    for (let col = 1; col <= 2; col++) {
      butacas.push(this.crearButaca(salaId, 'DISC', col, 1, 'Discapacidad'));
    }
    for (let col = 3; col <= 12; col++) {
      butacas.push(this.crearButaca(salaId, 'DISC', col, 2, 'Discapacidad'));
    }
    for (let col = 13; col <= 14; col++) {
      butacas.push(this.crearButaca(salaId, 'DISC', col, 3, 'Discapacidad'));
    }

    for (const fila of filasVip) {
      for (let col = 1; col <= 4; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 1, 'VIP'));
      }
      for (let col = 5; col <= 24; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 2, 'VIP'));
      }
      for (let col = 25; col <= 28; col++) {
        butacas.push(this.crearButaca(salaId, fila, col, 3, 'VIP'));
      }
    }

    return butacas;
  }

  private crearButaca(
    salaId: string,
    fila: string,
    columna: number,
    bloque: number,
    tipo: TipoButaca
  ): Butaca {
    return {
      id: `seat-${salaId}-${fila}-${columna}`,
      sala_id: salaId,
      fila,
      columna,
      bloque,
      tipo
    };
  }
}
