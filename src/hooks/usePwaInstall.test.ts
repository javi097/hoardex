import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  usePwaInstall,
  type BeforeInstallPromptEvent,
} from './usePwaInstall';

describe('usePwaInstall', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: false,
    });
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts with canNativeInstall false, canInstall true and captures beforeinstallprompt to enable native installation', async () => {
    const { result } = renderHook(() => usePwaInstall());

    expect(result.current.isStandalone).toBe(false);
    expect(result.current.canInstall).toBe(true);
    expect(result.current.canNativeInstall).toBe(false);
    expect(result.current.platform).toBe('desktop');

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const installEvent = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
    Object.defineProperty(installEvent, 'preventDefault', {
      value: vi.fn(),
    });
    Object.defineProperty(installEvent, 'prompt', {
      value: promptMock,
    });
    Object.defineProperty(installEvent, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'android' }),
    });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    expect(installEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(result.current.canNativeInstall).toBe(true);
    expect(result.current.canInstall).toBe(true);

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.promptInstall();
    });

    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canNativeInstall).toBe(false);
    expect(result.current.canInstall).toBe(false);
  });

  it('detects standalone mode and hides installability', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canInstall).toBe(false);
    expect(result.current.canNativeInstall).toBe(false);
  });

  it('handles appinstalled event cleanly', () => {
    const { result } = renderHook(() => usePwaInstall());

    const installEvent = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
    Object.defineProperty(installEvent, 'prompt', { value: vi.fn() });
    Object.defineProperty(installEvent, 'userChoice', {
      value: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
    });

    act(() => {
      window.dispatchEvent(installEvent);
    });
    expect(result.current.canNativeInstall).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canInstall).toBe(false);
    expect(result.current.canNativeInstall).toBe(false);
  });

  it('detects ios, android and desktop platforms (including iPadOS) and toggles install guide modal', () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    });

    const { result, rerender } = renderHook(() => usePwaInstall());
    expect(result.current.isStandalone).toBe(false);
    expect(result.current.platform).toBe('ios');
    expect(result.current.isIosInstallable).toBe(true);
    expect(result.current.canInstall).toBe(true);
    expect(result.current.showInstallGuide).toBe(false);

    act(() => {
      result.current.openInstallGuide();
    });
    expect(result.current.showInstallGuide).toBe(true);

    act(() => {
      result.current.closeInstallGuide();
    });
    expect(result.current.showInstallGuide).toBe(false);

    // Android Chrome
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile',
    });
    rerender();
    expect(result.current.platform).toBe('android');
    expect(result.current.isIosInstallable).toBe(false);
    expect(result.current.canInstall).toBe(true);

    // iPadOS Safari reports Macintosh with maxTouchPoints > 1
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      configurable: true,
      value: 5,
    });
    rerender();
    expect(result.current.platform).toBe('ios');
    expect(result.current.isIosInstallable).toBe(true);

    // Desktop Mac (maxTouchPoints === 0) is desktop
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    });
    rerender();
    expect(result.current.platform).toBe('desktop');
    expect(result.current.isIosInstallable).toBe(false);
  });

  it('hides installability when running in standalone mode on iOS', () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: true,
    });

    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canInstall).toBe(false);
    expect(result.current.isIosInstallable).toBe(false);
  });

  it('maintains stable hook order across rerenders when userAgent, standalone mode and guide visibility change', () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    });

    const { result, rerender } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBe('desktop');
    expect(result.current.isIosInstallable).toBe(false);

    // Cambiar a iPhone y re-renderizar
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    });
    rerender();
    expect(result.current.platform).toBe('ios');
    expect(result.current.isIosInstallable).toBe(true);

    // Abrir guía y cambiar a modo standalone
    act(() => {
      result.current.openInstallGuide();
    });
    expect(result.current.showInstallGuide).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    rerender();

    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canInstall).toBe(false);
    expect(result.current.isIosInstallable).toBe(false);
    expect(result.current.showInstallGuide).toBe(false);
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });
});
