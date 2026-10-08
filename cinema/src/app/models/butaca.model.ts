export type TipoButaca = 'Estandar' | 'Discapacidad' | 'VIP';
export type EstadoButaca = 'libre' | 'bloqueada' | 'ocupada' | 'seleccionada';

export interface Butaca {
  id: string;
  sala_id: string;
  fila: string;
  columna: number;
  bloque: number;
  tipo: TipoButaca;
  created_at?: string;
}

export interface TicketCine {
  id: string;
  function_id: string;
  seat_id: string;
  user_profile_id?: string | null;
  status: 'bloqueada' | 'activa' | 'cancelada' | 'validada';
  precio_pagado: number;
  qr_token: string;
  candy_items?: unknown[];
  bloqueado_hasta?: string | null;
  created_at?: string;
}

export interface ButacaConEstado extends Butaca {
  estado: EstadoButaca;
  precio: number;
}

export interface FilaMatriz {
  fila: string;
  etiqueta: string;
  esVip: boolean;
  esDiscapacidad: boolean;
  bloque1: ButacaConEstado[];
  bloque2: ButacaConEstado[];
  bloque3: ButacaConEstado[];
}

export interface ResumenCompraButacas {
  butacas: ButacaConEstado[];
  cantidad: number;
  total: number;
}
