import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EmailVerificationModal } from './EmailVerificationModal';

describe('EmailVerificationModal', () => {
  it('renders clear email verification instructions including spam reminder and closes on Entendido', () => {
    const onOpenChange = vi.fn();

    render(
      <EmailVerificationModal
        open={true}
        email="nuevo@hoardex.app"
        onOpenChange={onOpenChange}
      />
    );

    expect(
      screen.getByRole('heading', { name: /Revisa tu correo electrónico/i })
    ).toBeDefined();
    expect(screen.getByText('nuevo@hoardex.app')).toBeDefined();
    expect(screen.getByText(/enlace de verificación/i)).toBeDefined();
    expect(screen.getByText(/spam/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
