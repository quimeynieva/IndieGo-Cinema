import { Component, inject, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { TicketGenerado } from '../../models/candy.model';

@Component({
  selector: 'app-ticket-success',
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './ticket-success.component.html'
})
export class TicketSuccessComponent {
  readonly carritoServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);

  readonly ticket = computed<TicketGenerado>(() => {
    const t = this.carritoServicio.ultimoTicket();
    if (t) return t;

    return {
      id: 'tkt-demo-1989',
      qr_token: 'INDIEGO-DEMO-9481-OK',
      pelicula_titulo: 'Blade Runner (1982)',
      sala_nombre: 'Sala 1 - Principal',
      fecha_hora: new Date(Date.now() + 86400000).toISOString(),
      formato: '2D',
      idioma: 'Subtitulada',
      butacas: [
        { fila: 'E', columna: 12, tipo: 'Estandar', precio: 4500 },
        { fila: 'E', columna: 13, tipo: 'Estandar', precio: 4500 }
      ],
      candy_items: [
        { nombre: 'Combo VHS Clásico', cantidad: 1, precio_unitario: 5200, subtotal: 5200 }
      ],
      subtotal_butacas: 9000,
      subtotal_candy: 5200,
      descuento_cupon: 1800,
      descuento_saldo: 0,
      descuento_puntos: 0,
      total_pagado: 12400,
      puntos_ganados: 12400,
      es_anonimo: false,
      cliente_nombre: 'Cinéfilo Registrado',
      created_at: new Date().toISOString()
    };
  });

  imprimir(): void {
    window.print();
  }
}
