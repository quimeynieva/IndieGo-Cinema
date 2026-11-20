export type CategoriaCandy = 'Combos' | 'Pochoclos' | 'Bebidas' | 'Golosinas';

export interface ProductoCandy {
  id: string;
  nombre: string;
  categoria: CategoriaCandy;
  precio: number;
  imagen_url?: string | null;
  is_combo: boolean;
  puntos_costo?: number;
  activo: boolean;
  created_at?: string;
}

export interface ItemCarritoCandy {
  producto: ProductoCandy;
  cantidad: number;
}

export interface CuponDescuento {
  id: string;
  codigo: string;
  porcentaje: number;
  edad_minima: number;
  is_first_purchase: boolean;
  limite_usos?: number;
  usos_actuales?: number;
  activo: boolean;
  created_at?: string;
}

export interface TicketGenerado {
  id: string;
  qr_token: string;
  pelicula_titulo: string;
  sala_nombre: string;
  fecha_hora: string;
  formato: string;
  idioma: string;
  butacas: { fila: string; columna: number; tipo: string; precio: number }[];
  candy_items: { nombre: string; cantidad: number; precio_unitario: number; subtotal: number }[];
  subtotal_butacas: number;
  subtotal_candy: number;
  descuento_cupon: number;
  descuento_saldo: number;
  descuento_puntos: number;
  total_pagado: number;
  puntos_ganados: number;
  es_anonimo: boolean;
  cliente_nombre?: string;
  restriccion_edad?: number;
  requiere_acompanante?: boolean;
  aviso_restriccion?: string;
  created_at: string;
}
