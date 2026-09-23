import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface VhsMenuItem {
  id: string;
  label: string;
  active?: boolean;
}

export interface MovieCardItem {
  id: number;
  title: string;
}

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css'
})
export class LandingComponent {
  vhsMenu = signal<VhsMenuItem[]>([
    { id: 'cartelera', label: 'Cartelera', active: true },
    { id: 'candy-bar', label: 'Candy bar' },
    { id: 'promociones', label: 'Promociones' }
  ]);

  activeMenuId = signal<string>('cartelera');

  movies = signal<MovieCardItem[]>([
    { id: 1, title: 'Título 1' },
    { id: 2, title: 'Título 2' },
    { id: 3, title: 'Título 3' }
  ]);

  filmPerforations = signal<number[]>(Array.from({ length: 32 }, (_, i) => i));

  bulbsTopBottom = signal<number[]>(Array.from({ length: 12 }, (_, i) => i));
  bulbsSides = signal<number[]>(Array.from({ length: 14 }, (_, i) => i));

  selectMenu(id: string): void {
    this.activeMenuId.set(id);
    this.vhsMenu.update(items =>
      items.map(item => ({ ...item, active: item.id === id }))
    );
  }
}
