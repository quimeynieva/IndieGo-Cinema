import { Component, inject, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BrowserQRCodeSvgWriter } from '@zxing/browser';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { TicketGenerado } from '../../models/candy.model';
import { generarTicketEntradaPdf } from '../../utils/pdf-generator';

@Component({
  selector: 'app-ticket-success',
  imports: [RouterLink, CurrencyPipe, DatePipe, NavbarComponent],
  templateUrl: './ticket-success.component.html'
})
export class TicketSuccessComponent {
  readonly carritoServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  private readonly toastServicio = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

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
      restriccion_edad: 13,
      requiere_acompanante: false,
      aviso_restriccion: 'CLASIFICACIÓN +13: Si el espectador es menor de 13 años, debe ingresar acompañado de un adulto responsable.',
      created_at: new Date().toISOString()
    };
  });

  readonly qrSvgSafe = computed<SafeHtml>(() => {
    const token = this.ticket()?.qr_token;
    if (!token) return '';
    try {
      const writer = new BrowserQRCodeSvgWriter();
      const svg = writer.write(token, 180, 180);
      svg.setAttribute('class', 'w-40 h-40 sm:w-44 sm:h-44 mx-auto');
      return this.sanitizer.bypassSecurityTrustHtml(svg.outerHTML);
    } catch {
      return '';
    }
  });

  descargarPdf(): void {
    const t = this.ticket();
    generarTicketEntradaPdf({
      qr_token: t.qr_token,
      pelicula_titulo: t.pelicula_titulo,
      sala_nombre: t.sala_nombre,
      fecha_hora: t.fecha_hora,
      formato: t.formato,
      idioma: t.idioma,
      cliente_nombre: t.cliente_nombre,
      butacas: t.butacas,
      candy_items: t.candy_items,
      total_pagado: t.total_pagado,
      puntos_ganados: t.puntos_ganados,
      restriccion_edad: t.restriccion_edad,
      aviso_restriccion: t.aviso_restriccion
    });
    this.toastServicio.exito('Entrada descargada en formato PDF.');
  }

  imprimir(): void {
    window.print();
  }
}
