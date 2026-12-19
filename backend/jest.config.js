module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  modulePathIgnorePatterns: ['<rootDir>/dist/'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  moduleNameMapper: {
    '^@breachradar/shared$': '<rootDir>/../shared/src/index.ts',
    '^pdfkit$': '<rootDir>/src/__mocks__/pdfkit.ts',
  },
};
