import './index.css';
import { initApp } from './appEngine';
import { initCloudSync } from './cloudSync';

function bootstrap(): void {
  initApp();
  initCloudSync().catch(() => {
    // fallback handled inside initCloudSync
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
