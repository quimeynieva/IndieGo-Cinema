import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BarcodeFormat, EncodeHintType, QRCodeWriter } from '@zxing/library';
import { ReporteMetricas } from '../models/admin.model';

export interface DatosTicketPdf {
  qr_token: string;
  pelicula_titulo: string;
  sala_nombre: string;
  fecha_hora: string;
  formato: string;
  idioma: string;
  cliente_nombre?: string;
  status?: string;
  butacas: { fila: string; columna: number; tipo: string; precio?: number }[];
  candy_items: { nombre: string; cantidad: number; subtotal?: number }[];
  total_pagado: number;
  puntos_ganados?: number;
  restriccion_edad?: number;
  aviso_restriccion?: string;
}

type JsPdfConAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function formatearMoneda(monto: number): string {
  const redondeado = Math.round(Number(monto) || 0);
  return `$${redondeado.toLocaleString('es-AR')}`;
}

function formatearFechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const anio = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dia}/${mes}/${anio} ${hh}:${mm} hs`;
}

function dibujarQrVectorial(doc: jsPDF, token: string, x: number, y: number, sizeMm: number): void {
  const writer = new QRCodeWriter();
  const hints = new Map<EncodeHintType, unknown>();
  hints.set(EncodeHintType.MARGIN, 1);

  const matrix = writer.encode(token, BarcodeFormat.QR_CODE, 0, 0, hints);
  const anchoModulos = matrix.getWidth();
  const altoModulos = matrix.getHeight();
  const modSize = sizeMm / Math.max(anchoModulos, altoModulos);

  doc.setFillColor(255, 255, 255);
  doc.rect(x - 3, y - 3, sizeMm + 6, sizeMm + 6, 'F');
  doc.setDrawColor(212, 212, 216);
  doc.rect(x - 3, y - 3, sizeMm + 6, sizeMm + 6, 'S');

  doc.setFillColor(11, 11, 13);
  for (let row = 0; row < altoModulos; row++) {
    for (let col = 0; col < anchoModulos; col++) {
      if (matrix.get(col, row)) {
        doc.rect(x + col * modSize, y + row * modSize, modSize + 0.05, modSize + 0.05, 'F');
      }
    }
  }
}

export function generarReporteAdminPdf(metricas: ReporteMetricas): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfConAutoTable;
  const anchoPagina = doc.internal.pageSize.getWidth();
  const ahora = new Date();
  const fechaEmision = formatearFechaHora(ahora.toISOString());

  doc.setFillColor(20, 20, 24);
  doc.rect(0, 0, anchoPagina, 32, 'F');
  doc.setFillColor(225, 29, 72);
  doc.rect(0, 32, anchoPagina, 1.5, 'F');

  doc.setTextColor(245, 245, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('INDIEGO CINEMA', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(212, 212, 216);
  doc.text('Reporte Estadístico de Taquilla y Candy Bar', 14, 21);
  doc.setFontSize(8.5);
  doc.text(`Emitido: ${fechaEmision}`, 14, 27);

  autoTable(doc, {
    startY: 40,
    head: [['Recaudación Total', 'Entradas Vendidas (u.)', 'Snacks / Combos Despachados (u.)']],
    body: [[
      formatearMoneda(metricas.totalFacturado),
      `${metricas.totalEntradas} tickets`,
      `${metricas.totalSnacks} unidades`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [28, 28, 34], textColor: [245, 245, 242], fontSize: 9, halign: 'center' },
    bodyStyles: { fontStyle: 'bold', fontSize: 11, textColor: [11, 11, 13], halign: 'center', cellPadding: 5 }
  });

  let cursorY = (doc.lastAutoTable?.finalY ?? 65) + 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 11, 13);
  doc.text('Películas más vistas (Ranking estricto por unidades vendidas)', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 4,
    head: [['#', 'Película', 'Entradas (u.)', 'Participación (%)', 'Recaudación ref.']],
    body:
      metricas.peliculasMasVistas.length > 0
        ? metricas.peliculasMasVistas.map((p, idx) => [
            String(idx + 1),
            p.titulo,
            String(p.vistas),
            `${p.porcentaje}%`,
            formatearMoneda(p.recaudacion)
          ])
        : [['-', 'Sin entradas registradas', '0', '0%', '$0']],
    theme: 'striped',
    headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [24, 24, 27] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' }
    }
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 11, 13);
  doc.text('Snacks y combos más vendidos (Ranking estricto por unidades)', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 4,
    head: [['#', 'Producto / Combo', 'Unidades vendidas', 'Participación (%)', 'Recaudación ref.']],
    body:
      metricas.candyMasVendido.length > 0
        ? metricas.candyMasVendido.map((c, idx) => [
            String(idx + 1),
            c.nombre,
            String(c.vendidos),
            `${c.porcentaje}%`,
            formatearMoneda(c.recaudacion)
          ])
        : [['-', 'Sin despachos de Candy Bar registrados', '0', '0%', '$0']],
    theme: 'striped',
    headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [24, 24, 27] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text(
    'Nota: Los rankings y porcentajes se calculan exclusivamente por unidades vendidas/canjeadas, sin sesgo por cupones o promos.',
    14,
    Math.min(finalY, 285)
  );

  const stamp = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, '0')}${String(ahora.getDate()).padStart(2, '0')}_${String(ahora.getHours()).padStart(2, '0')}${String(ahora.getMinutes()).padStart(2, '0')}`;
  doc.save(`indiego_reporte_estadisticas_${stamp}.pdf`);
}

