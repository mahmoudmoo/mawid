/**
 * Turns demo mode on for the test file that imports this (after '../app-env', before AppModule).
 * `process.env` is per test file in Jest, so every other file keeps the default: off.
 */
process.env.DEMO_MODE = 'true';

export {};
