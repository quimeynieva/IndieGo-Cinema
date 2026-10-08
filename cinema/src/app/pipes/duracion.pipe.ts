import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'duracion'
})
export class DuracionPipe implements PipeTransform {
  transform(minutos: number | null | undefined): string {
    if (minutos === null || minutos === undefined || isNaN(minutos) || minutos <= 0) {
      return '0m';
    }

    const horas = Math.floor(minutos / 60);
    const minsRestantes = minutos % 60;

    if (horas === 0) {
      return `${minsRestantes}m`;
    }

    if (minsRestantes === 0) {
      return `${horas}h`;
    }

    return `${horas}h ${minsRestantes}m`;
  }
}
