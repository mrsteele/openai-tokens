/** @type {import('jest').Config} */
const config = {
  collectCoverage: true,
  coverageReporters: ['text', 'lcov'],
  coverageThreshold: {
    global: {
      lines: 100,
      functions: 100,
      statements: 100,
      branches: 85
    }
  }
}

module.exports = config
