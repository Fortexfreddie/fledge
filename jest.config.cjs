module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/packages/**/*.spec.ts', '<rootDir>/apps/api/test/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '\\.integration\\.spec\\.ts$'],
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.test.json', diagnostics: true }] },
  moduleNameMapper: {
    '^@fledge/contracts$': '<rootDir>/packages/contracts/src/index.ts',
    '^@fledge/simulation-core$': '<rootDir>/packages/simulation-core/src/index.ts'
  },
  clearMocks: true,
  testTimeout: 15000
};
