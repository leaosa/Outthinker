/** Os testes rodam sem navegador: basta o que os módulos tocam ao serem carregados. */
Object.assign(globalThis, {
  window: globalThis,
  indexedDB: { open: () => ({}) },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
});
