// KIET Smart Care - Root Entry Point
// Registers Notifee native background event handlers and foreground service before React tree boots

import { registerBackgroundServices } from './src/services/background-handler';

// Initialize Android Native Background Services
registerBackgroundServices();

// Boot Expo Router
import 'expo-router/entry';

