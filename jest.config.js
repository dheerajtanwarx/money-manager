/** Unit and integration tests of the app and of the shared core (packages/core). No React Native imports. */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/packages/core/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  moduleNameMapper: {
    '^@mm/core/(.*)$': '<rootDir>/packages/core/src/$1',
    // Core imports './x.ts'; compiled for Jest that becomes './x.js', which maps back to the .ts file.
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: { strict: true, esModuleInterop: true, module: 'commonjs', moduleResolution: 'node10', ignoreDeprecations: '6.0', rootDir: '.', types: ['jest', 'node'], target: 'es2020', isolatedModules: true, rewriteRelativeImportExtensions: true } }],
  },
};
