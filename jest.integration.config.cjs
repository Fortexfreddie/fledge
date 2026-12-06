module.exports = {
  ...require('./jest.config.cjs'),
  testMatch: ['<rootDir>/apps/api/test/**/*.integration.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  testTimeout: 30000
};