export function generarTicketEntradaPdf(datos: DatosTicketPdf): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfConAutoTable;
  const anchoPagina = doc.internal.pageSize.getWidth();

  doc.setFillColor(20, 20, 24);
  doc.rect(0, 0, anchoPagina, 30, 'F');
  doc.setFillColor(225, 29, 72);
  doc.rect(0, 30, anchoPagina, 1.5, 'F');

  doc.setTextColor(245, 245, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('INDIEGO CINEMA', 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(212, 212, 216);
  doc.text('Pase Oficial Consolidado · Acceso a Sala y Candy Bar', 14, 21);

  doc.setTextColor(11, 11, 13);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const tituloLineas = doc.splitTextToSize(datos.pelicula_titulo, anchoPagina - 28);
  doc.text(tituloLineas, 14, 42);

  let y = 42 + tituloLineas.length * 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(63, 63, 70);
  doc.text(`Sala: ${datos.sala_nombre}  |  Formato: ${datos.formato} (${datos.idioma})`, 14, y);
  y += 6;
  doc.text(`Función: ${formatearFechaHora(datos.fecha_hora)}`, 14, y);
  y += 6;
  if (datos.cliente_nombre) {
    doc.text(`Titular: ${datos.cliente_nombre}`, 14, y);
    y += 6;
  }

  y += 4;
  const qrSize = 44;
  const qrX = (anchoPagina - qrSize) / 2;
  dibujarQrVectorial(doc, datos.qr_token, qrX, y, qrSize);
  y += qrSize + 9;

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 11, 13);
  doc.text(`TOKEN: ${datos.qr_token}`, anchoPagina / 2, y, { align: 'center' });
  y += 8;

  if (datos.butacas && datos.butacas.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['Fila', 'Asiento', 'Tipo de butaca', 'Importe']],
      body: datos.butacas.map((b) => [
        b.fila,
        String(b.columna),
        b.tipo,
        b.precio !== undefined ? formatearMoneda(b.precio) : '-'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [20, 20, 24], textColor: [245, 245, 242], fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [24, 24, 27] }
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 6;
  }

  if (datos.candy_items && datos.candy_items.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['Cantidad', 'Producto Candy Bar', 'Subtotal']],
      body: datos.candy_items.map((c) => [
        `${c.cantidad}x`,
        c.nombre,
        c.subtotal !== undefined ? formatearMoneda(c.subtotal) : '-'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [24, 24, 27] }
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 6;
  }

  autoTable(doc, {
    startY: y,
    body: [
      ['Total abonado', formatearMoneda(datos.total_pagado)],
      ...(datos.puntos_ganados && datos.puntos_ganados > 0
        ? [['Puntos Club acreditados', `+${datos.puntos_ganados} pts`]]
        : [])
    ],
    theme: 'plain',
    bodyStyles: { fontSize: 10.5, fontStyle: 'bold', textColor: [11, 11, 13] },
    columnStyles: { 1: { halign: 'right' } }
  });

  y = (doc.lastAutoTable?.finalY ?? y + 15) + 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);

  if (datos.aviso_restriccion) {
    const avisoLineas = doc.splitTextToSize(datos.aviso_restriccion, anchoPagina - 28);
    doc.text(avisoLineas, 14, y);
    y += avisoLineas.length * 4.5 + 3;
  } else if ((datos.restriccion_edad ?? 0) > 0) {
    doc.text(
      `Clasificación +${datos.restriccion_edad}: menores de edad deben ingresar acompañados por un adulto responsable.`,
      14,
      y
    );
    y += 6;
  }

  const politica = doc.splitTextToSize(
    'Presentá este código QR en portería y Candy Bar. Tolerancia de ingreso hasta 45 min después del inicio.',
    anchoPagina - 28
  );
  doc.text(politica, 14, Math.min(y, 282));

  const nombreArchivo = datos.qr_token.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`indiego_entrada_${nombreArchivo || 'ticket'}.pdf`);
}
