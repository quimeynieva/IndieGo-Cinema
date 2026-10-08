import { Component, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Pelicula } from '../../models/pelicula.model';
import { DuracionPipe } from '../../pipes/duracion.pipe';

@Component({
  selector: 'app-movie-card',
  imports: [RouterLink, DuracionPipe],
  templateUrl: './movie-card.component.html'
})
export class MovieCardComponent {
  readonly pelicula = input.required<Pelicula>();
  readonly esProximamente = input<boolean>(false);
  readonly alertaActiva = input<boolean>(false);
  readonly alActivarAlerta = output<string>();

  readonly imagenFallida = signal<boolean>(false);

  manejarErrorImagen(): void {
    this.imagenFallida.set(true);
  }

  notificarAlerta(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.alActivarAlerta.emit(this.pelicula().id);
  }
}
