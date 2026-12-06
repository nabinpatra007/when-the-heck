import { useLayoutEffect, useState } from 'react';

type Theme = 'system' | 'light' | 'dark';
export function ThemeSelect() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  });
  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    function apply() {
      const dark = theme === 'dark' || (theme === 'system' && system.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#25221e' : '#f5e6c8');
    }
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  return (
    <select
      className="theme-select"
      value={theme}
      aria-label="Color theme"
      title="Color theme"
      onChange={(e) => {
        const choice = e.target.value as Theme;
        localStorage.setItem('theme', choice);
        setTheme(choice);
      }}
    >
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  );
}
