import { Component, inject, computed } from '@angular/core';
import { Router } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { CandyCarritoService } from '../../services/candy-carrito.service';

@Component({
  selector: 'app-carrito-ticket-modal',
  imports: [CurrencyPipe, DatePipe],
  templateUrl: './carrito-ticket-modal.component.html'
})
export class CarritoTicketModalComponent {
  readonly carritoServicio = inject(CandyCarritoService);
  private readonly router = inject(Router);

  readonly esSoloCandy = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length > 0;
  });

  readonly estaVacio = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length === 0;
  });

  cerrar(): void {
    this.carritoServicio.cerrarModalTicket();
  }

  quitarButaca(index: number): void {
    this.carritoServicio.eliminarButacaPorIndice(index);
  }

  quitarCandy(productoId: string): void {
    this.carritoServicio.eliminarProductoCandy(productoId);
  }

  irAlCheckout(): void {
    this.carritoServicio.cerrarModalTicket();
    void this.router.navigate(['/checkout/pago']);
  }

  irAlCandy(): void {
    this.carritoServicio.cerrarModalTicket();
    void this.router.navigate(['/checkout/candy']);
  }

  irACartelera(): void {
    this.carritoServicio.cerrarModalTicket();
    void this.router.navigate(['/']);
  }
}

