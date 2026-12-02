// Jest stand-in for the native Sentry SDK (no native module in unit tests).
export const init = jest.fn();
export const wrap = <T>(component: T): T => component;
export const captureException = jest.fn();
export const setUser = jest.fn();
export const expoRouterIntegration = jest.fn(() => ({ name: 'ExpoRouter' }));
