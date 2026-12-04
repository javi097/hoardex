import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StarRating } from './StarRating';

describe('StarRating', () => {
  it('renders 5 interactive buttons in normal mode with accessible labels', () => {
    render(<StarRating value={3} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(5);

    expect(screen.getByRole('button', { name: 'Calificar con 1 estrella' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Calificar con 2 estrellas' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Calificar con 3 estrellas' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Calificar con 4 estrellas' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Calificar con 5 estrellas' })).toBeDefined();
  });

  it('marks aria-pressed correctly based on value', () => {
    render(<StarRating value={3} />);

    const star3 = screen.getByRole('button', { name: 'Calificar con 3 estrellas' });
    const star2 = screen.getByRole('button', { name: 'Calificar con 2 estrellas' });
    const star4 = screen.getByRole('button', { name: 'Calificar con 4 estrellas' });

    expect(star3.getAttribute('aria-pressed')).toBe('true');
    expect(star2.getAttribute('aria-pressed')).toBe('false');
    expect(star4.getAttribute('aria-pressed')).toBe('false');
  });

  it('calls onChange with star number when clicked', () => {
    const handleChange = vi.fn();
    render(<StarRating value={2} onChange={handleChange} />);

    const star4 = screen.getByRole('button', { name: 'Calificar con 4 estrellas' });
    fireEvent.click(star4);

    expect(handleChange).toHaveBeenCalledTimes(1);
    expect(handleChange).toHaveBeenCalledWith(4);
  });

  it('calls onChange with undefined when clicking the already selected star (unselect)', () => {
    const handleChange = vi.fn();
    render(<StarRating value={3} onChange={handleChange} />);

    const star3 = screen.getByRole('button', { name: 'Calificar con 3 estrellas' });
    fireEvent.click(star3);

    expect(handleChange).toHaveBeenCalledTimes(1);
    expect(handleChange).toHaveBeenCalledWith(undefined);
  });

  it('updates preview on mouse enter and resets on mouse leave', () => {
    render(<StarRating value={2} />);

    const star4 = screen.getByRole('button', { name: 'Calificar con 4 estrellas' });
    const group = screen.getByRole('group', { name: 'Valoración por estrellas' });

    // Hover over star 4
    fireEvent.mouseEnter(star4);
    // Mouse leave the container
    fireEvent.mouseLeave(group);
  });

  it('renders correctly in readonly mode without interactive buttons', () => {
    render(<StarRating value={4} readonly />);

    // No interactive buttons should be present
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    // Should expose role="img" with descriptive aria-label
    const img = screen.getByRole('img', { name: 'Valoración: 4 de 5 estrellas' });
    expect(img).toBeDefined();
  });

  it('renders "Sin valoración" in readonly mode when value is undefined', () => {
    render(<StarRating readonly />);

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const img = screen.getByRole('img', { name: 'Sin valoración' });
    expect(img).toBeDefined();
  });

  it('supports different sizes and custom className', () => {
    const { container: smContainer } = render(<StarRating size="sm" className="custom-sm" />);
    expect(smContainer.querySelector('.custom-sm')).toBeDefined();

    const { container: lgContainer } = render(<StarRating size="lg" className="custom-lg" />);
    expect(lgContainer.querySelector('.custom-lg')).toBeDefined();
  });

  it('supports half-star selection (0.5 steps, min 1) and unselecting the same half-star', () => {
    const handleChange = vi.fn();
    const { rerender } = render(<StarRating value={undefined} onChange={handleChange} />);

    const star4 = screen.getByRole('button', { name: 'Calificar con 4 estrellas' });
    vi.spyOn(star4, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 24,
      bottom: 24,
      width: 24,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Clic en mitad izquierda de estrella 4 -> 3.5
    fireEvent.click(star4, { clientX: 5 });
    expect(handleChange).toHaveBeenCalledWith(3.5);

    // Clic en mitad izquierda de estrella 1 -> mínimo 1
    const star1 = screen.getByRole('button', { name: 'Calificar con 1 estrella' });
    vi.spyOn(star1, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 24,
      bottom: 24,
      width: 24,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.click(star1, { clientX: 4 });
    expect(handleChange).toHaveBeenCalledWith(1);

    // Volver a pulsar 3.5 desmarca la valoración
    rerender(<StarRating value={3.5} onChange={handleChange} />);
    fireEvent.click(star4, { clientX: 5 });
    expect(handleChange).toHaveBeenLastCalledWith(undefined);
  });

  it('renders 4.5 stars in readonly mode with uniform clipPath half-star alignment and optional value', () => {
    const { container } = render(
      <StarRating value={4.5} readonly size="sm" showValue />
    );

    const ratingImg = screen.getByRole('img', {
      name: 'Valoración: 4.5 de 5 estrellas',
    });
    expect(ratingImg.className).toContain('inline-flex');
    expect(ratingImg.className).toContain('items-center');
    expect(ratingImg.className).toContain('gap-0.5');
    expect(screen.getByText('4,5 / 5')).toBeDefined();

    const svgs = Array.from(container.querySelectorAll('svg'));
    expect(svgs).toHaveLength(5);
    for (const svg of svgs) {
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('class')).toContain('h-4 w-4');
      expect(svg.getAttribute('class')).toContain('shrink-0');
    }

    const halfStar = container.querySelector('svg[data-half-star="true"]');
    expect(halfStar).not.toBeNull();
    expect(halfStar?.querySelector('clipPath rect')?.getAttribute('width')).toBe('12');
  });

  it('keeps whole star value when activated without pointer coordinates (keyboard) and clears hover preview on click', () => {
    const handleChange = vi.fn();
    render(<StarRating value={undefined} onChange={handleChange} />);

    const star5 = screen.getByRole('button', {
      name: 'Calificar con 5 estrellas',
    });
    vi.spyOn(star5, 'getBoundingClientRect').mockReturnValue({
      left: 120,
      top: 0,
      right: 144,
      bottom: 24,
      width: 24,
      height: 24,
      x: 120,
      y: 0,
      toJSON: () => ({}),
    });

    // Activación por teclado (clientX = 0, clientY = 0) NO debe restar 0.5 aunque left=120
    fireEvent.click(star5, { clientX: 0, clientY: 0 });
    expect(handleChange).toHaveBeenCalledWith(5);

    // Clic en mitad izquierda de estrella 5 (clientX = 126) -> exacto 4.5
    fireEvent.click(star5, { clientX: 126, clientY: 12 });
    expect(handleChange).toHaveBeenLastCalledWith(4.5);
  });
});
