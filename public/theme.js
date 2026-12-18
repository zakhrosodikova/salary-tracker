'use strict';

(function initTheme() {
  const THEME_KEY = 'finance_tracker_theme';

  function getSavedTheme() {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch (error) {
      return null;
    }
  }

  function getInitialTheme() {
    const saved = getSavedTheme();

    if (saved === 'light' || saved === 'dark') {
      return saved;
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;

    const button = document.getElementById('theme-toggle');
    if (button) {
      const isDark = theme === 'dark';
      button.querySelector('.theme-toggle__icon').textContent = isDark ? '☀️' : '🌙';
      button.querySelector('.theme-toggle__text').textContent = isDark ? 'Светлая' : 'Тёмная';
      button.setAttribute('aria-label', isDark ? 'Включить светлую тему' : 'Включить тёмную тему');
    }
  }

  // Applied immediately (script is in <head>) to avoid a flash of the wrong theme
  applyTheme(getInitialTheme());

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme-toggle');
    applyTheme(document.documentElement.dataset.theme);

    button.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);

      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (error) {
        console.warn('Failed to save theme:', error);
      }
    });
  });
})();
