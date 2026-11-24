import { Component, inject, signal, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { BrowserQRCodeReader, IScannerControls } from '@zxing/browser';
import { AdminService } from '../../services/admin.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

export interface ItemEntregaCandy {
  nombre: string;
  cantidad: number;
}

export interface EscaneoResultado {
  token: string;
  exito: boolean;
  mensaje: string;
  hora: string;
  detalles?: {
    pelicula?: string;
    sala?: string;
    fecha?: string;
    butacasCount?: number;
    candyItems?: ItemEntregaCandy[];
  };
}

@Component({
  selector: 'app-validador-qr',
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './validador-qr.component.html'
})
export class ValidadorQrComponent implements OnDestroy {
  readonly adminServicio = inject(AdminService);
  readonly authServicio = inject(AuthService);
  readonly toastServicio = inject(ToastService);

  @ViewChild('videoElement') videoElement?: ElementRef<HTMLVideoElement>;

  readonly codigoInput = signal<string>('');
  readonly validando = signal<boolean>(false);
  readonly camaraActiva = signal<boolean>(false);
  readonly errorCamara = signal<string | null>(null);
  readonly ultimoResultado = signal<EscaneoResultado | null>(null);
  readonly historial = signal<EscaneoResultado[]>([]);

  private codeReader: BrowserQRCodeReader | null = null;
  private scannerControls: IScannerControls | null = null;

  async iniciarEscanerCamara(): Promise<void> {
    this.errorCamara.set(null);
    this.camaraActiva.set(true);

    try {
      if (!this.codeReader) {
        this.codeReader = new BrowserQRCodeReader();
      }

      const videoEl = this.videoElement?.nativeElement;
      if (!videoEl) {
        this.errorCamara.set('No se encontró el visor de video en el monitor.');
        this.camaraActiva.set(false);
        return;
      }

      this.scannerControls = await this.codeReader.decodeFromVideoDevice(
        undefined,
        videoEl,
        (result) => {
          if (result) {
            const texto = result.getText()?.replace(/^TOKEN:\s*/i, '').trim().toUpperCase();
            if (texto && !this.validando() && texto !== this.ultimoResultado()?.token) {
              this.codigoInput.set(texto);
              void this.validarManual();
            }
          }
        }
      );
    } catch (err) {
      this.errorCamara.set('No fue posible acceder al dispositivo de video o permisos insuficientes.');
      this.camaraActiva.set(false);
    }
  }

  detenerEscanerCamara(): void {
    if (this.scannerControls) {
      this.scannerControls.stop();
      this.scannerControls = null;
    }
    this.camaraActiva.set(false);
  }

  async validarManual(): Promise<void> {
    const token = this.codigoInput().replace(/^TOKEN:\s*/i, '').trim().toUpperCase();
    if (!token) {
      this.toastServicio.error('Ingresa el código o hash del QR para validar.');
      return;
    }

    this.validando.set(true);
    const usuarioActual = this.authServicio.usuario();

    const respuesta = await this.adminServicio.validarQrTicket(
      token,
      usuarioActual?.id ?? null
    );

    this.validando.set(false);

    const resultado: EscaneoResultado = {
      token,
      exito: respuesta.exito,
      mensaje: respuesta.mensaje,
      hora: new Date().toLocaleTimeString(),
      detalles: respuesta.detalles
    };

    this.ultimoResultado.set(resultado);
    this.historial.update((prev) => [resultado, ...prev.slice(0, 9)]);

    if (respuesta.exito) {
      this.toastServicio.exito(respuesta.mensaje);
      this.codigoInput.set('');
    } else {
      this.toastServicio.error(respuesta.mensaje);
    }
  }

  simularEscaneoCamara(): void {
    const tokensDemo = [
      'INDIEGO-DEMO-9481-OK',
      'INDIEGO-L7X9-44A',
      'INDIEGO-VALIDADO-PREV',
      'INDIEGO-TICKET-EXPIRADO'
    ];
    const seleccionado = tokensDemo[Math.floor(Math.random() * tokensDemo.length)];
    this.codigoInput.set(seleccionado);
    void this.validarManual();
  }

  ngOnDestroy(): void {
    this.detenerEscanerCamara();
  }
}
