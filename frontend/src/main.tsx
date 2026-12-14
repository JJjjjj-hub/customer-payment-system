import { createRoot } from 'react-dom/client';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import App from './App';
import { DataProvider } from './components/DataContext';
import './styles.css';
const theme = {
  ...webLightTheme,
  fontFamilyBase:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  colorBrandBackground: '#175cd3',
  colorBrandBackgroundHover: '#124eaf',
  colorBrandBackgroundPressed: '#103e8c',
  colorBrandForeground1: '#175cd3',
  borderRadiusMedium: '6px',
  borderRadiusLarge: '8px',
};
createRoot(document.getElementById('root')!).render(
  <FluentProvider theme={theme}>
    <DataProvider>
      <App />
    </DataProvider>
  </FluentProvider>,
);
