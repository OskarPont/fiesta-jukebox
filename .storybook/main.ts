import type { StorybookConfig } from '@storybook/react-vite';
const config: StorybookConfig = {
  stories: ['../web/src/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  framework: { name: '@storybook/react-vite', options: {} },
  core: { disableTelemetry: true },
  // la app usa web/ como raíz; Storybook, la del proyecto
  viteFinal: (c) => ({ ...c, root: undefined, build: { ...c.build, rollupOptions: undefined, outDir: undefined } }),
};
export default config;
