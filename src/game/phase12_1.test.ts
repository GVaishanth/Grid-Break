import { describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';

const LAZY_SCREENS = [
  'Achievements',
  'ArcadeResultModal',
  'CircuitForge',
  'DailyChallenge',
  'EndlessHub',
  'HowToPlay',
  'LevelSelector',
  'PauseMenu',
  'ReplayViewer',
  'Settings',
  'Statistics',
  'TimeAttackHub',
  'WinScreen',
] as const;

const CRITICAL_PATH = ['CyberBackground', 'GameBoard', 'GameHUD', 'LoadingScreen', 'MainMenu'] as const;

describe('Phase 12.1 — Production bundle code splitting', () => {
  it.each(LAZY_SCREENS)('lazy-loads %s through a Suspense wrapper', (name) => {
    expect(appSource).toContain(`const ${name} = withSuspense(`);
    expect(appSource).toContain(`import('./components/${name}')`);
    expect(appSource).not.toMatch(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from './components/${name}'`));
  });

  it.each(CRITICAL_PATH)('keeps %s on the critical path as a static import', (name) => {
    expect(appSource).toMatch(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from './components/${name}'`));
  });

  it('wraps the app shell in an error boundary so a failed chunk load cannot blank the app', () => {
    expect(appSource).toContain('class ScreenErrorBoundary');
    expect(appSource).toContain('static getDerivedStateFromError');
    expect(appSource).toMatch(/<ScreenErrorBoundary[\s\S]*<main|<main[\s\S]*<ScreenErrorBoundary/);
    expect(appSource).toContain('RETURN TO MENU');
  });

  it('uses no static Vite-incompatible or root-relative asset paths in the app shell', () => {
    expect(appSource).not.toMatch(/['"]\/assets\//);
  });
});
